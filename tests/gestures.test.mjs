// Jalankan: node tests/gestures.test.mjs
import { classify, GESTURE, GestureStabilizer, fingerRatio } from '../src/gestures.js';

const deg = (d) => (d * Math.PI) / 180;

/**
 * Bangun 21 landmark tangan sintetis (proyeksi 2D tampak depan).
 * bends: {thumb,index,middle,ring,pinky} → sudut tekuk per sendi (derajat), 0 = lurus.
 */
function makeHand({ wrist = [0.5, 0.75], rot = 0, scale = 1, bends = {}, thumbDir = 40, mirror = false }) {
  const S = 1.0 * scale;
  const mcps = {
    index: [-0.034, 0.088],
    middle: [-0.01, 0.094],
    ring: [0.014, 0.089],
    pinky: [0.035, 0.078],
  };
  const lens = {
    index: [0.042, 0.026, 0.021],
    middle: [0.046, 0.029, 0.022],
    ring: [0.043, 0.027, 0.021],
    pinky: [0.033, 0.021, 0.019],
  };
  const local = new Array(21);
  local[0] = [0, 0];
  // Jempol
  const tb = bends.thumb ?? [0, 0];
  const tdir = deg(thumbDir); // 0 = ke atas, + = ke kiri (sisi telunjuk)
  local[1] = [-0.02, 0.025];
  let p = local[1];
  const tl = [0.035, 0.035, 0.03];
  let a = tdir;
  for (let i = 0; i < 3; i++) {
    if (i > 0) a += deg(tb[i - 1] ?? 0);
    const np = [p[0] - Math.sin(a) * tl[i], p[1] + Math.cos(a) * tl[i]];
    local[2 + i] = np;
    p = np;
  }
  const order = ['index', 'middle', 'ring', 'pinky'];
  order.forEach((f, k) => {
    const base = 5 + k * 4;
    local[base] = mcps[f];
    const b = bends[f] ?? [0, 0, 0];
    let cum = 0;
    let q = mcps[f];
    for (let j = 0; j < 3; j++) {
      cum += deg(b[j]);
      // Tekuk ke arah kamera → proyeksi vertikal = cos(cum)
      const nq = [q[0], q[1] + Math.cos(cum) * lens[f][j]];
      local[base + 1 + j] = nq;
      q = nq;
    }
  });
  const c = Math.cos(deg(rot));
  const s = Math.sin(deg(rot));
  return local.map(([x, y]) => {
    if (mirror) x = -x;
    const rx = (x * c - y * s) * S;
    const ry = (x * s + y * c) * S;
    // koordinat layar: y ke bawah
    return { x: wrist[0] + rx, y: wrist[1] - ry, z: 0 };
  });
}

const CURL = [85, 95, 60];
const OPEN = [5, 5, 5];

const poses = {
  open: { bends: { index: OPEN, middle: OPEN, ring: OPEN, pinky: OPEN } },
  fist: { bends: { index: CURL, middle: CURL, ring: CURL, pinky: CURL }, thumbDir: 70, },
  metal: { bends: { index: OPEN, middle: CURL, ring: CURL, pinky: OPEN }, thumbDir: 80, },
  rockLoose: { bends: { index: [15, 20, 10], middle: [70, 90, 50], ring: [70, 90, 50], pinky: [10, 15, 10] } },
  loveYou: { bends: { index: OPEN, middle: CURL, ring: CURL, pinky: OPEN }, thumbDir: 70 },
  peace: { bends: { index: OPEN, middle: OPEN, ring: CURL, pinky: CURL } },
  point: { bends: { index: OPEN, middle: CURL, ring: CURL, pinky: CURL } },
  thumbsUpLocal: { bends: { index: CURL, middle: CURL, ring: CURL, pinky: CURL }, thumbDir: 5 },
};

let fail = 0;
function expect(name, got, want) {
  const ok = got === want;
  if (!ok) fail++;
  console.log(`${ok ? '✓' : '✗'} ${name.padEnd(42)} → ${String(got).padEnd(12)} ${ok ? '' : '(harusnya ' + want + ')'}`);
}

