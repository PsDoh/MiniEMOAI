# MINI EMO Screen Edition (starter v0.1.0)

A lightweight Windows desktop companion prototype: frameless floating OLED-style face, canvas expressions, click-to-open chat panel, text chat through Gemini API, speech synthesis, and optional browser speech recognition.

## Requirements
- Windows 10 64-bit (WebView2 is normally included on Windows 10 1803+)
- Node.js LTS
- Rust stable (rustup)
- Microsoft C++ Build Tools with **Desktop development with C++**

Tauri's Windows prerequisites: https://v2.tauri.app/start/prerequisites/

## Run in development
1. Extract the ZIP to a normal folder, e.g. `C:\MiniEmoScreenEdition`.
2. Install Node.js LTS and Rust stable.
3. Install Microsoft C++ Build Tools; select **Desktop development with C++**.
4. Open Command Prompt in the project folder.
5. Run:

```bat
npm install
npm run tauri dev
```

## Build Windows installer

```bat
npm run tauri build
```

The NSIS installer should be created under `src-tauri\target\release\bundle\nsis\`.

## Configure Gemini
1. Create an API key in Google AI Studio: https://aistudio.google.com/app/apikey
2. Open MINI EMO, click the gear icon, paste the key, and save.
3. Default model is `gemini-2.5-flash`. If your account does not have access, use a model currently listed for your API key in Google AI Studio.

Gemini free-tier access and rate limits can change. Check the official pricing page: https://ai.google.dev/gemini-api/docs/pricing

## Controls
- Click the robot face to show/hide chat.
- Drag the top MINI EMO strip to move the floating window.
- Use the gear in the chat panel to set API key/model.
- Mic button uses the system WebView speech recognition if available; otherwise type messages. Choose the voice language in Settings (Auto detect defaults microphone recognition to Indonesian).
- Robot voice uses the Windows/WebView speech synthesis voice available on the PC.
- The X button hides the app; the dash minimizes it.

## Notes / limitations in this prototype
- This is a first working foundation, not a pixel-perfect copy of the commercial EMO robot.
- Speech recognition support depends on Windows WebView2 and available speech services; text chat always remains available.
- The Gemini API key is stored in the current Windows user's local app-data folder as a local settings file. It is not uploaded anywhere by this project except being sent to Google's API when a chat request is made. Do not share your Windows account or API key. A later version can use Windows Credential Manager for stronger key storage.
- Gemini API free-tier availability, model names, quotas, and data handling are controlled by Google and may change. Do not send sensitive personal information.
- The application does not control the computer or access the webcam in this version.

## Project structure

```text
MiniEmoScreenEdition/
  index.html
  package.json
  vite.config.js
  src/
    main.js
    style.css
  src-tauri/
    Cargo.toml
    build.rs
    tauri.conf.json
    capabilities/default.json
    src/main.rs
```


## AI providers (OpenAI, Gemini, Cloudflare Workers AI)
MINI EMO supports three providers. Open Settings and select the provider, then enter its credentials and model:

- **Cloudflare Workers AI** (default): API token + Account ID. Default model: `@cf/meta/llama-3.1-8b-instruct`.
- **OpenAI API**: API key. Default model: `gpt-4o-mini`.
- **Google Gemini**: API key. Default model: `gemini-2.5-flash`.

The API token/key field is intentionally cleared after saving. The app shows a confirmation that credentials were saved; it does not display the secret again. Leave the key field blank to keep the already saved key for that provider. Credentials are stored in the current Windows user's Tauri app-data folder. Do not upload `settings.json` or API credentials to GitHub.

Cloudflare Workers AI requires both an API token and Account ID. Create a token from the Workers AI REST API page and keep it private. Cloudflare currently documents a free allocation of 10,000 Neurons per day on the Workers Free plan; usage and model availability are subject to Cloudflare's current limits. See:
https://developers.cloudflare.com/workers-ai/get-started/rest-api/
https://developers.cloudflare.com/workers-ai/platform/pricing/

OpenAI API billing is separate from a ChatGPT subscription. Gemini and OpenAI account eligibility and terms apply; do not bypass provider age requirements.


## MINI EMO Indonesian Natural Edition

- Cloudflare default model: `@cf/zai-org/glm-4.7-flash` (check current availability in your Cloudflare account).
- Cloudflare requests use the OpenAI-compatible chat-completions endpoint and role-based message history.
- The system prompt prioritizes natural Indonesian when the user writes in Indonesian.
- Voice settings include available Windows/browser voices, an EMO-like synthetic style preset, speed, and a test button. The exact sound depends on voices installed in Windows; this is a stylized approximation, not a copy of the proprietary EMO robot voice.

To change the model, open Settings and replace the Model field with an exact model ID available in your Workers AI catalog.


## Perbaikan Cloudflare (V2.1)
- Pembacaan respons Cloudflare kini mendukung format Chat Completions dan format native Workers AI.
- Jika respons kosong, aplikasi menampilkan informasi diagnostik aman (tanpa API token).
- Permintaan menggunakan `max_completion_tokens` dan menonaktifkan keluaran thinking agar jawaban percakapan langsung lebih konsisten.


## V2.2 — Webcam & Gesture Edition
- Webcam is opt-in; video is processed locally using MediaPipe Hands (one hand). No camera recording or upload is implemented.
- Basic gestures: pointing/finger-gun-like pose triggers a playful dodge, open palm triggers happy, fist triggers curious. Recognition is approximate and depends on camera angle/lighting.
- Custom gesture recorder stores a local landmark fingerprint and selected animation in localStorage.
- MediaPipe package assets/model are loaded from jsDelivr and Google Storage on first use, so internet is required for first camera initialization.
- Cartoon voice mode raises pitch and adjusts speech rate using Windows Indonesian TTS voices. It does not clone the original EMO robot voice; exact voice matching requires a licensed voice asset/service.
