/**
 * 🤘 Disco / Laser Club — laser berwarna yang menyapu, spotlight, bola disko berputar
 * beserta pantulan cahayanya, kabut panggung, dan equalizer LED.
 * Semua digambar DI BELAKANG orang (kecuali kabut tipis & strobo).
 */
import { clamp, rand, makeCanvas, glowSprite, softSprite, hexToRgb, easeOutBack } from './common.js';

const PALETTE = ['#ff2bd6', '#00e5ff', '#ffe600', '#39ff14', '#ff3355', '#8a5cff'];
const BPM = 124;

export class DiscoEffect {
  constructor() {
    this.name = 'metal';
    this.vignetteStrength = 0.9;
    this.t = 0;
    this.startT = -10;
    this.flash = 0;
    this.white = glowSprite('#ffffff', 64, 0.25);
    this.glows = PALETTE.map((c) => glowSprite(c, 128, 0.12));
    this.hazes = PALETTE.map((c) => softSprite(c, 256));
    this.ballTiles = this.#makeTileTable();
    this.ballShade = null;
    this.reflections = Array.from({ length: 70 }, () => ({
      th: rand(0, Math.PI * 2),
      ph: Math.asin(rand(-0.95, 0.75)),
      s: rand(0.6, 1.4),
      c: Math.random() < 0.65 ? -1 : Math.floor(rand(0, PALETTE.length)),
    }));
  }

  resize(W, H, quality) {
    this.W = W;
    this.H = H;
    this.u = Math.min(W, H) / 720;
    this.quality = quality;
    this.beamsPerEmitter = { low: 3, medium: 4, high: 5 }[quality] ?? 5;
    this.nRefl = { low: 30, medium: 50, high: 70 }[quality] ?? 70;
    this.ballR = Math.round(58 * this.u);
    this.ballShade = this.#makeBallShade(this.ballR);
  }

