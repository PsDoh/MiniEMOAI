
import './style.css';
import { invoke } from '@tauri-apps/api/core';
import { getCurrentWindow } from '@tauri-apps/api/window';

const $ = id => document.getElementById(id);
const canvas = $('face');
const ctx = canvas.getContext('2d');
const win = getCurrentWindow();

const state = {
  mood: 'idle',
  blink: 0,
  nextBlink: performance.now() + 1800,
  lookX: 0,
  lookY: 0,
  targetX: 0,
  targetY: 0,
  talkingUntil: 0,
  listening: false,
  busy: false,
  panel: false,
  history: []
};

let toastTimer;

function toast(s) {
  $('toast').textContent = s;
  $('toast').classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(
    () => $('toast').classList.remove('show'),
    2400
  );
}

function setMood(m) {
  state.mood = m;

  $('mood-label').textContent = ({
    idle: 'Just hanging out',
    happy: 'Feeling happy',
    curious: 'Curious',
    thinking: 'Thinking…',
    talking: 'Talking to you',
    listening: 'Listening…',
    sleepy: 'A little sleepy',
    sad: 'A little sad',
    surprised: 'Whoa!'
  })[m] || 'Here with you';
}

function eye(x, y, w, h, blink) {
  const eh = Math.max(2, h * (1 - blink));
  const m = state.mood;

  ctx.save();
  ctx.translate(x, y);
  ctx.shadowColor = '#32aaff';
  ctx.shadowBlur = 24;

  const g = ctx.createLinearGradient(
    0, -h / 2, 0, h / 2
  );

  g.addColorStop(0, '#b9f4ff');
  g.addColorStop(.3, '#63caff');
  g.addColorStop(1, '#1886ed');

  ctx.fillStyle = g;
  ctx.beginPath();

  if (m === 'happy') {
    ctx.moveTo(-w / 2, h * .18);
    ctx.quadraticCurveTo(0, -h * .72, w / 2, h * .18);
    ctx.quadraticCurveTo(0, h * .75, -w / 2, h * .18);
  } else if (m === 'sad') {
    ctx.moveTo(-w / 2, -h * .05);
    ctx.quadraticCurveTo(0, h * .72, w / 2, -h * .05);
    ctx.lineTo(w / 2, -h * .3);
    ctx.quadraticCurveTo(0, h * .35, -w / 2, -h * .3);
  } else {
    ctx.ellipse(
      0,
      0,
      w / 2,
      m === 'sleepy'
        ? Math.max(2, eh * .22)
        : Math.max(1, eh / 2),
      0,
      0,
      Math.PI * 2
    );
  }

  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.fillStyle = 'rgba(255,255,255,.75)';

  ctx.beginPath();
  ctx.ellipse(
    -w * .16,
    -eh * .16,
    w * .075,
    Math.max(1, eh * .09),
    -.3,
    0,
    Math.PI * 2
  );

  ctx.fill();
  ctx.restore();
}

