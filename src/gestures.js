/**
 * gestures.js — Deteksi gestur dari 21 titik tangan MediaPipe.
 *
 * Index landmark MediaPipe:
 *   0 wrist | thumb 1-4 | index 5-8 | middle 9-12 | ring 13-16 | pinky 17-20
 *
 * Semua fungsi di sini murni (tanpa DOM) sehingga bisa diuji di Node.
 */

export const GESTURE = Object.freeze({
  NONE: null,
  THUMBS_DOWN: "thumbs_down", // 👎 → hujan & petir
  HEART: "heart", // 🫶 → hati
  METAL: "metal", // 🤘 → disko
});

const FINGERS = {
  index: { mcp: 5, pip: 6, tip: 8 },
  middle: { mcp: 9, pip: 10, tip: 12 },
  ring: { mcp: 13, pip: 14, tip: 16 },
  pinky: { mcp: 17, pip: 18, tip: 20 },
};

/** Jarak 2D dengan koreksi aspek (x dinormalisasi terhadap lebar, y terhadap tinggi). */
function dist(a, b, aspect) {
  const dx = (a.x - b.x) * aspect;
  const dy = a.y - b.y;
  return Math.hypot(dx, dy);
}

/** Ukuran tangan: pergelangan → pangkal jari tengah. Dipakai sebagai skala. */
export function handSize(lm, aspect = 1) {
  return dist(lm[0], lm[9], aspect) || 1e-6;
}

/**
 * Rasio "kelurusan" jari: jarak wrist→tip dibanding wrist→pip.
 * Jari lurus ≈ 1.3–1.6, jari menekuk < 1.0. Tidak tergantung rotasi tangan.
 */
export function fingerRatio(lm, name, aspect = 1) {
  const f = FINGERS[name];
  return (
    dist(lm[0], lm[f.tip], aspect) / (dist(lm[0], lm[f.pip], aspect) || 1e-6)
  );
}

const EXTENDED = 1.15;
const CURLED = 1.02;

export function isExtended(lm, name, aspect) {
  return fingerRatio(lm, name, aspect) > EXTENDED;
}
export function isCurled(lm, name, aspect) {
  return fingerRatio(lm, name, aspect) < CURLED;
}

/** 🤘 Metal: telunjuk & kelingking lurus, jari tengah & manis menekuk. */
export function isMetal(lm, aspect = 1) {
  return (
    isExtended(lm, "index", aspect) &&
    isExtended(lm, "pinky", aspect) &&
    isCurled(lm, "middle", aspect) &&
    isCurled(lm, "ring", aspect)
  );
}

/** 👎 Jempol ke bawah: 4 jari mengepal, jempol menjulur ke bawah & jadi titik terendah. */
export function isThumbsDown(lm, aspect = 1) {
  const hs = handSize(lm, aspect);
  const fistClosed = ["index", "middle", "ring", "pinky"].every(
    (n) => fingerRatio(lm, n, aspect) < 1.08,
  );
  if (!fistClosed) return false;

  const tip = lm[4];
  const mcp = lm[2];
  const pointsDown = tip.y - mcp.y > 0.45 * hs; // y bertambah ke bawah
  const thumbOut = dist(tip, lm[5], aspect) > 0.35 * hs;
  const lowest = [8, 12, 16, 20, 0].every((i) => tip.y > lm[i].y);
  return pointsDown && thumbOut && lowest;
}

/**
 * 🫶 Hati dua tangan: ujung telunjuk (atau jari tengah) kedua tangan bertemu di atas,
 * ujung jempol bertemu di bawah.
 * @returns {{x:number,y:number}|null} titik tengah hati (koordinat ternormalisasi) atau null
 */
export function heartCenter(a, b, aspect = 1) {
  if (!a || !b) return null;
  const hs = (handSize(a, aspect) + handSize(b, aspect)) / 2;

  const topPairs = [
    [a[8], b[8]],
    [a[12], b[12]],
  ];
  let top = null;
  let best = Infinity;
  for (const [p, q] of topPairs) {
    const d = dist(p, q, aspect);
    if (d < best) {
      best = d;
      top = [p, q];
    }
  }
  const thumbsD = dist(a[4], b[4], aspect);
  if (best > 0.75 * hs || thumbsD > 0.75 * hs) return null;

  const topY = (top[0].y + top[1].y) / 2;
  const botY = (a[4].y + b[4].y) / 2;
  // Jempol harus di bawah ujung jari, dengan jarak yang wajar untuk bentuk hati
  if (botY - topY < 0.35 * hs) return null;

  // Kedua tangan harus benar-benar dua tangan berbeda (bukan deteksi ganda)
  if (dist(a[0], b[0], aspect) < 0.6 * hs) return null;

  return {
    x: (top[0].x + top[1].x + a[4].x + b[4].x) / 4,
    y: (topY + botY) / 2,
  };
}

/**
 * Klasifikasi satu frame.
 * @param {Array<Array<{x,y,z}>>} hands  daftar landmark per tangan
 * @param {number} aspect lebar/tinggi frame
 * @returns {{gesture: string|null, anchor: {x,y}|null}}
 */
export function classify(hands, aspect = 1) {
  if (!hands || hands.length === 0)
    return { gesture: GESTURE.NONE, anchor: null };

  // Prioritas 1: hati (butuh dua tangan)
  if (hands.length >= 2) {
    const c = heartCenter(hands[0], hands[1], aspect);
    if (c) return { gesture: GESTURE.HEART, anchor: c };
  }

  // Prioritas 2: metal, 3: jempol bawah (cukup satu tangan)
  for (const lm of hands) {
    if (isMetal(lm, aspect))
      return { gesture: GESTURE.METAL, anchor: { x: lm[9].x, y: lm[9].y } };
  }
  for (const lm of hands) {
    if (isThumbsDown(lm, aspect))
      return {
        gesture: GESTURE.THUMBS_DOWN,
        anchor: { x: lm[4].x, y: lm[4].y },
      };
  }
  return { gesture: GESTURE.NONE, anchor: null };
}

/**
 * Penstabil gestur: gestur harus tertahan `holdMs` sebelum aktif,
 * dan kedipan deteksi singkat (< `graceMs`) diabaikan.
 */
export class GestureStabilizer {
  constructor({ holdMs = 220, graceMs = 160 } = {}) {
    this.holdMs = holdMs;
    this.graceMs = graceMs;
    this.candidate = null;
    this.since = 0;
    this.lastSeen = 0;
    this.active = null;
  }

  /**
   * @returns {{active: string|null, progress: number, triggered: string|null, candidate: string|null}}
   */
  update(gesture, now) {
    let triggered = null;

    if (gesture) {
      if (gesture !== this.candidate) {
        this.candidate = gesture;
        this.since = now;
      }
      this.lastSeen = now;
    } else if (this.candidate && now - this.lastSeen > this.graceMs) {
      this.candidate = null;
    }

    const held = this.candidate ? now - this.since : 0;
    const progress = this.candidate ? Math.min(1, held / this.holdMs) : 0;

    const nextActive =
      this.candidate && held >= this.holdMs ? this.candidate : null;
    if (nextActive && nextActive !== this.active) triggered = nextActive;
    this.active = nextActive;

    return {
      active: this.active,
      progress,
      triggered,
      candidate: this.candidate,
    };
  }
}
