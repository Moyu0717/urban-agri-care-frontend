/**
 * The live leaf detector runs inside a WebView (Expo Go has no native frame processors).
 * The page opens the back camera, runs a small YOLO leaf model with ONNX Runtime Web on the phone
 * and draws a box on every leaf it finds, then a second small model says whether that leaf looks healthy or diseased.
 *
 * Leaf model: YOLO11n, one class "leaf", 416 px input (PlantDoc + Kaggle Leaf Detection, see assets/models/README.md).
 * Health model: YOLO11n-cls, 128 px crops, classes [diseased, healthy] (PlantDoc crops + PlantVillage).
 * Messages to the app (JSON): ready, error, stats { healthy, diseased, fps }, crop { data, diseased }.
 */

/** Pinned to the commit that added the model, so the cached file never changes under the app. */
export const LEAF_MODEL_URL = 'https://cdn.jsdelivr.net/gh/Moyu0717/urban-agri-care-frontend@900eb6dc0952dc856efe7f91090dd7812cbc972e/frontend/assets/models/leaf-detector.onnx';
export const HEALTH_MODEL_URL = LEAF_MODEL_URL.replace('leaf-detector.onnx', 'leaf-health.onnx');
export const ORT_URL = 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.31.1/dist/ort.webgpu.min.js';

export type DetectorMessage =
  | { type: 'ready'; backend: string }
  | { type: 'error'; reason: 'camera' | 'model'; message: string }
  | { type: 'stats'; healthy: number; diseased: number; fps: number }
  | { type: 'crop'; data: string; diseased: boolean };

export function parseDetectorMessage(raw: string): DetectorMessage | null {
  try {
    const message = JSON.parse(raw) as DetectorMessage;
    return message && typeof message === 'object' && typeof message.type === 'string' ? message : null;
  } catch { return null; }
}

export type DetectorConfig = {
  healthy: string;
  diseased: string;
  /** Colour for a leaf the health model is unsure about. */
  unsure: string;
  font: string;
  modelUrl?: string;
  healthUrl?: string;
  ortUrl?: string;
  /** Minimum box score shown. */
  threshold?: number;
};