function render(now) {
  const W = canvas.width;
  const H = canvas.height;

  ctx.clearRect(0, 0, W, H);

  const bg = ctx.createRadialGradient(
    W / 2, H * .42, 20,
    W / 2, H * .5, 290
  );

  bg.addColorStop(0, 'rgba(22,55,92,.22)');
  bg.addColorStop(1, 'rgba(0,0,0,0)');

  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  ctx.save();
  ctx.globalAlpha = .045;
  ctx.fillStyle = '#8fcaff';

  for (let y = 0; y < H; y += 5) {
    ctx.fillRect(0, y, W, 1);
  }

  ctx.restore();

  if (now > state.nextBlink && state.blink === 0) {
    state.blink = 1;
    state.nextBlink = now + Math.random() * 2600 + 2300;
  }

  if (state.blink > 0) {
    state.blink = Math.max(0, state.blink - .16);
  }

  if (
    now > state.talkingUntil &&
    state.mood === 'talking'
  ) {
    setMood('idle');
  }

  state.lookX +=
    (state.targetX - state.lookX) * .035;

  state.lookY +=
    (state.targetY - state.lookY) * .035;

  if (state.dodgeUntil && now < state.dodgeUntil) { state.lookX += (state.targetX-state.lookX)*.22; state.lookY += (state.targetY-state.lookY)*.22; } else if (state.gestureActionUntil && now > state.gestureActionUntil) { state.targetX=0; state.targetY=0; state.dodgeUntil=0; state.gestureActionUntil=0; if(state.mood==='surprised'||state.mood==='curious'||state.mood==='happy') setMood('idle'); }
  const bob = Math.sin(now / 850) * 2.2;
  const ew = 112;
  const eh = 150;
  const gap = 65;
  const cy = H * .47 + bob + state.lookY;
  const faceShiftX = state.lookX;

  eye(W / 2 - gap - ew / 2 + faceShiftX, cy, ew, eh, state.blink);
  eye(W / 2 + gap + ew / 2 + faceShiftX, cy, ew, eh, state.blink);

  if (['listening', 'talking'].includes(state.mood)) {
    ctx.save();

    ctx.strokeStyle =
      state.mood === 'listening'
        ? 'rgba(80,220,255,.45)'
        : 'rgba(76,170,255,.42)';

    ctx.lineWidth = 3;
    ctx.shadowColor = '#3abaff';
    ctx.shadowBlur = 12;
    ctx.beginPath();

    for (let i = 0; i <= 40; i++) {
      const x = 100 + i * 8;

      const amp =
        state.mood === 'talking'
          ? 10 + Math.sin(now / 80 + i * .8) * 9
          : 5 + Math.sin(now / 180 + i * .4) * 4;

      const y =
        405 + Math.sin(i * .5 + now / 190) * amp;

      if (i) ctx.lineTo(x, y);
      else ctx.moveTo(x, y);
    }

    ctx.stroke();
    ctx.restore();
  }

  requestAnimationFrame(render);
}

requestAnimationFrame(render);

function trackPointer(e) {
  const r = canvas.getBoundingClientRect();

  state.targetX =
    ((e.clientX - r.left) / r.width - .5) * 18;

  state.targetY =
    ((e.clientY - r.top) / r.height - .5) * 12;
}

canvas.addEventListener('pointermove', trackPointer);
$('face-hit').addEventListener('pointermove', trackPointer);

$('face-hit').addEventListener('pointerleave', () => {
  state.targetX = 0;
  state.targetY = 0;
});

canvas.addEventListener('pointerleave', () => {
  state.targetX = 0;
  state.targetY = 0;
});

$('face-hit').addEventListener('click', () => {
  state.panel = !state.panel;

  $('panel').classList.toggle('hidden', !state.panel);

  if (state.panel) {
    $('message-input').focus();
  }
});

$('settings-toggle').addEventListener('click', () => {
  $('settings').classList.toggle('hidden');
});

$('minimize').addEventListener('click', () => {
  win.minimize();
});

$('close').addEventListener('click', () => {
  win.close();
});

$('drag-handle').addEventListener('pointerdown', async e => {
  if (e.target.closest('button')) return;

  try {
    await win.startDragging();
  } catch {}
});

const providerDefaults = {
  cloudflare: '@cf/zai-org/glm-4.7-flash',
  openai: 'gpt-4o-mini',
  gemini: 'gemini-2.5-flash'
};

function updateProviderFields(resetModel = false) {
  const provider = $('provider').value;
  const isCloudflare = provider === 'cloudflare';
  $('account-id-row').classList.toggle('hidden', !isCloudflare);

  const labels = {
    cloudflare: 'Cloudflare API token',
    openai: 'OpenAI API key',
    gemini: 'Gemini API key'
  };
  $('api-key-label').childNodes[0].textContent = labels[provider];
  $('api-key').placeholder = `Paste ${labels[provider]}`;
  if (resetModel || !$('model-name').value.trim()) {
    $('model-name').value = providerDefaults[provider];
  }
}

$('provider').addEventListener('change', () => updateProviderFields(true));

