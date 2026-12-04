// Rubbish Spotter: the UI and camera loop.
// Pipeline:  frame -> detector.detect() -> categorise -> tracker.update() -> render + robot event
// Only this file touches the DOM. The detector, categories and tracker are plain modules,
// so they're the parts that carry over to the robot.

import { categoryOf, COLOURS, DEFAULT_YOLO_LABELS } from './litter-classes.js';
import { Tracker } from './tracker.js';
import { CocoSsdDetector } from './detectors/coco-ssd.js';
import { YoloTfjsDetector } from './detectors/yolo-tfjs.js';

const $ = (id) => document.getElementById(id);
const view = $('view'), ctx = view.getContext('2d');
const cam = $('cam'), still = $('still');

const settings = loadSettings();
const tracker = new Tracker();
const state = {
  detector: null, source: null, stream: null, facing: 'environment',
  paused: false, busy: false, lastTracks: [], target: null,
  fpsFrames: 0, fpsStart: performance.now(),
};

// ---------- settings ----------
function loadSettings() {
  const d = { threshold: 50, showAll: false, showEvents: false, model: 'coco',
    yoloUrl: 'models/litter-yolo/model.json', yoloLabels: DEFAULT_YOLO_LABELS.join('\n') };
  try { return { ...d, ...JSON.parse(localStorage.getItem('rs-settings') || '{}') }; }
  catch { return d; }
}
function saveSettings() {
  try { localStorage.setItem('rs-settings', JSON.stringify(settings)); } catch {}
}
function fillSettingsForm() {
  $('thr').value = settings.threshold; $('thrOut').textContent = settings.threshold + '%';
  $('showAll').checked = settings.showAll; $('showEvents').checked = settings.showEvents;
  document.querySelector(`input[name=model][value=${settings.model}]`).checked = true;
  $('yoloUrl').value = settings.yoloUrl; $('yoloLabels').value = settings.yoloLabels;
}

// ---------- detector ----------
function makeDetector() {
  if (settings.model === 'yolo') {
    const labels = settings.yoloLabels.split('\n').map((s) => s.trim()).filter(Boolean);
    return new YoloTfjsDetector({ url: settings.yoloUrl, labels });
  }
  return new CocoSsdDetector();
}
async function loadDetector() {
  const msg = (t) => { $('loadMsg').textContent = t; setStatus(t); };
  state.detector = null;
  try {
    const det = makeDetector();
    await det.load(msg);
    state.detector = det;
    msg('Ready: ' + det.name);
    $('startBtn').disabled = false;
    setStatus(state.source ? 'Detecting' : 'Ready');
  } catch (err) {
    console.error(err);
    msg('Model failed to load: ' + err.message);
    setStatus('Model error');
  }
}

// ---------- sources ----------
async function startCamera() {
  stopSources();
  try {
    state.stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: { facingMode: { ideal: state.facing }, width: { ideal: 1280 }, height: { ideal: 720 } },
    });
  } catch (err) {
    $('loadMsg').textContent = err.name === 'NotAllowedError'
      ? 'Camera permission was refused. Allow it in Chrome site settings, or test with a file.'
      : 'Could not open the camera: ' + err.message + '. The page must be served over HTTPS.';
    return;
  }
  cam.srcObject = state.stream;
  await cam.play();
  beginVideo();
  $('flipBtn').disabled = false;
}
function useFile(file) {
  if (!file) return;
  stopSources();
  const url = URL.createObjectURL(file);
  if (file.type.startsWith('video/')) {
    cam.srcObject = null; cam.src = url; cam.loop = true;
    cam.onloadeddata = () => { cam.play(); beginVideo(); };
  } else {
    still.onload = () => runStill();
    still.src = url;
  }
}
function stopSources() {
  if (state.stream) state.stream.getTracks().forEach((t) => t.stop());
  state.stream = null; cam.pause(); cam.removeAttribute('src'); cam.srcObject = null;
  state.source = null; tracker.reset(); state.lastTracks = []; state.target = null;
}
function beginVideo() {
  state.source = cam; state.paused = false;
  view.width = cam.videoWidth; view.height = cam.videoHeight;
  $('splash').hidden = true; $('pauseBtn').disabled = false; $('pauseBtn').textContent = 'Pause';
  setStatus('Detecting');
  requestAnimationFrame(renderLoop);
  detectLoop();
}
async function runStill() {
  state.source = still;
  view.width = still.naturalWidth; view.height = still.naturalHeight;
  $('splash').hidden = true; $('pauseBtn').disabled = true; $('flipBtn').disabled = true;
  if (!state.detector) return setStatus('Model not ready');
  setStatus('Analysing photo');
  const dets = await detectFrame(still);
  // A still image is one frame, so feed it enough times to confirm the tracks
  for (let i = 0; i < tracker.confirmHits; i++) state.lastTracks = tracker.update(dets);
  state.target = tracker.target();
  draw(still);
  publish(still);
  setStatus(`${state.lastTracks.length} objects`);
}

