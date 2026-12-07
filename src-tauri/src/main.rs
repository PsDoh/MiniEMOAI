use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::{fs, path::PathBuf};
use tauri::Manager;

#[derive(Serialize, Deserialize, Default)]
struct Settings { api_key: String, model: String }

#[derive(Deserialize)]
struct HistoryItem { role: String, text: String }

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
fn save_settings(app: tauri::AppHandle, api_key: String, model: String) -> Result<(), String> {
    let mut settings = load_settings(&app)?;
    if !api_key.trim().is_empty() { settings.api_key = api_key.trim().to_string(); }
    settings.model = if model.trim().is_empty() { "gemini-2.5-flash".into() } else { model.trim().into() };
    let path = settings_path(&app)?;
    let data = serde_json::to_string_pretty(&settings).map_err(|e| e.to_string())?;
    fs::write(path, data).map_err(|e| e.to_string())
}

#[tauri::command]
fn has_api_key(app: tauri::AppHandle) -> Result<bool, String> {
    Ok(!load_settings(&app)?.api_key.trim().is_empty())
}

#[tauri::command]
async fn chat(app: tauri::AppHandle, message: String, history: Vec<HistoryItem>) -> Result<String, String> {
    let settings = load_settings(&app)?;
    if settings.api_key.trim().is_empty() { return Err("Add your Gemini API key in Settings first.".into()); }
    let model = if settings.model.trim().is_empty() { "gemini-2.5-flash" } else { &settings.model };
    let url = format!("https://generativelanguage.googleapis.com/v1beta/models/{}:generateContent?key={}", model, settings.api_key);
    let mut contents: Vec<Value> = Vec::new();
    for item in history.iter().rev().take(12).collect::<Vec<_>>().into_iter().rev() {
        let role = if item.role == "model" { "model" } else { "user" };
        contents.push(json!({"role": role, "parts": [{"text": item.text}]}));
    }
    contents.push(json!({"role":"user","parts":[{"text":message}]}));
    let body = json!({
        "systemInstruction": {"parts":[{"text":"You are MINI EMO, a friendly expressive desktop robot companion. Be helpful, warm, concise, and natural. Reply in the language the user uses. You can understand Indonesian and English and should adapt to other languages when possible. Never claim to see or hear the user unless the app has actually provided that input. Do not pretend to perform actions on the computer."}]},
        "contents": contents,
        "generationConfig": {"temperature":0.85,"maxOutputTokens":500}
    });
    let client = reqwest::Client::new();
    let response = client.post(url).json(&body).send().await.map_err(|e| format!("Network error: {}", e))?;
    let status = response.status();
    let data: Value = response.json().await.map_err(|e| format!("Could not read API response: {}", e))?;
    if !status.is_success() {
        let message = data.get("error").and_then(|e| e.get("message")).and_then(Value::as_str).unwrap_or("Gemini API request failed");
        return Err(format!("API error ({}): {}", status, message));
    }
    data.get("candidates").and_then(|c| c.get(0)).and_then(|c| c.get("content")).and_then(|c| c.get("parts")).and_then(Value::as_array).and_then(|parts| parts.iter().find_map(|p| p.get("text").and_then(Value::as_str))).map(|s| s.to_string()).ok_or_else(|| "The AI returned an empty response. Try again.".into())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![save_settings, has_api_key, chat])
        .run(tauri::generate_context!())
        .expect("error while running MINI EMO");
}

fn main() { run(); }