async function refreshSettingsStatus() {
  const saved = await invoke('get_settings');
  $('provider').value = saved.provider;
  $('model-name').value = saved.model;
  $('account-id').value = saved.cloudflareAccountId || '';
  updateProviderFields(false);
  $('key-status').textContent = saved.hasApiKey
    ? `✓ API credentials saved for ${saved.provider}. Key is hidden.`
    : 'No complete API credentials saved for this provider.';
  return saved;
}

$('save-settings').addEventListener('click', async () => {
  const button = $('save-settings');
  button.disabled = true;
  button.textContent = 'Saving…';

  try {
    const saved = await invoke('save_settings', {
      provider: $('provider').value,
      apiKey: $('api-key').value.trim(),
      accountId: $('account-id').value.trim(),
      model: $('model-name').value.trim()
    });

    $('api-key').value = '';
    $('key-status').textContent = saved.hasApiKey
      ? `✓ Saved successfully for ${saved.provider}. Key is hidden.`
      : 'Provider/model saved, but API key or Account ID is still missing.';
    toast(saved.hasApiKey ? 'Settings saved successfully' : 'Settings saved; add missing credentials');
  } catch (e) {
    $('key-status').textContent = 'Save failed: ' + String(e);
    toast('Could not save settings: ' + String(e));
  } finally {
    button.disabled = false;
    button.textContent = 'Save settings';
  }
});

function addBubble(text, kind) {
  const el = document.createElement('div');

  el.className = 'bubble ' + kind;
  el.textContent = text;

  $('messages').appendChild(el);
  $('messages').scrollTop = $('messages').scrollHeight;
}

let availableVoices = [];

function loadVoices() {
  if (!('speechSynthesis' in window)) return;
  availableVoices = window.speechSynthesis.getVoices();
  const select = $('voice-name');
  if (!select) return;
  const previous = localStorage.getItem('mini-emo-voice-name') || '';
  select.innerHTML = '<option value="">Otomatis (Bahasa Indonesia)</option>';
  const sorted = [...availableVoices].sort((a, b) => {
    const ai = /^id(-|_)/i.test(a.lang) ? 0 : 1;
    const bi = /^id(-|_)/i.test(b.lang) ? 0 : 1;
    return ai - bi || a.name.localeCompare(b.name);
  });
  for (const voice of sorted) {
    const option = document.createElement('option');
    option.value = voice.voiceURI;
    option.textContent = `${voice.name} (${voice.lang})`;
    select.appendChild(option);
  }
  if ([...select.options].some(o => o.value === previous)) select.value = previous;
}

if ('speechSynthesis' in window) {
  loadVoices();
  window.speechSynthesis.addEventListener?.('voiceschanged', loadVoices);
}

function speak(text) {
  if (!('speechSynthesis' in window)) {
    toast('Fitur suara tidak tersedia di perangkat ini.');
    return;
  }
  window.speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  const selectedLang = $('voice-language')?.value || 'id-ID';
  u.lang = selectedLang === 'auto' ? 'id-ID' : selectedLang;

  const voiceId = $('voice-name')?.value || '';
  const selectedVoice = availableVoices.find(v => v.voiceURI === voiceId);
  if (selectedVoice) {
    u.voice = selectedVoice;
    u.lang = selectedVoice.lang;
  } else {
    const localIndonesian = availableVoices.find(v => /^id(-|_)/i.test(v.lang));
    if (localIndonesian && (selectedLang === 'auto' || selectedLang === 'id-ID')) {
      u.voice = localIndonesian;
      u.lang = localIndonesian.lang;
    }
  }

  const style = $('voice-style')?.value || 'emo';
  const customRate = Number($('voice-rate')?.value || 0.95);
  if (style === 'emo') {
    // Bright, playful high-pitched cartoon-robot delivery. Timbre still depends on Windows TTS.
    u.rate = customRate;
    u.pitch = 1.28;
  } else if (style === 'soft') {
    u.rate = Math.max(0.75, customRate - 0.05);
    u.pitch = 1.02;
  } else {
    u.rate = Math.min(1.2, customRate + 0.10);
    u.pitch = 1.38;
  }
  u.volume = 1;
  u.onstart = () => setMood('talking');
  u.onend = () => setMood('idle');
  u.onerror = () => toast('Suara gagal diputar. Coba pilih suara Windows yang lain.');
  window.speechSynthesis.speak(u);
}