// ---------- detection ----------
async function detectFrame(source) {
  const min = settings.threshold / 100;
  const raw = await state.detector.detect(source);
  return raw
    .filter((d) => d.score >= min)
    .map((d) => ({ ...d, category: categoryOf(d.label) }))
    .filter((d) => settings.showAll || d.category !== 'ignore');
}
async function detectLoop() {
  const src = state.source;
  while (state.source === src && src === cam) {
    if (!state.paused && state.detector && cam.readyState >= 2) {
      const dets = await detectFrame(cam);
      if (state.source !== src) break;
      state.lastTracks = tracker.update(dets);
      state.target = tracker.target();
      publish(cam);
      tickFps();
    }
    await new Promise((r) => setTimeout(r, state.paused ? 200 : 0));
  }
}

// ---------- rendering ----------
function renderLoop() {
  if (state.source !== cam) return;
  if (!state.paused) draw(cam);
  requestAnimationFrame(renderLoop);
}
function draw(source) {
  ctx.drawImage(source, 0, 0, view.width, view.height);
  // Keep labels readable whatever the frame size vs. screen size
  const scale = Math.max(0.5, view.width / Math.max(1, view.clientWidth), view.height / Math.max(1, view.clientHeight));
  ctx.lineWidth = 3 * scale;
  ctx.font = `600 ${14 * scale}px system-ui, sans-serif`;
  for (const t of state.lastTracks) {
    const [x, y, w, h] = t.bbox, col = COLOURS[t.category];
    const isTarget = state.target && t.id === state.target.id;
    ctx.strokeStyle = col;
    ctx.lineWidth = (isTarget ? 6 : 3) * scale;
    ctx.strokeRect(x, y, w, h);
    const text = `${t.label} ${Math.round(t.score * 100)}%  #${t.id}`;
    const tw = ctx.measureText(text).width + 10 * scale, th = 20 * scale;
    const ty = y > th ? y - th : y;
    ctx.fillStyle = col; ctx.fillRect(x, ty, tw, th);
    ctx.fillStyle = '#04140d'; ctx.fillText(text, x + 5 * scale, ty + 15 * scale);
    if (isTarget) drawCrosshair(x + w / 2, y + h / 2, scale);
  }
  updateHud();
}
function drawCrosshair(cx, cy, s) {
  ctx.strokeStyle = '#fff'; ctx.lineWidth = 2 * s;
  ctx.beginPath(); ctx.arc(cx, cy, 14 * s, 0, Math.PI * 2);
  ctx.moveTo(cx - 22 * s, cy); ctx.lineTo(cx + 22 * s, cy);
  ctx.moveTo(cx, cy - 22 * s); ctx.lineTo(cx, cy + 22 * s); ctx.stroke();
}
function updateHud() {
  const c = tracker.confirmedTotal;
  $('cLitter').textContent = c.litter; $('cFlag').textContent = c.flag; $('cHazard').textContent = c.hazard;
  const tb = $('targetBox');
  const hazardNow = state.lastTracks.some((t) => t.category === 'hazard');
  if (hazardNow) { tb.hidden = false; tb.textContent = 'Hazard in view: robot would pause'; tb.style.background = 'rgba(255,90,110,.95)'; }
  else if (state.target) { tb.hidden = false; tb.textContent = `Target: ${state.target.label} #${state.target.id}`; tb.style.background = ''; }
  else tb.hidden = true;
}
function tickFps() {
  state.fpsFrames++;
  const dt = performance.now() - state.fpsStart;
  if (dt > 1000) {
    $('fps').textContent = (state.fpsFrames * 1000 / dt).toFixed(1) + ' fps';
    state.fpsFrames = 0; state.fpsStart = performance.now();
  }
}
const setStatus = (t) => { $('status').textContent = t; };