  // ---------- bola disko ----------
  #makeTileTable() {
    const rows = 14;
    const table = [];
    for (let r = 0; r < rows; r++) {
      const cols = 32;
      table.push(Array.from({ length: cols }, () => rand(0.25, 1)));
    }
    return table;
  }

  #makeBallShade(R) {
    const c = makeCanvas(R * 2 + 4, R * 2 + 4);
    const g = c.getContext('2d');
    const cx = R + 2;
    // gelap di tepi (bentuk bola)
    let grd = g.createRadialGradient(cx - R * 0.3, cx - R * 0.35, R * 0.1, cx, cx, R);
    grd.addColorStop(0, 'rgba(255,255,255,0.18)');
    grd.addColorStop(0.6, 'rgba(0,0,0,0)');
    grd.addColorStop(1, 'rgba(0,0,0,0.75)');
    g.fillStyle = grd;
    g.beginPath();
    g.arc(cx, cx, R, 0, Math.PI * 2);
    g.fill();
    // highlight spekular
    grd = g.createRadialGradient(cx - R * 0.38, cx - R * 0.42, 0, cx - R * 0.38, cx - R * 0.42, R * 0.35);
    grd.addColorStop(0, 'rgba(255,255,255,0.95)');
    grd.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grd;
    g.fillRect(0, 0, c.width, c.height);
    return c;
  }

  #drawBall(ctx, cx, cy, R, rot, color) {
    const rows = this.ballTiles.length;
    const [cr, cg, cb] = hexToRgb(color);
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, R, 0, Math.PI * 2);
    ctx.clip();
    ctx.fillStyle = '#14141c';
    ctx.fillRect(cx - R, cy - R, R * 2, R * 2);
    for (let r = 0; r < rows; r++) {
      const p0 = -Math.PI / 2 + (r / rows) * Math.PI;
      const p1 = -Math.PI / 2 + ((r + 1) / rows) * Math.PI;
      const y0 = cy + Math.sin(p0) * R;
      const y1 = cy + Math.sin(p1) * R;
      const c0 = Math.cos(p0);
      const c1 = Math.cos(p1);
      const row = this.ballTiles[r];
      const cols = row.length;
      for (let k = 0; k < cols; k++) {
        const t0 = (k / cols) * Math.PI * 2 + rot;
        const t1 = ((k + 1) / cols) * Math.PI * 2 + rot;
        const m = (t0 + t1) / 2;
        if (Math.cos(m) <= 0.02) continue; // sisi belakang
        const s0 = Math.sin(t0);
        const s1 = Math.sin(t1);
        const facing = Math.cos(m) * Math.cos((p0 + p1) / 2);
        const b = row[k] * (0.35 + 0.65 * facing);
        const tint = row[k] > 0.93 ? 1 : 0.18; // sesekali ubin memantulkan warna laser
        const L = Math.round(40 + 200 * b);
        ctx.fillStyle = `rgb(${Math.round(L * (1 - tint) + cr * tint * b)},${Math.round(L * (1 - tint) + cg * tint * b)},${Math.round(L * (1 - tint) + cb * tint * b)})`;
        ctx.beginPath();
        ctx.moveTo(cx + s0 * c0 * R, y0);
        ctx.lineTo(cx + s1 * c0 * R, y0);
        ctx.lineTo(cx + s1 * c1 * R, y1);
        ctx.lineTo(cx + s0 * c1 * R, y1);
        ctx.closePath();
        ctx.fill();
      }
    }
    ctx.restore();
    ctx.drawImage(this.ballShade, cx - R - 2, cy - R - 2);
  }

  // ---------- siklus ----------
  trigger() {
    this.startT = this.t;
    this.flash = 1;
  }

  update(dt, now, w) {
    this.t = now / 1000;
    this.flash = Math.max(0, this.flash - dt * 2.8);
    const beat = (this.t * BPM) / 60;
    this.beatPhase = beat % 1;
    this.beatIndex = Math.floor(beat);
    this.pulse = Math.exp(-this.beatPhase * 5);
    this.w = w;
  }

  color(offset = 0) {
    return PALETTE[(Math.floor(this.beatIndex / 2) + offset) % PALETTE.length];
  }
  colorIdx(offset = 0) {
    return (Math.floor(this.beatIndex / 2) + offset) % PALETTE.length;
  }

  gradeBackground(ctx, W, H, w) {
    // ruangan asli digelapkan + rona ungu klub malam
    ctx.globalAlpha = w;
    ctx.fillStyle = 'rgba(6,0,18,0.80)';
    ctx.fillRect(0, 0, W, H);
    ctx.globalCompositeOperation = 'multiply';
    ctx.fillStyle = '#6a4cc8';
    ctx.fillRect(0, 0, W, H);
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
  }

  drawBack(ctx, W, H, w) {
    const u = this.u;
    const t = this.t;
    ctx.globalCompositeOperation = 'lighter';

    // 1) kabut berwarna di sudut atas
    const hs = Math.max(W, H) * 0.9;
    ctx.globalAlpha = (0.28 + 0.12 * this.pulse) * w;
    ctx.drawImage(this.hazes[this.colorIdx(0)], -hs * 0.45, -hs * 0.5, hs, hs);
    ctx.drawImage(this.hazes[this.colorIdx(1)], W - hs * 0.55, -hs * 0.5, hs, hs);
    ctx.globalAlpha = 0.16 * w;
    ctx.drawImage(this.hazes[this.colorIdx(3)], W / 2 - hs / 2, H * 0.55, hs, hs * 0.7);

    // 2) spotlight kerucut dari atas
    const cones = [0.2, 0.5, 0.8];
    cones.forEach((fx, i) => {
      const ang = Math.sin(t * 0.8 + i * 2.1) * 0.45;
      const len = H * 1.15;
      const half = W * 0.13;
      const ox = fx * W;
      const oy = -10 * u;
      const ex = ox + Math.sin(ang) * len;
      const ey = oy + Math.cos(ang) * len;
      const nx = Math.cos(ang) * half;
      const ny = -Math.sin(ang) * half;
      const [r, g, b] = hexToRgb(this.color(i + 2));
      const grd = ctx.createLinearGradient(ox, oy, ex, ey);
      grd.addColorStop(0, `rgba(${r},${g},${b},${0.42 * w})`);
      grd.addColorStop(0.6, `rgba(${r},${g},${b},${0.10 * w})`);
      grd.addColorStop(1, `rgba(${r},${g},${b},0)`);
      ctx.fillStyle = grd;
      ctx.beginPath();
      ctx.moveTo(ox - 6 * u, oy);
      ctx.lineTo(ox + 6 * u, oy);
      ctx.lineTo(ex + nx, ey + ny);
      ctx.lineTo(ex - nx, ey - ny);
      ctx.closePath();
      ctx.fill();
    });

    // 3) pantulan cahaya bola disko yang berputar di dinding
    const rot = t * 0.9;
    for (let i = 0; i < this.nRefl; i++) {
      const p = this.reflections[i];
      const th = p.th + rot;
      const facing = Math.cos(th);
      if (facing < 0.05) continue;
      const x = W / 2 + Math.sin(th) * W * 0.62;
      const y = H * 0.45 + Math.sin(p.ph) * H * 0.62;
      const s = (12 + 16 * p.s) * u * (0.5 + 0.5 * facing);
      const spr = p.c < 0 ? this.white : this.glows[(p.c + this.colorIdx()) % PALETTE.length];
      ctx.globalAlpha = (0.35 + 0.5 * facing) * w;
      ctx.drawImage(spr, x - s / 2, y - s / 2, s, s);
    }
    ctx.globalAlpha = 1;

    // 4) laser — 2 emitor di sudut atas + 1 dari bawah
    const L = Math.hypot(W, H) * 1.3;
    const emitters = [
      { x: 0.02 * W, y: 0.03 * H, base: 0.72, ci: 0, sp: 1.0 },
      { x: 0.98 * W, y: 0.03 * H, base: Math.PI - 0.72, ci: 1, sp: -1.1 },
      { x: 0.5 * W, y: 1.02 * H, base: -Math.PI / 2, ci: 3, sp: 0.7, low: true },
    ];
    for (const e of emitters) {
      const n = e.low ? Math.max(2, this.beamsPerEmitter - 2) : this.beamsPerEmitter;
      const spread = (e.low ? 0.32 : 0.2) * (0.6 + 0.4 * Math.sin(t * 1.7 + e.ci));
      const sweep = Math.sin(t * 0.9 * e.sp + e.ci * 1.3) * (e.low ? 0.5 : 0.38);
      const col = this.color(e.ci);
      const [r, g, b] = hexToRgb(col);
      const amp = (e.low ? 0.55 : 1) * w * (0.75 + 0.25 * this.pulse);
      const path = new Path2D();
      for (let k = 0; k < n; k++) {
        const a = e.base + sweep + (k - (n - 1) / 2) * spread;
        path.moveTo(e.x, e.y);
        path.lineTo(e.x + Math.cos(a) * L, e.y + Math.sin(a) * L);
      }
      ctx.lineCap = 'round';
      const passes = [
        [16 * u, `rgba(${r},${g},${b},${0.07 * amp})`],
        [6 * u, `rgba(${r},${g},${b},${0.22 * amp})`],
        [2.2 * u, `rgba(${r},${g},${b},${0.9 * amp})`],
        [0.8 * u, `rgba(255,255,255,${0.75 * amp})`],
      ];
      for (const [lw, c] of passes) {
        ctx.lineWidth = lw;
        ctx.strokeStyle = c;
        ctx.stroke(path);
      }
      const fs = 120 * u * (0.8 + 0.4 * this.pulse);
      ctx.globalAlpha = amp;
      ctx.drawImage(this.glows[this.colorIdx(e.ci)], e.x - fs / 2, e.y - fs / 2, fs, fs);
      ctx.globalAlpha = 1;
    }

    // 5) equalizer LED di bawah
    this.#drawEqualizer(ctx, W, H, w);

    ctx.globalCompositeOperation = 'source-over';

    // 6) bola disko turun dari atas saat aktif
    const R = this.ballR;
    const k = clamp((t - this.startT) / 0.9);
    const by = -R * 1.5 + (H * 0.085 + R * 1.5 + R) * easeOutBack(k);
    ctx.globalAlpha = w;
    ctx.strokeStyle = 'rgba(200,200,220,0.6)';
    ctx.lineWidth = 1.5 * u;
    ctx.beginPath();
    ctx.moveTo(W / 2, 0);
    ctx.lineTo(W / 2, by - R);
    ctx.stroke();
    this.#drawBall(ctx, W / 2, by, R, t * 0.9, this.color(0));
    // kilauan di bola
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 4; i++) {
      const ph = (t * 1.7 + i * 0.37) % 1;
      const a = Math.sin(ph * Math.PI);
      const ang = i * 1.9 + Math.floor(t * 1.7 + i * 0.37) * 2.4;
      const gx = W / 2 + Math.cos(ang) * R * 0.6;
      const gy = by + Math.sin(ang) * R * 0.6;
      const s = 46 * u * a;
      ctx.globalAlpha = a * w;
      ctx.drawImage(this.white, gx - s / 2, gy - s / 2, s, s);
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  }

  #drawEqualizer(ctx, W, H, w) {
    const u = this.u;
    const bars = this.quality === 'low' ? 18 : 28;
    const gap = 4 * u;
    const bw = (W - gap * (bars + 1)) / bars;
    const block = 7 * u;
    const bgap = 3 * u;
    const maxH = H * 0.2;
    const t = this.t;
    const path = new Path2D();
    for (let i = 0; i < bars; i++) {
      const n =
        0.5 + 0.5 * Math.sin(t * 6.1 + i * 0.7) * Math.sin(t * 2.3 + i * 1.9) +
        0.25 * Math.sin(t * 11 + i * 3.1);
      const center = 1 - Math.abs(i / (bars - 1) - 0.5) * 0.9;
      const h = clamp(n * 0.6 + this.pulse * 0.45 * center, 0.06, 1) * maxH;
      const x = gap + i * (bw + gap);
      const nb = Math.floor(h / (block + bgap));
      for (let j = 0; j < nb; j++) path.rect(x, H - (j + 1) * (block + bgap), bw, block);
    }
    const grd = ctx.createLinearGradient(0, H, 0, H - maxH);
    grd.addColorStop(0, this.color(1));
    grd.addColorStop(0.6, this.color(0));
    grd.addColorStop(1, '#ffffff');
    ctx.globalAlpha = 0.55 * w;
    ctx.fillStyle = grd;
    ctx.fill(path);
    ctx.globalAlpha = 1;
  }

  gradePerson(ctx, W, H, w) {
    // orang ikut sedikit gelap & terkena tumpahan warna lampu, agar menyatu
    ctx.globalAlpha = w;
    ctx.fillStyle = 'rgba(8,0,20,0.38)';
    ctx.fillRect(0, 0, W, H);
    // tumpahan warna hanya pink/cyan/ungu agar kulit tetap enak dilihat
    const SPILL = ['#ff2bd6', '#00e5ff', '#8a5cff'];
    const [r, g, b] = hexToRgb(SPILL[Math.floor(this.beatIndex / 2) % 3]);
    ctx.globalCompositeOperation = 'soft-light';
    ctx.fillStyle = `rgba(${r},${g},${b},${0.32 + 0.22 * this.pulse})`;
    ctx.fillRect(0, 0, W, H);
    // cahaya samping (rim) dari dua sisi dengan warna laser
    ctx.globalCompositeOperation = 'lighter';
    const [r2, g2, b2] = hexToRgb(SPILL[(Math.floor(this.beatIndex / 2) + 1) % 3]);
    let grd = ctx.createLinearGradient(0, 0, W * 0.5, 0);
    grd.addColorStop(0, `rgba(${r},${g},${b},${0.22 * this.pulse + 0.08})`);
    grd.addColorStop(1, `rgba(${r},${g},${b},0)`);
    ctx.fillStyle = grd;
    ctx.fillRect(0, 0, W * 0.5, H);
    grd = ctx.createLinearGradient(W, 0, W * 0.5, 0);
    grd.addColorStop(0, `rgba(${r2},${g2},${b2},${0.22 * this.pulse + 0.08})`);
    grd.addColorStop(1, `rgba(${r2},${g2},${b2},0)`);
    ctx.fillStyle = grd;
    ctx.fillRect(W * 0.5, 0, W * 0.5, H);
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
  }

  drawFront(ctx, W, H, w) {
    // kabut tipis di depan + strobo mengikuti beat + kilat saat baru aktif
    ctx.globalCompositeOperation = 'lighter';
    const hs = Math.max(W, H);
    ctx.globalAlpha = 0.07 * w;
    ctx.drawImage(this.hazes[this.colorIdx(2)], W * 0.1 + Math.sin(this.t * 0.3) * W * 0.2 - hs / 2, H * 0.7 - hs / 2, hs, hs);
    ctx.globalAlpha = 1;
    const strobe = this.beatIndex % 4 === 0 ? this.pulse * 0.08 : 0;
    const a = (strobe + this.flash * 0.55) * w;
    if (a > 0.005) {
      ctx.fillStyle = `rgba(255,255,255,${a})`;
      ctx.fillRect(0, 0, W, H);
    }
    ctx.globalCompositeOperation = 'source-over';
  }
}