$('voice-name')?.addEventListener('change', () => {
  localStorage.setItem('mini-emo-voice-name', $('voice-name').value);
});
$('voice-style')?.addEventListener('change', () => {
  localStorage.setItem('mini-emo-voice-style', $('voice-style').value);
});
$('voice-rate')?.addEventListener('change', () => {
  localStorage.setItem('mini-emo-voice-rate', $('voice-rate').value);
});
$('test-voice')?.addEventListener('click', () => speak('Haaai! Aku MINI EMO! Bip-bip! Ayo main dan ngobrol bareng aku!'));

// Restore local voice preferences after the controls exist.
if ($('voice-style')) $('voice-style').value = localStorage.getItem('mini-emo-voice-style') || 'emo';
if ($('voice-rate')) $('voice-rate').value = localStorage.getItem('mini-emo-voice-rate') || '0.95';

// Webcam hand tracking (MediaPipe). Camera is opt-in and processed locally in the app.
let cameraStream = null;
let handLandmarker = null;
let cameraLoop = false;
let lastVideoTime = -1;
let lastGestureAt = 0;
let recordingGesture = false;
let recordingSamples = [];
let customGestures = [];
try { customGestures = JSON.parse(localStorage.getItem('mini-emo-custom-gestures') || '[]'); } catch {}

