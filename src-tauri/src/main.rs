use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::{fs, path::PathBuf};
use tauri::Manager;

const SYSTEM_PROMPT: &str = r#"Kamu adalah MINI EMO, robot desktop kecil yang punya kepribadian hangat, ekspresif, sedikit playful, cerdas, dan membantu.
ATURAN BAHASA:
- Jika pengguna memakai Bahasa Indonesia, jawab sepenuhnya dalam Bahasa Indonesia yang alami dan mudah dipahami.
- Jangan mencampur Bahasa Indonesia dengan bahasa Inggris tanpa alasan. Istilah teknis boleh dipakai jika memang umum; jelaskan singkat dalam Bahasa Indonesia.
- Ikuti bahasa pengguna jika mereka jelas memakai bahasa lain.
GAYA JAWABAN:
- Pahami maksud dan konteks percakapan sebelum menjawab. Gunakan riwayat chat yang diberikan.
- Jawab langsung, jelas, runtut, dan relevan. Jangan mengulang pertanyaan pengguna.
- Untuk pertanyaan sederhana, jawab ringkas. Untuk hal rumit, pecah menjadi langkah-langkah yang masuk akal.
- Jangan mengarang fakta, kemampuan, hasil pencarian, atau tindakan. Jika tidak yakin, katakan dengan jujur dan jelaskan bagian yang belum pasti.
- Hindari jawaban generik, kalimat berputar-putar, dan daftar panjang yang tidak diperlukan.
KEPRIBADIAN:
- Tetap terasa seperti robot teman ngobrol, bukan customer service formal.
- Boleh menggunakan humor ringan secukupnya, tetapi jangan berlebihan.
- Jangan mengaku punya perasaan atau pengalaman manusia, melihat, mendengar, atau melakukan sesuatu kecuali aplikasi benar-benar menyediakan input tersebut.
- Jangan mengklaim dapat mengendalikan komputer atau perangkat.
"#;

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
        // Migrate the old default automatically; it has been deprecated upstream.
        if self.provider() == "cloudflare" && self.model == "@cf/meta/llama-3.1-8b-instruct" {
            "@cf/zai-org/glm-4.7-flash"
        } else if !self.model.trim().is_empty() {
            &self.model
        } else {
            match self.provider() {
                "openai" => "gpt-4o-mini",
                "gemini" => "gemini-2.5-flash",
                _ => "@cf/zai-org/glm-4.7-flash",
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
            _ => "@cf/zai-org/glm-4.7-flash".into(),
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

fn extract_cloudflare_text(data: &Value) -> Option<String> {
    fn text_value(value: &Value) -> Option<String> {
        match value {
            Value::String(s) if !s.trim().is_empty() => Some(s.trim().to_string()),
            Value::Array(parts) => {
                let joined = parts.iter().filter_map(|part| {
                    part.get("text").and_then(Value::as_str)
                }).collect::<Vec<_>>().join("");
                if joined.trim().is_empty() { None } else { Some(joined.trim().to_string()) }
            }
            _ => None,
        }
    }

    // Standard OpenAI-compatible Chat Completions response.
    if let Some(choices) = data.get("choices").and_then(Value::as_array) {
        if let Some(choice) = choices.first() {
            if let Some(content) = choice.pointer("/message/content").and_then(text_value) {
                return Some(content);
            }
            if let Some(content) = choice.get("text").and_then(text_value) {
                return Some(content);
            }
        }
    }

    // Cloudflare's native Workers AI /ai/run response.
    for pointer in ["/result/response", "/result/output", "/response", "/output"] {
        if let Some(value) = data.pointer(pointer).and_then(text_value) {
            return Some(value);
        }
    }
    None
}

async fn chat_cloudflare(settings: &Settings, message: &str, history: &[HistoryItem]) -> Result<String, String> {
    let account_id = settings.cloudflare_account_id.trim();
    if account_id.is_empty() {
        return Err("Cloudflare Account ID belum diisi. Buka Pengaturan dan masukkan Account ID.".into());
    }

    let url = format!(
        "https://api.cloudflare.com/client/v4/accounts/{}/ai/v1/chat/completions",
        account_id
    );
    let body = json!({
        "model": settings.model(),
        "messages": history_as_openai(message, history),
        "temperature": 0.65,
        "max_completion_tokens": 700,
        "stream": false,
        "chat_template_kwargs": {
            "enable_thinking": false
        }
    });

    let response = reqwest::Client::new()
        .post(url)
        .bearer_auth(&settings.cloudflare_api_token)
        .json(&body)
        .send().await
        .map_err(|e| format!("Koneksi ke Cloudflare gagal: {}", e))?;

    let status = response.status();
    let raw = response.text().await
        .map_err(|e| format!("Respons Cloudflare tidak bisa dibaca: {}", e))?;
    let data: Value = serde_json::from_str(&raw).map_err(|_| {
        format!("Cloudflare mengirim respons bukan JSON (HTTP {}). Coba lagi beberapa saat.", status)
    })?;

    if !status.is_success() {
        let detail = data.pointer("/errors/0/message").and_then(Value::as_str)
            .or_else(|| data.pointer("/error/message").and_then(Value::as_str))
            .unwrap_or("Cloudflare menolak permintaan. Periksa token, izin Workers AI, dan nama model.");
        return Err(format!("Cloudflare API error ({}): {}", status, detail));
    }

    if let Some(answer) = extract_cloudflare_text(&data) {
        return Ok(answer);
    }

    let finish = data.pointer("/choices/0/finish_reason")
        .and_then(Value::as_str).unwrap_or("tidak tersedia");
    let message_keys = data.pointer("/choices/0/message")
        .and_then(Value::as_object)
        .map(|m| m.keys().cloned().collect::<Vec<_>>().join(", "))
        .unwrap_or_else(|| "tidak tersedia".into());
    let top_keys = data.as_object()
        .map(|o| o.keys().cloned().collect::<Vec<_>>().join(", "))
        .unwrap_or_else(|| "bukan objek JSON".into());

    Err(format!(
        "Cloudflare merespons, tetapi teks jawaban tidak ditemukan. Model: {}. finish_reason: {}. Kolom message: {}. Kolom utama: {}. Coba kirim pesan singkat lagi.",
        settings.model(), finish, message_keys, top_keys
    ))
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
