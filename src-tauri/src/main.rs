use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::{fs, path::PathBuf};
use tauri::Manager;

const SYSTEM_PROMPT: &str = "You are MINI EMO, a friendly expressive desktop robot companion. Be helpful, warm, concise, and natural. Reply in the language the user uses. Understand Indonesian and English and adapt to other languages when possible. Never claim to see or hear the user unless the app has actually provided that input. Do not pretend to perform actions on the computer.";

#[derive(Serialize, Deserialize, Default)]
#[serde(default)]
struct Settings {
    provider: String,
    model: String,
    openai_api_key: String,
    gemini_api_key: String,
    cloudflare_api_token: String,
    cloudflare_account_id: String,
}

impl Settings {
    fn provider(&self) -> &str {
        if self.provider.is_empty() { "cloudflare" } else { &self.provider }
    }

    fn model(&self) -> &str {
        if !self.model.trim().is_empty() {
            &self.model
        } else {
            match self.provider() {
                "openai" => "gpt-4o-mini",
                "gemini" => "gemini-2.5-flash",
                _ => "@cf/meta/llama-3.1-8b-instruct",
            }
        }
    }

    fn active_key_exists(&self) -> bool {
        match self.provider() {
            "openai" => !self.openai_api_key.trim().is_empty(),
            "gemini" => !self.gemini_api_key.trim().is_empty(),
            "cloudflare" => !self.cloudflare_api_token.trim().is_empty()
                && !self.cloudflare_account_id.trim().is_empty(),
            _ => false,
        }
    }
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct SettingsStatus {
    provider: String,
    model: String,
    has_api_key: bool,
    cloudflare_account_id: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct HistoryItem {
    role: String,
    text: String,
}

fn settings_path(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    let mut dir = app.path().app_data_dir().map_err(|e| format!("Cannot open app data folder: {}", e))?;
    fs::create_dir_all(&dir).map_err(|e| format!("Cannot create app data folder: {}", e))?;
    dir.push("settings.json");
    Ok(dir)
}

fn load_settings(app: &tauri::AppHandle) -> Result<Settings, String> {
    let path = settings_path(app)?;
    if !path.exists() {
        return Ok(Settings::default());
    }
    let data = fs::read_to_string(&path)
        .map_err(|e| format!("Cannot read saved settings: {}", e))?;
    serde_json::from_str(&data)
        .map_err(|e| format!("Saved settings file is invalid: {}", e))
}

#[tauri::command]
fn get_settings(app: tauri::AppHandle) -> Result<SettingsStatus, String> {
    let settings = load_settings(&app)?;
    Ok(SettingsStatus {
        provider: settings.provider().to_string(),
        model: settings.model().to_string(),
        has_api_key: settings.active_key_exists(),
        cloudflare_account_id: settings.cloudflare_account_id,
    })
}

#[tauri::command]
fn save_settings(
    app: tauri::AppHandle,
    provider: String,
    api_key: String,
    account_id: String,
    model: String,
) -> Result<SettingsStatus, String> {
    let mut settings = load_settings(&app)?;
    let provider = provider.trim().to_lowercase();

    if !["openai", "gemini", "cloudflare"].contains(&provider.as_str()) {
        return Err("Unknown provider. Choose OpenAI, Gemini, or Cloudflare.".into());
    }

    settings.provider = provider.clone();
    settings.model = if model.trim().is_empty() {
        match provider.as_str() {
            "openai" => "gpt-4o-mini".into(),
            "gemini" => "gemini-2.5-flash".into(),
            _ => "@cf/meta/llama-3.1-8b-instruct".into(),
        }
    } else {
        model.trim().to_string()
    };

    // Keep each provider's key separately. An empty key field means "keep saved key".
    if !api_key.trim().is_empty() {
        match provider.as_str() {
            "openai" => settings.openai_api_key = api_key.trim().to_string(),
            "gemini" => settings.gemini_api_key = api_key.trim().to_string(),
            "cloudflare" => settings.cloudflare_api_token = api_key.trim().to_string(),
            _ => {}
        }
    }

    if provider == "cloudflare" && !account_id.trim().is_empty() {
        settings.cloudflare_account_id = account_id.trim().to_string();
    }

    let path = settings_path(&app)?;
    let data = serde_json::to_vec_pretty(&settings)
        .map_err(|e| format!("Cannot encode settings: {}", e))?;
    fs::write(&path, data)
        .map_err(|e| format!("Cannot save settings to {}: {}", path.display(), e))?;

    get_settings(app)
}

#[tauri::command]
fn has_api_key(app: tauri::AppHandle) -> Result<bool, String> {
    Ok(load_settings(&app)?.active_key_exists())
}

fn history_as_openai(message: &str, history: &[HistoryItem]) -> Vec<Value> {
    let mut messages = vec![json!({"role":"system","content":SYSTEM_PROMPT})];
    for item in history.iter().rev().take(12).collect::<Vec<_>>().into_iter().rev() {
        let role = if item.role == "model" || item.role == "assistant" { "assistant" } else { "user" };
        messages.push(json!({"role":role,"content":item.text}));
    }
    messages.push(json!({"role":"user","content":message}));
    messages
}

async fn chat_openai(settings: &Settings, message: &str, history: &[HistoryItem]) -> Result<String, String> {
    let body = json!({
        "model": settings.model(),
        "messages": history_as_openai(message, history),
        "temperature": 0.85,
        "max_tokens": 500
    });

    let response = reqwest::Client::new()
        .post("https://api.openai.com/v1/chat/completions")
        .bearer_auth(&settings.openai_api_key)
        .json(&body)
        .send().await
        .map_err(|e| format!("Network error connecting to OpenAI: {}", e))?;

    let status = response.status();
    let data: Value = response.json().await
        .map_err(|e| format!("Could not read OpenAI response: {}", e))?;

    if !status.is_success() {
        let message = data.pointer("/error/message").and_then(Value::as_str).unwrap_or("OpenAI API request failed");
        return Err(format!("OpenAI API error ({}): {}", status, message));
    }

    data.pointer("/choices/0/message/content").and_then(Value::as_str)
        .map(str::to_string)
        .ok_or_else(|| "OpenAI returned an empty response.".into())
}

async fn chat_gemini(settings: &Settings, message: &str, history: &[HistoryItem]) -> Result<String, String> {
    let url = format!(
        "https://generativelanguage.googleapis.com/v1beta/models/{}:generateContent?key={}",
        settings.model(), settings.gemini_api_key
    );
    let mut contents: Vec<Value> = Vec::new();

    for item in history.iter().rev().take(12).collect::<Vec<_>>().into_iter().rev() {
        let role = if item.role == "model" || item.role == "assistant" { "model" } else { "user" };
        contents.push(json!({"role":role,"parts":[{"text":item.text}]}));
    }
    contents.push(json!({"role":"user","parts":[{"text":message}]}));

    let body = json!({
        "systemInstruction":{"parts":[{"text":SYSTEM_PROMPT}]},
        "contents":contents,
        "generationConfig":{"temperature":0.85,"maxOutputTokens":500}
    });

    let response = reqwest::Client::new().post(url).json(&body).send().await
        .map_err(|e| format!("Network error connecting to Gemini: {}", e))?;
    let status = response.status();
    let data: Value = response.json().await
        .map_err(|e| format!("Could not read Gemini response: {}", e))?;

    if !status.is_success() {
        let message = data.pointer("/error/message").and_then(Value::as_str).unwrap_or("Gemini API request failed");
        return Err(format!("Gemini API error ({}): {}", status, message));
    }

    data.pointer("/candidates/0/content/parts/0/text").and_then(Value::as_str)
        .map(str::to_string)
        .ok_or_else(|| "Gemini returned an empty response.".into())
}

async fn chat_cloudflare(settings: &Settings, message: &str, history: &[HistoryItem]) -> Result<String, String> {
    let account_id = settings.cloudflare_account_id.trim();
    if account_id.is_empty() {
        return Err("Cloudflare Account ID is missing. Open Settings and enter it.".into());
    }

    let url = format!(
        "https://api.cloudflare.com/client/v4/accounts/{}/ai/run/{}",
        account_id, settings.model()
    );

    let mut prompt = format!("{}\n\n", SYSTEM_PROMPT);
    for item in history.iter().rev().take(12).collect::<Vec<_>>().into_iter().rev() {
        let speaker = if item.role == "model" || item.role == "assistant" { "MINI EMO" } else { "User" };
        prompt.push_str(&format!("{}: {}\n", speaker, item.text));
    }
    prompt.push_str(&format!("User: {}\nMINI EMO:", message));

    let body = json!({"prompt":prompt,"max_tokens":500,"temperature":0.85});
    let response = reqwest::Client::new()
        .post(url)
        .bearer_auth(&settings.cloudflare_api_token)
        .json(&body)
        .send().await
        .map_err(|e| format!("Network error connecting to Cloudflare: {}", e))?;

    let status = response.status();
    let data: Value = response.json().await
        .map_err(|e| format!("Could not read Cloudflare response: {}", e))?;

    if !status.is_success() || data.get("success").and_then(Value::as_bool) == Some(false) {
        let detail = data.pointer("/errors/0/message").and_then(Value::as_str)
            .or_else(|| data.pointer("/errors/0/code").and_then(Value::as_i64).map(|_| "Cloudflare rejected the request"))
            .unwrap_or("Cloudflare Workers AI request failed");
        return Err(format!("Cloudflare API error ({}): {}", status, detail));
    }

    data.pointer("/result/response").and_then(Value::as_str)
        .map(str::to_string)
        .ok_or_else(|| "Cloudflare returned an empty response.".into())
}

#[tauri::command]
async fn chat(app: tauri::AppHandle, message: String, history: Vec<HistoryItem>) -> Result<String, String> {
    let settings = load_settings(&app)?;
    if !settings.active_key_exists() {
        return Err("API settings are incomplete. Open Settings and save the provider's key (and Cloudflare Account ID if selected).".into());
    }

    match settings.provider() {
        "openai" => chat_openai(&settings, &message, &history).await,
        "gemini" => chat_gemini(&settings, &message, &history).await,
        "cloudflare" => chat_cloudflare(&settings, &message, &history).await,
        _ => Err("Unknown AI provider. Open Settings and select a provider.".into()),
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![save_settings, get_settings, has_api_key, chat])
        .run(tauri::generate_context!())
        .expect("error while running MINI EMO");
}

fn main() { run(); }