function gestureFeatures(landmarks) {
  // Normalize landmarks relative to wrist and palm size for a simple pose fingerprint.
  const wrist = landmarks[0];
  const middleBase = landmarks[9];
  const scale = Math.max(0.001, Math.hypot(middleBase.x-wrist.x, middleBase.y-wrist.y));
  return landmarks.slice(1).flatMap(p => [(p.x-wrist.x)/scale, (p.y-wrist.y)/scale]);
}
function averageFeatures(samples) {
  return samples[0].map((_,i)=>samples.reduce((sum,row)=>sum+row[i],0)/samples.length);
}
function featureDistance(a,b) {
  if (!a || !b || a.length!==b.length) return Infinity;
  let sum=0; for(let i=0;i<a.length;i++) sum+=(a[i]-b[i])**2;
  return Math.sqrt(sum/a.length);
}
function fingerExtended(lm, tip, pip) { return Math.hypot(lm[tip].x-lm[0].x,lm[tip].y-lm[0].y) > Math.hypot(lm[pip].x-lm[0].x,lm[pip].y-lm[0].y)*1.18; }
function recognizeBasicGesture(lm) {
  const index=fingerExtended(lm,8,6), middle=fingerExtended(lm,12,10), ring=fingerExtended(lm,16,14), pinky=fingerExtended(lm,20,18);
  const thumb=Math.hypot(lm[4].x-lm[5].x,lm[4].y-lm[5].y) > Math.hypot(lm[3].x-lm[5].x,lm[3].y-lm[5].y)*1.12;
  if(index && !middle && !ring && !pinky && thumb) return 'finger-point';
  if(index && middle && ring && pinky) return 'open-palm';
  if(!index && !middle && !ring && !pinky) return 'fist';
  return 'hand';
}
function reactToGesture(name) {
  const now=performance.now(); if(now-lastGestureAt<1100) return;
  lastGestureAt=now;
  $('gesture-status').textContent='Gerakan terdeteksi: '+name;
  if(name==='finger-point') {
    setMood('surprised'); state.dodgeUntil=now+1100; state.targetX = (Math.random()<.5?-1:1)*26; state.targetY=-12;
    $('status-text').textContent='whoa!';
  } else if(name==='open-palm') {
    setMood('happy'); state.targetX=0; state.targetY=-4; state.gestureActionUntil=now+1200;
  } else if(name==='fist') {
    setMood('curious'); state.targetX=0; state.targetY=5; state.gestureActionUntil=now+1000;
  } else {
    const match=customGestures.find(g=>featureDistance(g.features, window.currentHandFeatures)<0.22);
    if(match) playCustomAction(match.action, match.name);
  }
}
function playCustomAction(action, label='gerakan khusus') {
  const now=performance.now(); state.gestureActionUntil=now+1500;
  $('gesture-status').textContent='MINI EMO mengenali: '+label;
  if(action==='dodge') { setMood('surprised'); state.dodgeUntil=now+1000; state.targetX=25; }
  else if(action==='surprised') { setMood('surprised'); state.targetY=-12; }
  else if(action==='happy'||action==='wave') { setMood('happy'); state.targetX=0; }
  else { setMood('curious'); state.targetX=-8; }
}
async function startHandCamera() {
  try {
    if(!navigator.mediaDevices?.getUserMedia) throw new Error('Akses webcam tidak tersedia di WebView ini.');
    cameraStream=await navigator.mediaDevices.getUserMedia({video:{facingMode:'user',width:{ideal:640},height:{ideal:480}},audio:false});
    const video=$('hand-camera'); video.srcObject=cameraStream; await video.play();
    $('camera-indicator').classList.remove('hidden'); $('camera-start').disabled=true; $('camera-stop').disabled=false; $('record-gesture').disabled=false;
    $('gesture-status').textContent='Memuat pengenal gerakan tangan…';
    if(!handLandmarker) {
      const vision=await import('https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/+esm');
      const fileset=await vision.FilesetResolver.forVisionTasks('https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm');
      handLandmarker=await vision.HandLandmarker.createFromOptions(fileset,{baseOptions:{modelAssetPath:'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task',delegate:'CPU'},runningMode:'VIDEO',numHands:1,minHandDetectionConfidence:.55,minHandPresenceConfidence:.5,minTrackingConfidence:.5});
    }
    cameraLoop=true; $('gesture-status').textContent='Webcam aktif. Tunjukkan telapak tangan ke kamera.'; detectHands();
  } catch(e) {
    stopHandCamera(); $('gesture-status').textContent='Webcam gagal: '+String(e); toast('Tidak bisa mengaktifkan webcam. Periksa izin kamera.');
  }
}
function detectHands() {
  if(!cameraLoop || !handLandmarker) return;
  const video=$('hand-camera');
  if(video.readyState>=2 && video.currentTime!==lastVideoTime) {
    lastVideoTime=video.currentTime;
    const result=handLandmarker.detectForVideo(video,performance.now());
    if(result.landmarks?.length) {
      const lm=result.landmarks[0]; window.currentHandFeatures=gestureFeatures(lm);
      if(recordingGesture) {
        recordingSamples.push(window.currentHandFeatures);
        if(recordingSamples.length>=24) finishGestureRecording();
      } else {
        const basic=recognizeBasicGesture(lm);
        if(basic!=='hand') reactToGesture(basic);
        else {
          const custom=customGestures.find(g=>featureDistance(g.features,window.currentHandFeatures)<0.16);
          if(custom && performance.now()-lastGestureAt>1200) { lastGestureAt=performance.now(); playCustomAction(custom.action,custom.name); }
        }
      }
    }
  }
  requestAnimationFrame(detectHands);
}
function stopHandCamera() {
  cameraLoop=false; recordingGesture=false; recordingSamples=[];
  if(cameraStream) cameraStream.getTracks().forEach(t=>t.stop()); cameraStream=null;
  const video=$('hand-camera'); if(video) video.srcObject=null;
  $('camera-indicator')?.classList.add('hidden');
  if($('camera-start')) $('camera-start').disabled=false;
  if($('camera-stop')) $('camera-stop').disabled=true;
  if($('record-gesture')) $('record-gesture').disabled=true;
  if($('gesture-status')) $('gesture-status').textContent='Webcam mati.';
  state.targetX=0; state.targetY=0; setMood('idle');
}
function finishGestureRecording() {
  recordingGesture=false;
  const name=$('custom-gesture-name').value.trim() || `Gerakan ${customGestures.length+1}`;
  const action=$('custom-gesture-action').value;
  const features=averageFeatures(recordingSamples);
  customGestures.push({name,action,features});
  customGestures=customGestures.slice(-12);
  localStorage.setItem('mini-emo-custom-gestures',JSON.stringify(customGestures));
  recordingSamples=[]; $('record-gesture').textContent='Rekam gerakan tangan';
  $('gesture-status').textContent=`Tersimpan: ${name}. Coba ulangi pose itu.`; toast('Gerakan khusus berhasil disimpan!');
}
$('camera-start').addEventListener('click',startHandCamera);
$('camera-stop').addEventListener('click',stopHandCamera);
$('record-gesture').addEventListener('click',()=>{
  if(!cameraLoop) return;
  recordingGesture=true; recordingSamples=[]; $('record-gesture').textContent='Sedang merekam pose…';
  $('gesture-status').textContent='Tahan pose tangan yang ingin kamu ajarkan selama beberapa detik.';
});
window.addEventListener('beforeunload',stopHandCamera);