// Satu tangan, berbagai rotasi & ukuran & mirror
for (const rot of [-30, 0, 25]) {
  for (const mirror of [false, true]) {
    for (const scale of [0.7, 1.3]) {
      const tag = `rot${rot} ${mirror ? 'L' : 'R'} s${scale}`;
      expect(`metal ${tag}`, classify([makeHand({ ...poses.metal, rot, mirror, scale })]).gesture, GESTURE.METAL);
      expect(`metal longgar ${tag}`, classify([makeHand({ ...poses.rockLoose, rot, mirror, scale })]).gesture, GESTURE.METAL);
      expect(`open ${tag}`, classify([makeHand({ ...poses.open, rot, mirror, scale })]).gesture, null);
      expect(`peace ${tag}`, classify([makeHand({ ...poses.peace, rot, mirror, scale })]).gesture, null);
      expect(`point ${tag}`, classify([makeHand({ ...poses.point, rot, mirror, scale })]).gesture, null);
      expect(`fist ${tag}`, classify([makeHand({ ...poses.fist, rot, mirror, scale })]).gesture, null);
    }
  }
}
expect('🤟 love-you dihitung metal', classify([makeHand(poses.loveYou)]).gesture, GESTURE.METAL);

// Jempol: tangan diputar ~180° → jempol ke bawah; diputar 0 → jempol ke atas
for (const rot of [150, 180, 205]) {
  for (const mirror of [false, true]) {
    expect(`👎 rot${rot} ${mirror ? 'L' : 'R'}`,
      classify([makeHand({ ...poses.thumbsUpLocal, rot, mirror, wrist: [0.5, 0.4] })]).gesture, GESTURE.THUMBS_DOWN);
  }
}
for (const rot of [-20, 0, 20]) {
  expect(`👍 rot${rot} bukan 👎`, classify([makeHand({ ...poses.thumbsUpLocal, rot })]).gesture, null);
}
// Jempol menyamping (90°) tidak dihitung
expect('jempol menyamping bukan 👎', classify([makeHand({ ...poses.thumbsUpLocal, rot: 90 })]).gesture, null);

// Hati dua tangan (koordinat manual, bentuk hati besar di depan dada)
function heartHands(cx = 0.5, cy = 0.55, s = 1, gapTop = 0.004, gapBot = 0.004) {
  const side = (sgn) => {
    const P = (x, y) => ({ x: cx + sgn * x * s, y: cy + y * s, z: 0 });
    const lm = new Array(21);
    lm[0] = P(0.16, 0.12);
    lm[1] = P(0.13, 0.10); lm[2] = P(0.09, 0.10); lm[3] = P(0.05, 0.105); lm[4] = P(gapBot, 0.11);
    // jari melengkung membentuk lengkung atas hati
    const fingers = [[5, 0.13, 0.0, gapTop], [9, 0.15, -0.01, 0.01], [13, 0.165, 0.0, 0.03], [17, 0.17, 0.02, 0.05]];
    for (const [b, mx, my, tipX] of fingers) {
      lm[b] = P(mx, my);
      lm[b + 1] = P(mx - 0.02, my - 0.07);
      lm[b + 2] = P(mx - 0.06, my - 0.10);
      lm[b + 3] = P(tipX, my - 0.08);
    }
    return lm;
  };
  return [side(-1), side(1)];
}
expect('🫶 hati', classify(heartHands()).gesture, GESTURE.HEART);
expect('🫶 hati kecil', classify(heartHands(0.4, 0.6, 0.6)).gesture, GESTURE.HEART);
expect('🫶 hati renggang sedikit', classify(heartHands(0.5, 0.55, 1, 0.02, 0.02)).gesture, GESTURE.HEART);
expect('dua tangan jauh bukan hati', classify(heartHands(0.5, 0.55, 1, 0.2, 0.2)).gesture, null);
expect('dua tangan terbuka bukan hati', classify([
  makeHand({ ...poses.open, wrist: [0.3, 0.7] }), makeHand({ ...poses.open, wrist: [0.7, 0.7], mirror: true }),
]).gesture, null);
expect('dua tangan metal → metal', classify([
  makeHand({ ...poses.metal, wrist: [0.3, 0.7] }), makeHand({ ...poses.metal, wrist: [0.7, 0.7], mirror: true }),
]).gesture, GESTURE.METAL);

// Stabilizer
const st = new GestureStabilizer({ holdMs: 200, graceMs: 150 });
let r;
r = st.update('metal', 0); expect('stab: belum aktif di t=0', r.active, null);
r = st.update('metal', 100); expect('stab: belum aktif di t=100', r.active, null);
r = st.update(null, 130); expect('stab: kedipan diabaikan', r.candidate, 'metal');
r = st.update('metal', 210); expect('stab: aktif di t=210', r.triggered, 'metal');
r = st.update('metal', 260); expect('stab: tidak trigger ulang', r.triggered, null);
r = st.update(null, 500); expect('stab: lepas → null', r.active, null);

console.log('\nrasio contoh metal:', ['index', 'middle', 'ring', 'pinky'].map((f) => fingerRatio(makeHand(poses.metal), f).toFixed(2)).join(' '));
console.log(fail ? `\n${fail} GAGAL` : '\nSEMUA LULUS');
process.exit(fail ? 1 : 0);