// ---------- robot event ----------
// This is the contract the robot's navigation/arm code will consume.
// Coordinates are normalised 0–1 so they don't depend on camera resolution.
function buildEvent(source) {
  const W = view.width, H = view.height;
  const norm = (b) => [b[0] / W, b[1] / H, b[2] / W, b[3] / H].map((v) => +v.toFixed(4));
  const obj = (t) => ({
    id: t.id, label: t.label, category: t.category, score: +t.score.toFixed(3),
    bbox: norm(t.bbox),
    centre: [+((t.bbox[0] + t.bbox[2] / 2) / W).toFixed(4), +((t.bbox[1] + t.bbox[3] / 2) / H).toFixed(4)],
  });
  const hazard = state.lastTracks.some((t) => t.category === 'hazard');
  return {
    type: 'detections', version: 1, t: Date.now(),
    source: source === cam ? (state.stream ? 'camera' : 'video-file') : 'image',
    model: state.detector?.name, frame: { w: W, h: H },
    action: hazard ? 'pause' : state.target ? 'approach' : 'search',
    target: state.target ? obj(state.target) : null,
    objects: state.lastTracks.map(obj),
  };
}
function publish(source) {
  const ev = buildEvent(source);
  window.dispatchEvent(new CustomEvent('rubbish:detections', { detail: ev }));
  if (settings.showEvents) $('eventJson').textContent = JSON.stringify(ev, null, 2);
}

// ---------- wiring ----------
$('startBtn').onclick = startCamera;
$('fileIn').onchange = (e) => useFile(e.target.files[0]);
$('fileIn2').onchange = (e) => useFile(e.target.files[0]);
$('pauseBtn').onclick = () => {
  state.paused = !state.paused;
  if (state.source === cam) state.paused ? cam.pause() : cam.play();
  $('pauseBtn').textContent = state.paused ? 'Resume' : 'Pause';
  setStatus(state.paused ? 'Paused' : 'Detecting');
};
$('flipBtn').onclick = () => {
  state.facing = state.facing === 'environment' ? 'user' : 'environment';
  startCamera();
};
$('settingsBtn').onclick = () => { fillSettingsForm(); $('settings').showModal(); };
$('thr').oninput = (e) => { $('thrOut').textContent = e.target.value + '%'; };
$('resetBtn').onclick = () => { tracker.reset(); state.lastTracks = []; state.target = null; updateHud(); };
$('copyBtn').onclick = async () => {
  try { await navigator.clipboard.writeText($('eventJson').textContent); $('copyBtn').textContent = 'Copied'; }
  catch { $('copyBtn').textContent = 'Copy failed'; }
  setTimeout(() => { $('copyBtn').textContent = 'Copy'; }, 1500);
};
$('settings').addEventListener('close', () => {
  if ($('settings').returnValue !== 'apply') return;
  const prevModel = settings.model + settings.yoloUrl + settings.yoloLabels;
  Object.assign(settings, {
    threshold: +$('thr').value, showAll: $('showAll').checked, showEvents: $('showEvents').checked,
    model: document.querySelector('input[name=model]:checked').value,
    yoloUrl: $('yoloUrl').value.trim(), yoloLabels: $('yoloLabels').value,
  });
  saveSettings();
  $('events').hidden = !settings.showEvents;
  if (prevModel !== settings.model + settings.yoloUrl + settings.yoloLabels) loadDetector();
  if (state.source === still) runStill();
});

$('events').hidden = !settings.showEvents;
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
loadDetector();
