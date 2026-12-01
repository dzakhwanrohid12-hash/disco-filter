/**
 * main.js — Kamera → deteksi tangan & segmentasi → efek berlapis → layar.
 *
 * Urutan lapisan setiap frame:
 *   1. background kamera (diblur & digelapkan sesuai efek)
 *   2. efek bagian belakang (laser, petir, hati, dll.)
 *   3. ORANG (dipotong dengan mask segmentasi)  ← selalu di depan efek
 *   4. efek bagian depan (tetes hujan di lensa, kabut tipis, kilat)
 */
import { classify, GestureStabilizer, GESTURE } from './gestures.js';
import { PersonMask } from './segmentation.js';
import { loadVision } from './vision.js';
import { RainEffect } from './effects/rain.js';
import { HeartsEffect } from './effects/hearts.js';
import { DiscoEffect } from './effects/disco.js';
import { makeCanvas, vignette, clamp, lerp } from './effects/common.js';

const $ = (s) => document.querySelector(s);
const video = $('#video');
const canvas = $('#stage');
const ctx = canvas.getContext('2d', { alpha: false, desynchronized: true });

// ---------- pengaturan ----------
const QUALITY_SIZE = { low: 640, medium: 960, high: 1280 };
const QUALITY_ORDER = ['high', 'medium', 'low'];
const LINGER_MS = { [GESTURE.THUMBS_DOWN]: 1800, [GESTURE.HEART]: 1500, [GESTURE.METAL]: 2200 };
const LABELS = {
  [GESTURE.THUMBS_DOWN]: { title: 'THUNDERSTORM', icon: '⛈️', cls: 'storm' },
  [GESTURE.HEART]: { title: 'LOVE MODE', icon: '💗', cls: 'love' },
  [GESTURE.METAL]: { title: 'DISCO MODE', icon: '🪩', cls: 'disco' },
};

const isMobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
const state = {
  quality: safeGet('gfx.quality') || (isMobile || (navigator.hardwareConcurrency || 8) <= 4 ? 'medium' : 'high'),
  showHands: safeGet('gfx.hands') === '1',
  showMask: false,
  debug: false,
  mode: null,
  modeUntil: 0,
  anchor: null,
};

function safeGet(k) {
  try { return localStorage.getItem(k); } catch { return null; }
}
function safeSet(k, v) {
  try { localStorage.setItem(k, v); } catch { /* storage tidak tersedia */ }
}

// ---------- modul ----------
const stabilizer = new GestureStabilizer({ holdMs: 220, graceMs: 160 });
const mask = new PersonMask();
const effects = {
  [GESTURE.THUMBS_DOWN]: new RainEffect(),
  [GESTURE.HEART]: new HeartsEffect(),
  [GESTURE.METAL]: new DiscoEffect(),
};
const weights = { [GESTURE.THUMBS_DOWN]: 0, [GESTURE.HEART]: 0, [GESTURE.METAL]: 0 };
let vision = null;

// buffer kerja
let W = 0;
let H = 0;
let person = null;
let pctx = null;
let blurA = null;
let blurB = null;
let segInput = null;
let lastVideoTime = -1;
let lastTs = 0;
let frameNo = 0;
let lastHands = [];
let lastFrameTime = performance.now();
let fps = 0;

// ---------- kamera ----------
async function startCamera() {
  const stream = await navigator.mediaDevices.getUserMedia({
    video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 } },
    audio: false,
  });
  video.srcObject = stream;
  await video.play();
  await new Promise((r) => (video.videoWidth ? r() : video.addEventListener('loadedmetadata', r, { once: true })));
}

function setupBuffers() {
  const vw = video.videoWidth;
  const vh = video.videoHeight;
  const long = QUALITY_SIZE[state.quality];
  const s = Math.min(1, long / Math.max(vw, vh));
  W = Math.round(vw * s);
  H = Math.round(vh * s);
  canvas.width = W;
  canvas.height = H;
  person = makeCanvas(W, H);
  pctx = person.getContext('2d');
  blurA = makeCanvas(W / 4, H / 4);
  blurB = makeCanvas(W / 12, H / 12);
  const segLong = 256;
  const ss = segLong / Math.max(W, H);
  segInput = makeCanvas(W * ss, H * ss);
  for (const e of Object.values(effects)) e.resize(W, H, state.quality);
  document.documentElement.style.setProperty('--stage-ar', `${W} / ${H}`);
}

