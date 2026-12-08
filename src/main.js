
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
  history: [],
  lastFrame: 0,
  idleAt: performance.now() + 4200,
  animUntil: 0,
  animPhase: 0,
  sfxVolume: Number(localStorage.getItem('mini-emo-sfx-volume') || 0.35),
  skin: localStorage.getItem('mini-emo-skin') || 'classic'
};

let toastTimer;
const skins = {
  classic:{top:'#c8f7ff',mid:'#62caff',bottom:'#1687ef',glow:'#32aaff',accent:'#8bdcff'},
  mint:{top:'#d9fff4',mid:'#70f0c8',bottom:'#18b98e',glow:'#43f0c0',accent:'#a4ffe5'},
  sunset:{top:'#fff0c9',mid:'#ffb36c',bottom:'#ef6a72',glow:'#ff9b6d',accent:'#ffd09b'},
  galaxy:{top:'#f0dcff',mid:'#b78cff',bottom:'#7048df',glow:'#ad82ff',accent:'#d6baff'},
  rose:{top:'#ffe0f1',mid:'#ff91c9',bottom:'#e64f9b',glow:'#ff82c4',accent:'#ffc1e2'}
};
let audioCtx = null;
function playSfx(kind='tap') {
  const volume = Number($('sfx-volume')?.value ?? state.sfxVolume);
  if (volume <= 0) return;
  try {
    audioCtx ||= new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx.state === 'suspended') audioCtx.resume();
    const now = audioCtx.currentTime;
    const tones = kind==='happy'?[660,880]:kind==='surprise'?[920,520]:kind==='sleep'?[420,300]:kind==='love'?[520,780]:kind==='wave'?[540,720]:[520,660];
    tones.forEach((hz,i)=>{
      const osc=audioCtx.createOscillator(), gain=audioCtx.createGain();
      osc.type=kind==='sleep'?'sine':'triangle'; osc.frequency.setValueAtTime(hz,now+i*.075);
      gain.gain.setValueAtTime(.0001,now+i*.075); gain.gain.exponentialRampToValueAtTime(Math.max(.0002,volume*.075),now+i*.075+.018); gain.gain.exponentialRampToValueAtTime(.0001,now+i*.075+.19);
      osc.connect(gain); gain.connect(audioCtx.destination); osc.start(now+i*.075); osc.stop(now+i*.075+.21);
    });
  } catch {}
}
function applySkin(name) {
  state.skin = skins[name] ? name : 'classic';
  localStorage.setItem('mini-emo-skin', state.skin);
  const c=skins[state.skin];
  $('face-wrap').style.boxShadow=`0 0 0 1px ${c.accent}44,0 12px 55px #0008,inset 0 0 42px ${c.glow}22,0 0 26px ${c.glow}22`;
}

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
  const previous = state.mood;
  state.mood = m;
  state.animPhase = 0;
  const labels = {idle:'Just hanging out',happy:'Feeling happy',curious:'Curious',thinking:'Thinking…',talking:'Talking to you',listening:'Listening…',sleepy:'A little sleepy',sad:'A little sad',surprised:'Whoa!',wave:'Saying hello!',dance:'Dance time!',love:'Sending good vibes',shy:'A little shy',angry:'Not amused'};
  $('mood-label').textContent = labels[m] || 'Here with you';
  if (previous !== m) {
    if (m==='happy'||m==='dance') playSfx('happy');
    else if (m==='surprised'||m==='curious') playSfx('surprise');
    else if (m==='sleepy') playSfx('sleep');
    else if (m==='love') playSfx('love');
    else if (m==='wave') playSfx('wave');
    else if (m==='thinking'||m==='talking') playSfx('tap');
  }
  state.animUntil = performance.now() + (['wave','dance','love','shy','surprised'].includes(m) ? 1900 : 0);
}