export function detectorHtml(config: DetectorConfig): string {
  const cfg = JSON.stringify({ modelUrl: LEAF_MODEL_URL, healthUrl: HEALTH_MODEL_URL, ortUrl: ORT_URL, threshold: 0.4, ...config });
  return `<!DOCTYPE html>
<html><head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no">
<style>
html,body{margin:0;height:100%;background:#000;overflow:hidden;-webkit-tap-highlight-color:transparent}
video,canvas{position:absolute;inset:0;width:100%;height:100%}
video{object-fit:cover}
</style>
</head><body>
<video id="v" playsinline muted autoplay></video>
<canvas id="c"></canvas>
<script>
var CFG = ${cfg};
var SIZE = 416, CLS = 128, MAX_CHECK = 8;
var video = document.getElementById('v'), canvas = document.getElementById('c'), ctx = canvas.getContext('2d');
var input = document.createElement('canvas'); input.width = SIZE; input.height = SIZE;
var ictx = input.getContext('2d', { willReadFrequently: true });
var crop = document.createElement('canvas'); crop.width = CLS; crop.height = CLS;
var cctx = crop.getContext('2d', { willReadFrequently: true });
var health = null, session = null, boxes = [], tracks = [], busy = false, frames = [], lastStats = 0;

function send(m) {
  var s = JSON.stringify(m);
  if (window.ReactNativeWebView) window.ReactNativeWebView.postMessage(s);
  else if (window.parent !== window) window.parent.postMessage(s, '*');
}

function loadScript(src) {
  return new Promise(function (ok, fail) {
    var el = document.createElement('script'); el.src = src; el.onload = ok;
    el.onerror = function () { fail(new Error('Could not load ' + src)); };
    document.head.appendChild(el);
  });
}

async function startCamera() {
  var stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } } });
  video.srcObject = stream;
  await video.play();
}

async function loadModel() {
  await loadScript(CFG.ortUrl);
  ort.env.wasm.numThreads = 1;
  var tries = [];
  if (navigator.gpu) tries.push('webgpu');
  tries.push('wasm');
  var lastError;
  for (var i = 0; i < tries.length; i++) {
    try {
      session = await ort.InferenceSession.create(CFG.modelUrl, { executionProviders: [tries[i]], graphOptimizationLevel: 'all' });
      // One warm-up run: a GPU that cannot run the model fails here and the next backend is tried.
      var feeds = {}; feeds[session.inputNames[0]] = new ort.Tensor('float32', new Float32Array(3 * SIZE * SIZE), [1, 3, SIZE, SIZE]);
      await session.run(feeds);
      health = await ort.InferenceSession.create(CFG.healthUrl, { executionProviders: [tries[i]], graphOptimizationLevel: 'all' });
      return tries[i];
    } catch (e) { lastError = e; session = null; health = null; }
  }
  throw lastError;
}

/** Letterbox the current frame into a SIZE x SIZE input, like YOLO training. */
function prepare() {
  var vw = video.videoWidth, vh = video.videoHeight;
  var scale = Math.min(SIZE / vw, SIZE / vh), w = Math.round(vw * scale), h = Math.round(vh * scale);
  var dx = (SIZE - w) / 2, dy = (SIZE - h) / 2;
  ictx.fillStyle = 'rgb(114,114,114)'; ictx.fillRect(0, 0, SIZE, SIZE);
  ictx.drawImage(video, dx, dy, w, h);
  var px = ictx.getImageData(0, 0, SIZE, SIZE).data, n = SIZE * SIZE, f = new Float32Array(3 * n);
  for (var i = 0, j = 0; i < n; i++, j += 4) { f[i] = px[j] / 255; f[i + n] = px[j + 1] / 255; f[i + 2 * n] = px[j + 2] / 255; }
  return { tensor: new ort.Tensor('float32', f, [1, 3, SIZE, SIZE]), scale: scale, dx: dx, dy: dy };
}

function iou(a, b) {
  var x1 = Math.max(a.x1, b.x1), y1 = Math.max(a.y1, b.y1), x2 = Math.min(a.x2, b.x2), y2 = Math.min(a.y2, b.y2);
  var inter = Math.max(0, x2 - x1) * Math.max(0, y2 - y1);
  return inter / ((a.x2 - a.x1) * (a.y2 - a.y1) + (b.x2 - b.x1) * (b.y2 - b.y1) - inter + 1e-6);
}

/** Output [1, 4 + classes, anchors]: cx, cy, w, h then one score per class. Boxes in video pixels. */
function decode(out, p) {
  var d = out.data, nc = out.dims[1] - 4, n = out.dims[2], found = [];
  for (var i = 0; i < n; i++) {
    var s = 0;
    for (var c = 0; c < nc; c++) s = Math.max(s, d[(4 + c) * n + i]);
    if (s < CFG.threshold) continue;
    var cx = (d[i] - p.dx) / p.scale, cy = (d[n + i] - p.dy) / p.scale, w = d[2 * n + i] / p.scale, h = d[3 * n + i] / p.scale;
    found.push({ x1: cx - w / 2, y1: cy - h / 2, x2: cx + w / 2, y2: cy + h / 2, score: s });
  }
  found.sort(function (a, b) { return b.score - a.score; });
  var keep = [];
  for (var k = 0; k < found.length && keep.length < 25; k++) {
    var ok = true;
    for (var m = 0; m < keep.length; m++) if (iou(found[k], keep[m]) > 0.45) { ok = false; break; }
    if (ok) keep.push(found[k]);
  }
  return keep;
}

/**
 * Health of each leaf: the leaf with a small margin, cut to a centred square and scaled to CLS px
 * (the classifier's own resize + centre crop). Sets b.p = chance the leaf is diseased; the largest leaves first.
 */
async function classify(found) {
  var order = found.slice().sort(function (a, b) { return (b.x2 - b.x1) * (b.y2 - b.y1) - (a.x2 - a.x1) * (a.y2 - a.y1); });
  for (var k = 0; k < order.length && k < MAX_CHECK; k++) {
    var b = order[k], mw = (b.x2 - b.x1) * 0.08, mh = (b.y2 - b.y1) * 0.08;
    var x1 = b.x1 - mw, y1 = b.y1 - mh, x2 = b.x2 + mw, y2 = b.y2 + mh, side = Math.min(x2 - x1, y2 - y1);
    var sx = Math.max(0, (x1 + x2 - side) / 2), sy = Math.max(0, (y1 + y2 - side) / 2);
    side = Math.min(side, video.videoWidth - sx, video.videoHeight - sy);
    if (side < 8) continue;
    cctx.drawImage(video, sx, sy, side, side, 0, 0, CLS, CLS);
    var px = cctx.getImageData(0, 0, CLS, CLS).data, n = CLS * CLS, f = new Float32Array(3 * n);
    for (var i = 0, j = 0; i < n; i++, j += 4) { f[i] = px[j] / 255; f[i + n] = px[j + 1] / 255; f[i + 2 * n] = px[j + 2] / 255; }
    var feeds = {}; feeds[health.inputNames[0]] = new ort.Tensor('float32', f, [1, 3, CLS, CLS]);
    var out = (await health.run(feeds))[health.outputNames[0]].data;
    b.p = out[0];
  }
}

/** Keeps boxes steady between frames: a new box follows the old one it overlaps, and a box missed once stays a moment. */
function track(found) {
  var next = [];
  found.forEach(function (b) {
    var best = null, bestIou = 0.3;
    tracks.forEach(function (t) { var v = iou(t, b); if (!t.used && v > bestIou) { best = t; bestIou = v; } });
    if (best) {
      best.used = true;
      ['x1', 'y1', 'x2', 'y2'].forEach(function (k) { b[k] = best[k] * 0.5 + b[k] * 0.5; });
      b.sick = b.p === undefined ? best.sick : best.sick * 0.6 + b.p * 0.4;
    } else b.sick = b.p === undefined ? 0.5 : b.p;
    b.miss = 0; next.push(b);
  });
  tracks.forEach(function (t) { if (!t.used && t.miss < 2) { t.miss += 1; next.push(t); } });
  next.forEach(function (t) { delete t.used; });
  tracks = next;
  return tracks.filter(function (t) { return t.miss === 0 || t.miss === 1; });
}

/** object-fit: cover mapping from video pixels to screen pixels. */
function view() {
  var cw = canvas.clientWidth, ch = canvas.clientHeight, vw = video.videoWidth, vh = video.videoHeight;
  var s = Math.max(cw / vw, ch / vh);
  return { s: s, ox: (cw - vw * s) / 2, oy: (ch - vh * s) / 2, cw: cw, ch: ch };
}

function draw() {
  var dpr = window.devicePixelRatio || 1, v = view();
  if (canvas.width !== Math.round(v.cw * dpr)) { canvas.width = Math.round(v.cw * dpr); canvas.height = Math.round(v.ch * dpr); }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, v.cw, v.ch);
  ctx.lineWidth = 3; ctx.font = '600 13px ' + CFG.font + ', sans-serif'; ctx.textBaseline = 'middle';
  boxes.forEach(function (b) {
    var st = state(b), color = st === 'Diseased' ? CFG.diseased : st === 'Healthy' ? CFG.healthy : CFG.unsure;
    // Clamp to the screen so a leaf that fills the view still shows its whole outline and label.
    var x = Math.max(2, b.x1 * v.s + v.ox), y = Math.max(2, b.y1 * v.s + v.oy);
    var w = Math.min(v.cw - 2, b.x2 * v.s + v.ox) - x, h = Math.min(v.ch - 2, b.y2 * v.s + v.oy) - y;
    if (w < 8 || h < 8) return;
    ctx.strokeStyle = color; ctx.globalAlpha = b.miss ? 0.5 : 1;
    roundRect(x, y, w, h, 10); ctx.stroke();
    var label = st === 'Unsure' ? st : st + ' ' + Math.round((st === 'Diseased' ? b.sick : 1 - b.sick) * 100) + '%';
    var tw = ctx.measureText(label).width + 14, ty = y > 26 ? y - 24 : y + 4, tx = Math.min(x, v.cw - tw - 2);
    ctx.fillStyle = color; roundRect(tx, ty, tw, 20, 6); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.fillText(label, tx + 7, ty + 10);
  });
  ctx.globalAlpha = 1;
}

/** Healthy below 0.4, diseased from 0.6, in between the health model is unsure. */
function state(b) { return b.sick >= 0.6 ? 'Diseased' : b.sick <= 0.4 ? 'Healthy' : 'Unsure'; }

function roundRect(x, y, w, h, r) {
  r = Math.min(r, w / 2, h / 2);
  ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}

async function loop() {
  if (!busy && video.readyState >= 2 && video.videoWidth) {
    busy = true;
    try {
      var p = prepare(), feeds = {};
      feeds[session.inputNames[0]] = p.tensor;
      var out = await session.run(feeds);
      var found = decode(out[session.outputNames[0]], p);
      await classify(found);
      boxes = track(found);
      var now = performance.now();
      frames.push(now); while (frames.length && now - frames[0] > 2000) frames.shift();
      if (now - lastStats > 500) {
        lastStats = now;
        var shown = boxes.filter(function (b) { return !b.miss; });
        send({ type: 'stats', healthy: shown.filter(function (b) { return state(b) === 'Healthy'; }).length, diseased: shown.filter(function (b) { return state(b) === 'Diseased'; }).length, fps: Math.round(frames.length / 2 * 10) / 10 });
      }
    } catch (e) { console.log(e); }
    busy = false;
  }
  draw();
  requestAnimationFrame(loop);
}

/** Tap a box: send that leaf (with a margin) as a JPEG so the app can scan it. */
canvas.addEventListener('click', function (e) {
  var v = view(), r = canvas.getBoundingClientRect();
  var x = (e.clientX - r.left - v.ox) / v.s, y = (e.clientY - r.top - v.oy) / v.s;
  var hit = boxes.filter(function (b) { return !b.miss && x >= b.x1 && x <= b.x2 && y >= b.y1 && y <= b.y2; })
    .sort(function (a, b) { return (a.x2 - a.x1) * (a.y2 - a.y1) - (b.x2 - b.x1) * (b.y2 - b.y1); })[0];
  if (!hit) return;
  var mw = (hit.x2 - hit.x1) * 0.12, mh = (hit.y2 - hit.y1) * 0.12;
  var x1 = Math.max(0, hit.x1 - mw), y1 = Math.max(0, hit.y1 - mh);
  var x2 = Math.min(video.videoWidth, hit.x2 + mw), y2 = Math.min(video.videoHeight, hit.y2 + mh);
  var out = document.createElement('canvas'); out.width = Math.round(x2 - x1); out.height = Math.round(y2 - y1);
  out.getContext('2d').drawImage(video, x1, y1, x2 - x1, y2 - y1, 0, 0, out.width, out.height);
  send({ type: 'crop', data: out.toDataURL('image/jpeg', 0.92), diseased: state(hit) === 'Diseased' });
});

(async function () {
  try { await startCamera(); }
  catch (e) { send({ type: 'error', reason: 'camera', message: String(e && e.message || e) }); return; }
  try { var backend = await loadModel(); send({ type: 'ready', backend: backend }); }
  catch (e) { send({ type: 'error', reason: 'model', message: String(e && e.message || e) }); return; }
  requestAnimationFrame(loop);
})();
</script>
</body></html>`;
}