// ---------- mode efek ----------
function setMode(g, until, anchor) {
  const changed = state.mode !== g;
  state.mode = g;
  state.modeUntil = until;
  if (changed && g) {
    effects[g].trigger(anchor || state.anchor);
    showToast(g);
  }
  if (changed) updateHud();
}

function forceMode(g, ms = 4500) {
  if (!g) {
    state.mode = null;
    state.modeUntil = 0;
    updateHud();
    return;
  }
  if (state.mode === g) effects[g].trigger(state.anchor);
  setMode(g, performance.now() + ms, { x: 0.5, y: 0.6 });
}

// ---------- AI per frame ----------
function nextTs() {
  let ts = performance.now();
  if (ts <= lastTs) ts = lastTs + 1;
  lastTs = ts;
  return ts;
}

function runVision(anyEffect, charging) {
  if (!vision) return;
  const newFrame = video.currentTime !== lastVideoTime;
  if (!newFrame) return;
  lastVideoTime = video.currentTime;
  frameNo++;

  const ts = nextTs();
  const handEvery = state.quality === 'low' ? 2 : 1;
  if (frameNo % handEvery === 0) {
    try {
      const res = vision.hands.detectForVideo(video, ts);
      lastHands = res.landmarks || [];
    } catch (e) {
      console.warn(e);
    }
  }

  // Segmentasi hanya saat dibutuhkan (hemat baterai). Sesekali tetap jalan agar siap.
  const needSeg = vision.segmenter && (anyEffect || charging || frameNo % 8 === 0);
  if (needSeg) {
    const sctx = segInput.getContext('2d');
    sctx.drawImage(video, 0, 0, segInput.width, segInput.height);
    try {
      vision.segmenter.segmentForVideo(segInput, ts, (result) => {
        const m = result.confidenceMasks && result.confidenceMasks[0];
        if (m) mask.update(m.getAsFloat32Array(), m.width, m.height);
      });
      if (lastHands.length) mask.calibrate(lastHands.map((lm) => lm[9]));
    } catch (e) {
      console.warn(e);
    }
  }
}

// ---------- render ----------
const order = [GESTURE.THUMBS_DOWN, GESTURE.HEART, GESTURE.METAL];

function render(now) {
  const maxW = Math.max(...order.map((g) => weights[g]));

  if (maxW < 0.995) ctx.drawImage(video, 0, 0, W, H);
  if (maxW > 0.003) {
    // background lembut (blur murah: perkecil lalu perbesar)
    blurA.getContext('2d').drawImage(video, 0, 0, blurA.width, blurA.height);
    blurB.getContext('2d').drawImage(blurA, 0, 0, blurB.width, blurB.height);
    ctx.imageSmoothingEnabled = true;
    ctx.globalAlpha = maxW;
    ctx.drawImage(blurB, 0, 0, W, H);
    ctx.globalAlpha = 1;

    for (const g of order) if (weights[g] > 0.003) effects[g].gradeBackground(ctx, W, H, weights[g]);
    for (const g of order) if (weights[g] > 0.003) effects[g].drawBack(ctx, W, H, weights[g]);

    if (mask.ready) {
      pctx.globalCompositeOperation = 'source-over';
      pctx.globalAlpha = 1;
      pctx.drawImage(video, 0, 0, W, H);
      for (const g of order) if (weights[g] > 0.003) effects[g].gradePerson(pctx, W, H, weights[g]);
      pctx.globalCompositeOperation = 'destination-in';
      pctx.imageSmoothingEnabled = true;
      pctx.imageSmoothingQuality = 'high';
      pctx.drawImage(mask.canvas, 0, 0, W, H);
      pctx.globalCompositeOperation = 'source-over';
      ctx.drawImage(person, 0, 0);
    }

    for (const g of order) if (weights[g] > 0.003) effects[g].drawFront(ctx, W, H, weights[g]);

    const vs = clamp(order.reduce((a, g) => a + weights[g] * effects[g].vignetteStrength, 0));
    ctx.globalAlpha = vs;
    ctx.drawImage(vignette(W, H), 0, 0);
    ctx.globalAlpha = 1;
  }

  if (state.showHands) drawHands();
  if (state.showMask && mask.ready) {
    const mw = W * 0.25;
    const mh = (mw * mask.h) / mask.w;
    ctx.fillStyle = '#000';
    ctx.fillRect(W - mw - 12, 12, mw, mh);
    ctx.drawImage(mask.canvas, W - mw - 12, 12, mw, mh);
  }
}