async function sendMessage(text) {
  text = text.trim();

  if (!text || state.busy) return;

  addBubble(text, 'user');
  $('message-input').value = '';

  state.busy = true;
  setMood('thinking');
  $('status-text').textContent = 'thinking';

  try {
    const answer = await invoke('chat', {
      message: text,
      history: state.history
    });

    addBubble(answer, 'bot');

    state.history.push(
      { role: 'user', text },
      { role: 'model', text: answer }
    );

    if (state.history.length > 16) {
      state.history = state.history.slice(-16);
    }

    localStorage.setItem(
      'mini-emo-history',
      JSON.stringify(state.history)
    );

    setMood('talking');

    state.talkingUntil =
      performance.now() +
      Math.min(6000, Math.max(1800, answer.length * 22));

    speak(answer);

  } catch (e) {
    addBubble(
      'Connection issue: ' + String(e),
      'error'
    );

    setMood('curious');

  } finally {
    state.busy = false;
    $('status-text').textContent = 'online';
  }
}

$('chat-form').addEventListener('submit', e => {
  e.preventDefault();
  sendMessage($('message-input').value);
});

const SR =
  window.SpeechRecognition ||
  window.webkitSpeechRecognition;

let recognition;

if (SR) {
  recognition = new SR();

  recognition.continuous = false;
  recognition.interimResults = false;
  recognition.lang = 'id-ID';

  recognition.onstart = () => {
    state.listening = true;
    setMood('listening');

    $('voice-state').textContent = 'Listening…';
    $('mic').textContent = '■';
  };

  recognition.onresult = e => {
    $('message-input').value =
      e.results[0][0].transcript;

    sendMessage($('message-input').value);
  };

  recognition.onerror = e => {
    toast('Voice input: ' + e.error);
  };

  recognition.onend = () => {
    state.listening = false;

    if (state.mood === 'listening') {
      setMood('idle');
    }

    $('voice-state').textContent = 'Voice input ready';
    $('mic').textContent = '🎙';
  };
}

$('mic').addEventListener('click', () => {
  if (!recognition) {
    toast(
      'Speech recognition is not available here. Use text input.'
    );
    return;
  }

  try {
    recognition.lang =
      $('voice-language').value === 'auto'
        ? 'id-ID'
        : $('voice-language').value;

    if (state.listening) {
      recognition.stop();
    } else {
      recognition.start();
    }

  } catch {
    toast('Microphone is busy. Try again.');
  }
});

$('clear-chat').addEventListener('click', () => {
  state.history = [];

  localStorage.removeItem('mini-emo-history');
  $('messages').innerHTML = '';

  addBubble(
    'Obrolan baru dimulai. Mau bahas apa?' ,
    'bot'
  );
});

try {
  state.history = JSON.parse(
    localStorage.getItem('mini-emo-history') || '[]'
  ).slice(-16);

  for (const m of state.history) {
    addBubble(
      m.text,
      m.role === 'user' ? 'user' : 'bot'
    );
  }
} catch {}

async function checkApiKey() {
  try {
    const saved = await refreshSettingsStatus();
    if (!saved.hasApiKey) {
      $('settings').classList.remove('hidden');
      toast('Choose an AI provider and add its API credentials in settings');
    }
  } catch (e) {
    toast('Could not load saved settings: ' + String(e));
  }
}

checkApiKey();