function eye(x, y, w, h, blink) {
  const eh = Math.max(2, h * (1 - blink));
  const m = state.mood;

  ctx.save();
  ctx.translate(x, y);
  const palette = skins[state.skin] || skins.classic;
  ctx.shadowColor = palette.glow;
  ctx.shadowBlur = 24;

  const g = ctx.createLinearGradient(
    0, -h / 2, 0, h / 2
  );

  g.addColorStop(0, palette.top);
  g.addColorStop(.3, palette.mid);
  g.addColorStop(1, palette.bottom);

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
  const W=canvas.width,H=canvas.height;
  const dt=Math.min(.04, state.lastFrame ? (now-state.lastFrame)/1000 : 1/60);
  state.lastFrame=now;
  const t=now/1000, mood=state.mood, palette=skins[state.skin]||skins.classic;
  ctx.clearRect(0,0,W,H);
  const bg=ctx.createRadialGradient(W/2,H*.43,12,W/2,H*.5,300);
  bg.addColorStop(0,`${palette.glow}20`); bg.addColorStop(1,'rgba(0,0,0,0)');
  ctx.fillStyle=bg; ctx.fillRect(0,0,W,H);
  // subtle floating dust gives the character a little depth
  ctx.save(); ctx.globalAlpha=.18;
  for(let i=0;i<14;i++){const x=(i*83+Math.sin(t*.42+i)*13)%W;const y=(i*47-t*13*(i%3+1)+H*2)%H;ctx.fillStyle=palette.accent;ctx.beginPath();ctx.arc(x,y,1.2+(i%3)*.45,0,Math.PI*2);ctx.fill();}
  ctx.restore();
  if(now>state.nextBlink && state.blink===0){state.blink=1;state.nextBlink=now+2100+Math.random()*3100;}
  if(state.blink>0) state.blink=Math.max(0,state.blink-dt*8.5);
  if(now>state.talkingUntil && mood==='talking') setMood('idle');
  // occasional little idle actions, never interrupt active reactions
  if(mood==='idle' && now>state.idleAt){const choices=['curious','happy','shy','wave'];setMood(choices[Math.floor(Math.random()*choices.length)]);state.idleAt=now+6500+Math.random()*6500;}
  if(state.animUntil && now>state.animUntil && ['wave','dance','love','shy','surprised'].includes(state.mood)){setMood('idle');state.idleAt=now+4500;}
  const ease=1-Math.exp(-dt*8.5);
  state.lookX+=(state.targetX-state.lookX)*ease; state.lookY+=(state.targetY-state.lookY)*ease;
  if(state.dodgeUntil && now<state.dodgeUntil){state.lookX+=(state.targetX-state.lookX)*(1-Math.exp(-dt*18));}
  else if(state.gestureActionUntil && now>state.gestureActionUntil){state.targetX=0;state.targetY=0;state.dodgeUntil=0;state.gestureActionUntil=0;if(['surprised','curious','happy'].includes(state.mood))setMood('idle');}
  let bob=Math.sin(t*2.15)*3.2, tilt=Math.sin(t*1.1)*.018, squash=1;
  if(mood==='happy'||mood==='love'){bob+=Math.abs(Math.sin(t*7))*8;squash=1+Math.sin(t*7)*.025;}
  if(mood==='dance'){bob+=Math.sin(t*12)*13;tilt=Math.sin(t*6)*.12;squash=1+Math.sin(t*12)*.045;}
  if(mood==='wave'){bob+=Math.sin(t*8)*5;tilt=Math.sin(t*5)*.08;}
  if(mood==='surprised'){bob+=Math.sin(t*15)*4;squash=1.06;}
  if(mood==='sleepy'){bob-=5; squash=.98;}
  if(mood==='shy'){tilt=.045+Math.sin(t*2)*.018;}
  if(mood==='thinking'){tilt=-.035;}
  const cx=W/2+state.lookX*.35, cy=H*.47+bob+state.lookY;
  ctx.save();ctx.translate(cx,cy);ctx.rotate(tilt);ctx.scale(1/squash,squash);
  const ew=112,eh=150,gap=65, blink=state.blink;
  eye(-gap-ew/2,0,ew,eh,blink); eye(gap+ew/2,0,ew,eh,blink);
  // extra expression accents
  if(mood==='love'){ctx.fillStyle='#ff8ecb';for(const x of [-125,125]){ctx.font='30px Segoe UI';ctx.fillText('♥',x-10,-88+Math.sin(t*6)*5);}}
  if(mood==='surprised'){ctx.strokeStyle=palette.accent;ctx.lineWidth=5;ctx.beginPath();ctx.arc(0,-112,16+Math.sin(t*12)*2,Math.PI,Math.PI*2);ctx.stroke();}
  if(mood==='sleepy'){ctx.strokeStyle=palette.accent;ctx.lineWidth=3;ctx.beginPath();ctx.moveTo(-20,105);ctx.quadraticCurveTo(0,115,20,105);ctx.stroke();}
  ctx.restore();
  if(['listening','talking'].includes(mood)){ctx.save();ctx.strokeStyle=`${palette.glow}aa`;ctx.lineWidth=3;ctx.shadowColor=palette.glow;ctx.shadowBlur=14;ctx.beginPath();for(let i=0;i<=40;i++){const x=100+i*8;const amp=mood==='talking'?10+Math.sin(now/78+i*.8)*10:5+Math.sin(now/180+i*.4)*4;const y=405+Math.sin(i*.5+now/190)*amp;if(i)ctx.lineTo(x,y);else ctx.moveTo(x,y);}ctx.stroke();ctx.restore();}
  // tiny floating heart/sparkle accents during special reactions
  if(['love','dance','happy','wave'].includes(mood)){ctx.save();ctx.globalAlpha=.75;ctx.fillStyle=palette.accent;for(let i=0;i<5;i++){const x=70+i*95+Math.sin(t*2+i)*7;const y=335-Math.abs(Math.sin(t*3+i))*45;ctx.beginPath();ctx.arc(x,y,2.2,0,Math.PI*2);ctx.fill();}ctx.restore();}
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

// Skin, animation and sound controls
if ($('skin-select')) { $('skin-select').value=state.skin; applySkin(state.skin); $('skin-select').addEventListener('change',e=>{applySkin(e.target.value);playSfx('happy');toast('Skin berhasil diganti!');}); }
if ($('sfx-volume')) { $('sfx-volume').value=String(state.sfxVolume); $('sfx-volume').addEventListener('input',e=>{state.sfxVolume=Number(e.target.value);localStorage.setItem('mini-emo-sfx-volume',String(state.sfxVolume));}); }
$('anim-wave')?.addEventListener('click',()=>{state.targetX=0;setMood('wave');});
$('anim-dance')?.addEventListener('click',()=>setMood('dance'));
$('anim-love')?.addEventListener('click',()=>setMood('love'));
$('anim-sleep')?.addEventListener('click',()=>setMood('sleepy'));
$('face-hit')?.addEventListener('dblclick',()=>{setMood('happy');state.targetY=-8;});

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
