/** Utilitas kecil yang dipakai semua efek. */

export const clamp = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const rand = (a = 0, b = 1) => a + Math.random() * (b - a);
export const easeOutCubic = (t) => 1 - Math.pow(1 - t, 3);
export const easeOutBack = (t) => {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
};

export function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return c;
}

export function hexToRgb(hex) {
  const n = parseInt(hex.replace('#', ''), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** Sprite cahaya bulat (pre-render sekali, digambar ulang ribuan kali dengan murah). */
export function glowSprite(color, size = 128, core = 0.18) {
  const c = makeCanvas(size, size);
  const g = c.getContext('2d');
  const [r, gg, b] = typeof color === 'string' ? hexToRgb(color) : color;
  const grd = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grd.addColorStop(0, `rgba(255,255,255,1)`);
  grd.addColorStop(core, `rgba(${r},${gg},${b},0.85)`);
  grd.addColorStop(0.45, `rgba(${r},${gg},${b},0.22)`);
  grd.addColorStop(1, `rgba(${r},${gg},${b},0)`);
  g.fillStyle = grd;
  g.fillRect(0, 0, size, size);
  return c;
}

/** Sprite kabut lembut tanpa inti putih. */
export function softSprite(color, size = 256) {
  const c = makeCanvas(size, size);
  const g = c.getContext('2d');
  const [r, gg, b] = typeof color === 'string' ? hexToRgb(color) : color;
  const grd = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grd.addColorStop(0, `rgba(${r},${gg},${b},0.9)`);
  grd.addColorStop(0.5, `rgba(${r},${gg},${b},0.3)`);
  grd.addColorStop(1, `rgba(${r},${gg},${b},0)`);
  g.fillStyle = grd;
  g.fillRect(0, 0, size, size);
  return c;
}

/** Vignette gelap di tepi, di-cache per ukuran. */
const vignetteCache = new Map();
export function vignette(W, H) {
  const key = `${W}x${H}`;
  if (vignetteCache.has(key)) return vignetteCache.get(key);
  const c = makeCanvas(W, H);
  const g = c.getContext('2d');
  const r = Math.hypot(W, H) / 2;
  const grd = g.createRadialGradient(W / 2, H / 2, r * 0.35, W / 2, H / 2, r);
  grd.addColorStop(0, 'rgba(0,0,0,0)');
  grd.addColorStop(0.7, 'rgba(0,0,0,0.35)');
  grd.addColorStop(1, 'rgba(0,0,0,0.8)');
  g.fillStyle = grd;
  g.fillRect(0, 0, W, H);
  vignetteCache.clear();
  vignetteCache.set(key, c);
  return c;
}
