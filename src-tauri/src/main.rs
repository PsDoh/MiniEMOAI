use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::{fs, path::PathBuf};
use tauri::Manager;

#[derive(Serialize, Deserialize, Default)]
struct Settings {
    #[serde(default = "default_provider")]
    provider: String,
    api_key: String,
    model: String,
}

fn default_provider() -> String { "openai".to_string() }

#[derive(Deserialize)]
struct HistoryItem {
    role: String,
    text: String,
}

fn settings_path(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    let mut dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    dir.push("settings.json");
    Ok(dir)
}

fn load_settings(app: &tauri::AppHandle) -> Result<Settings, String> {
    let path = settings_path(app)?;
    if !path.exists() { return Ok(Settings::default()); }
    let data = fs::read_to_string(path).map_err(|e| e.to_string())?;
    serde_json::from_str(&data).map_err(|e| e.to_string())
}

#[tauri::command]
fn save_settings(
    app: tauri::AppHandle,
    provider: String,
    api_key: String,
    model: String,
) -> Result<(), String> {
    let mut settings = load_settings(&app)?;
    let provider = provider.trim().to_lowercase();
    if provider != "openai" && provider != "gemini" {
        return Err("Unknown AI provider. Choose OpenAI or Gemini.".into());
    }
    // API keys belong to a provider. Do not accidentally reuse the old
    // provider's key when the user switches between OpenAI and Gemini.
    if settings.provider != provider {
        settings.api_key.clear();
    }
    settings.provider = provider.clone();
    if !api_key.trim().is_empty() {
        settings.api_key = api_key.trim().to_string();
    }
    settings.model = if model.trim().is_empty() {
        if provider == "openai" { "gpt-4o-mini".into() } else { "gemini-2.5-flash".into() }
    } else {
        model.trim().to_string()
    };
    let path = settings_path(&app)?;
    let data = serde_json::to_string_pretty(&settings).map_err(|e| e.to_string())?;
    fs::write(path, data).map_err(|e| e.to_string())
}

#[tauri::command]
fn has_api_key(app: tauri::AppHandle) -> Result<bool, String> {
    Ok(!load_settings(&app)?.api_key.trim().is_empty())
}

const SYSTEM_PROMPT: &str = "You are MINI EMO, a friendly expressive desktop robot companion. Be helpful, warm, concise, and natural. Reply in the language the user uses. You can understand Indonesian and English and should adapt to other languages when possible. Never claim to see or hear the user unless the app has actually provided that input. Do not pretend to perform actions on the computer.";

async fn chat_openai(
    settings: &Settings,
    message: &str,
    history: &[HistoryItem],
) -> Result<String, String> {
    let mut messages: Vec<Value> = vec![json!({"role":"system","content":SYSTEM_PROMPT})];
    for item in history.iter().rev().take(12).collect::<Vec<_>>().into_iter().rev() {
        let role = if item.role == "model" || item.role == "assistant" { "assistant" } else { "user" };
        messages.push(json!({"role": role, "content": item.text}));
    }
    messages.push(json!({"role":"user","content":message}));

    let body = json!({
        "model": if settings.model.trim().is_empty() { "gpt-4o-mini" } else { settings.model.as_str() },
        "messages": messages,
        "temperature": 0.85,
        "max_tokens": 500
    });

    let client = reqwest::Client::new();
    let response = client
        .post("https://api.openai.com/v1/chat/completions")
        .bearer_auth(&settings.api_key)
        .json(&body)
        .send()
        .await
        .map_err(|e| format!("Network error connecting to OpenAI: {}", e))?;

    let status = response.status();
    let data: Value = response.json().await
        .map_err(|e| format!("Could not read OpenAI response: {}", e))?;

    if !status.is_success() {
        let message = data.get("error")
            .and_then(|e| e.get("message"))
            .and_then(Value::as_str)
            .unwrap_or("OpenAI API request failed");
        return Err(format!("OpenAI API error ({}): {}", status, message));
    }

    data.get("choices")
        .and_then(|c| c.get(0))
        .and_then(|c| c.get("message"))
        .and_then(|m| m.get("content"))
        .and_then(Value::as_str)
        .map(|s| s.to_string())
        .ok_or_else(|| "OpenAI returned an empty response. Try again.".into())
}

async fn chat_gemini(
    settings: &Settings,
    message: &str,
    history: &[HistoryItem],
) -> Result<String, String> {
    let model = if settings.model.trim().is_empty() { "gemini-2.5-flash" } else { &settings.model };
    let url = format!(
        "https://generativelanguage.googleapis.com/v1beta/models/{}:generateContent?key={}",
        model, settings.api_key
    );
    let mut contents: Vec<Value> = Vec::new();
    for item in history.iter().rev().take(12).collect::<Vec<_>>().into_iter().rev() {
        let role = if item.role == "model" || item.role == "assistant" { "model" } else { "user" };
        contents.push(json!({"role": role, "parts": [{"text": item.text}]}));
    }
    contents.push(json!({"role":"user","parts":[{"text":message}]}));

    let body = json!({
        "systemInstruction": {"parts":[{"text":SYSTEM_PROMPT}]},
        "contents": contents,
        "generationConfig": {"temperature":0.85,"maxOutputTokens":500}
    });

    let client = reqwest::Client::new();
    let response = client.post(url).json(&body).send().await
        .map_err(|e| format!("Network error connecting to Gemini: {}", e))?;
    let status = response.status();
    let data: Value = response.json().await
        .map_err(|e| format!("Could not read Gemini response: {}", e))?;

    if !status.is_success() {
        let message = data.get("error")
            .and_then(|e| e.get("message"))
            .and_then(Value::as_str)
            .unwrap_or("Gemini API request failed");
        return Err(format!("Gemini API error ({}): {}", status, message));
    }

    data.get("candidates")
        .and_then(|c| c.get(0))
        .and_then(|c| c.get("content"))
        .and_then(|c| c.get("parts"))
        .and_then(Value::as_array)
        .and_then(|parts| parts.iter().find_map(|p| p.get("text").and_then(Value::as_str)))
        .map(|s| s.to_string())
        .ok_or_else(|| "Gemini returned an empty response. Try again.".into())
}

#[tauri::command]
async fn chat(
    app: tauri::AppHandle,
    message: String,
    history: Vec<HistoryItem>,
) -> Result<String, String> {
    let settings = load_settings(&app)?;
    if settings.api_key.trim().is_empty() {
        return Err("Add your selected provider's API key in Settings first.".into());
    }
    match settings.provider.as_str() {
        "openai" => chat_openai(&settings, &message, &history).await,
        "gemini" => chat_gemini(&settings, &message, &history).await,
        _ => Err("Unknown AI provider. Open Settings and choose OpenAI or Gemini.".into()),
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![save_settings, has_api_key, chat])
        .run(tauri::generate_context!())
        .expect("error while running MINI EMO");
}

fn main() { run(); }