const HAND_LINKS = [
  [0, 1], [1, 2], [2, 3], [3, 4], [0, 5], [5, 6], [6, 7], [7, 8], [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16], [13, 17], [17, 18], [18, 19], [19, 20], [0, 17],
];
function drawHands() {
  const u = Math.min(W, H) / 720;
  ctx.lineCap = 'round';
  for (const lm of lastHands) {
    ctx.beginPath();
    for (const [a, b] of HAND_LINKS) {
      ctx.moveTo(lm[a].x * W, lm[a].y * H);
      ctx.lineTo(lm[b].x * W, lm[b].y * H);
    }
    ctx.strokeStyle = 'rgba(0,229,255,0.25)';
    ctx.lineWidth = 7 * u;
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.9)';
    ctx.lineWidth = 2 * u;
    ctx.stroke();
    ctx.fillStyle = '#00e5ff';
    for (const p of lm) {
      ctx.beginPath();
      ctx.arc(p.x * W, p.y * H, 3.2 * u, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

// ---------- loop ----------
function loop(now) {
  requestAnimationFrame(loop);
  if (video.readyState < 2 || !W) return;

  const dt = Math.min(0.05, (now - lastFrameTime) / 1000);
  lastFrameTime = now;
  fps = lerp(fps, 1 / Math.max(dt, 1e-3), 0.05);

  const anyEffect = order.some((g) => weights[g] > 0.003) || !!state.mode;
  runVision(anyEffect, stabilizer.candidate != null);

  // klasifikasi gestur
  const { gesture, anchor } = classify(lastHands, W / H);
  if (anchor) {
    state.anchor = state.anchor
      ? { x: lerp(state.anchor.x, anchor.x, 0.35), y: lerp(state.anchor.y, anchor.y, 0.35) }
      : anchor;
  }
  const st = stabilizer.update(gesture, now);
  if (st.active) setMode(st.active, now + LINGER_MS[st.active], anchor);
  if (state.mode && now > state.modeUntil) {
    state.mode = null;
    updateHud();
  }
  effects[GESTURE.HEART].setAnchor(state.anchor, st.active === GESTURE.HEART);

  // transisi halus antar efek
  for (const g of order) {
    const target = state.mode === g ? 1 : 0;
    const rate = target > weights[g] ? 4 : 1.6;
    weights[g] = clamp(weights[g] + Math.sign(target - weights[g]) * Math.min(Math.abs(target - weights[g]), rate * dt));
    effects[g].update(dt, now, weights[g]);
  }

  render(now);
  updateCharge(st);
  if (state.debug) $('#debug').textContent = `${fps.toFixed(0)} fps · ${W}×${H} · tangan: ${lastHands.length} · gestur: ${gesture || '-'} · mask: ${mask.ready ? (mask.invert ? 'inv' : 'ok') : '-'}`;
}

// ---------- HUD ----------
const chips = [...document.querySelectorAll('.chip')];
let lastCharge = '';
function updateHud() {
  for (const c of chips) c.classList.toggle('active', c.dataset.g === state.mode);
  document.body.dataset.mode = state.mode || '';
}
function updateCharge(st) {
  const key = st.candidate && st.candidate !== state.mode ? `${st.candidate}:${st.progress.toFixed(2)}` : '';
  if (key === lastCharge) return;
  lastCharge = key;
  for (const c of chips) {
    const on = st.candidate === c.dataset.g && st.candidate !== state.mode;
    c.style.setProperty('--p', on ? st.progress : 0);
  }
}
let toastTimer = 0;
function showToast(g) {
  const t = $('#toast');
  const l = LABELS[g];
  t.className = 'toast';
  t.innerHTML = `<span class="ti">${l.icon}</span><span class="tt">${l.title}</span>`;
  void t.offsetWidth; // restart animasi
  t.classList.add('show', l.cls);
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 1600);
}
function setStatus(text, kind = '') {
  const s = $('#status');
  s.textContent = text;
  s.dataset.kind = kind;
}
function refreshToolbar() {
  $('#btn-hands').classList.toggle('on', state.showHands);
  $('#btn-quality').textContent = { high: 'HD', medium: 'SD', low: 'LITE' }[state.quality];
}

// ---------- kontrol ----------
chips.forEach((c) => c.addEventListener('click', () => forceMode(state.mode === c.dataset.g ? null : c.dataset.g)));
$('#btn-hands').addEventListener('click', () => {
  state.showHands = !state.showHands;
  safeSet('gfx.hands', state.showHands ? '1' : '0');
  refreshToolbar();
});
$('#btn-quality').addEventListener('click', cycleQuality);
$('#btn-full').addEventListener('click', toggleFullscreen);

function cycleQuality() {
  const i = QUALITY_ORDER.indexOf(state.quality);
  state.quality = QUALITY_ORDER[(i + 1) % QUALITY_ORDER.length];
  safeSet('gfx.quality', state.quality);
  if (W) setupBuffers();
  refreshToolbar();
}
function toggleFullscreen() {
  if (document.fullscreenElement) document.exitFullscreen?.();
  else document.documentElement.requestFullscreen?.().catch(() => {});
}

window.addEventListener('keydown', (e) => {
  const k = e.key.toLowerCase();
  if (k === '1') forceMode(GESTURE.THUMBS_DOWN);
  else if (k === '2') forceMode(GESTURE.HEART);
  else if (k === '3') forceMode(GESTURE.METAL);
  else if (k === '0' || k === 'escape') forceMode(null);
  else if (k === 'h') $('#btn-hands').click();
  else if (k === 'q') cycleQuality();
  else if (k === 'f') toggleFullscreen();
  else if (k === 'm') state.showMask = !state.showMask;
  else if (k === 'd') {
    state.debug = !state.debug;
    $('#debug').hidden = !state.debug;
  }
});

// ---------- start ----------
async function start() {
  const btn = $('#start');
  btn.disabled = true;
  btn.textContent = 'Menyalakan kamera…';
  try {
    await startCamera();
  } catch (e) {
    console.error(e);
    btn.disabled = false;
    btn.textContent = 'Coba lagi';
    $('#intro-error').textContent =
      e.name === 'NotAllowedError'
        ? 'Izin kamera ditolak. Izinkan akses kamera di browser lalu coba lagi.'
        : 'Kamera tidak bisa dibuka. Pastikan halaman dibuka lewat https:// atau localhost dan kamera tidak dipakai aplikasi lain.';
    return;
  }
  setupBuffers();
  refreshToolbar();
  document.body.classList.add('running');
  requestAnimationFrame(loop);

  setStatus('Memuat AI…', 'loading');
  try {
    vision = await loadVision((s) => setStatus(s, 'loading'));
    setStatus(vision.segmenter ? 'LIVE' : 'LIVE · tanpa segmentasi', 'live');
  } catch (e) {
    console.error(e);
    setStatus('AI gagal dimuat', 'error');
  }
}
$('#start').addEventListener('click', start);

// API kecil untuk eksperimen lewat console: gfx.forceMode('metal')
window.gfx = { forceMode, state, mask, effects, GESTURE };
