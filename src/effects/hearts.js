/**
 * 🫶 Love — hati mengkilap menyembur dari tangan, bokeh pink, dan kilau bintang.
 */
import { rand, makeCanvas, softSprite, glowSprite } from './common.js';

function heartPath(g, x, y, s) {
  const t = s / 2;
  g.beginPath();
  g.moveTo(x, y + t * 0.92);
  g.bezierCurveTo(x - t * 1.55, y - t * 0.05, x - t * 0.78, y - t * 1.3, x, y - t * 0.45);
  g.bezierCurveTo(x + t * 0.78, y - t * 1.3, x + t * 1.55, y - t * 0.05, x, y + t * 0.92);
  g.closePath();
}

function makeHeartSprite(c1, c2, size = 160) {
  const c = makeCanvas(size, size);
  const g = c.getContext('2d');
  const cx = size / 2;
  const cy = size / 2 + size * 0.04;
  const s = size * 0.58;
  // glow luar (sekali saja saat pre-render, jadi shadowBlur tidak membebani)
  g.shadowColor = c1;
  g.shadowBlur = size * 0.16;
  const grd = g.createLinearGradient(cx - s / 2, cy - s / 2, cx + s / 2, cy + s / 2);
  grd.addColorStop(0, c1);
  grd.addColorStop(1, c2);
  g.fillStyle = grd;
  heartPath(g, cx, cy, s);
  g.fill();
  g.shadowBlur = 0;
  // kilap
  g.save();
  heartPath(g, cx, cy, s);
  g.clip();
  const gl = g.createRadialGradient(cx - s * 0.22, cy - s * 0.32, 0, cx - s * 0.22, cy - s * 0.32, s * 0.45);
  gl.addColorStop(0, 'rgba(255,255,255,0.85)');
  gl.addColorStop(0.35, 'rgba(255,255,255,0.25)');
  gl.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gl;
  g.fillRect(0, 0, size, size);
  // bayangan bawah agar terlihat 3D
  const sh = g.createLinearGradient(0, cy, 0, cy + s * 0.5);
  sh.addColorStop(0, 'rgba(80,0,30,0)');
  sh.addColorStop(1, 'rgba(80,0,30,0.35)');
  g.fillStyle = sh;
  g.fillRect(0, 0, size, size);
  g.restore();
  return c;
}

function makeStarSprite(size = 64) {
  const c = makeCanvas(size, size);
  const g = c.getContext('2d');
  const m = size / 2;
  g.translate(m, m);
  const grd = g.createRadialGradient(0, 0, 0, 0, 0, m);
  grd.addColorStop(0, 'rgba(255,255,255,1)');
  grd.addColorStop(0.2, 'rgba(255,200,230,0.6)');
  grd.addColorStop(1, 'rgba(255,150,200,0)');
  g.fillStyle = grd;
  g.beginPath();
  for (let i = 0; i < 4; i++) {
    g.rotate(Math.PI / 2);
    g.moveTo(0, -m);
    g.quadraticCurveTo(m * 0.12, -m * 0.12, m, 0);
    g.quadraticCurveTo(m * 0.12, m * 0.12, 0, m);
  }
  g.fill();
  return c;
}

export class HeartsEffect {
  constructor() {
    this.name = 'heart';
    this.vignetteStrength = 0.45;
    this.sprites = [
      makeHeartSprite('#ff4d8d', '#e0004d'),
      makeHeartSprite('#ff2a55', '#b3002d'),
      makeHeartSprite('#ff8fc0', '#ff3d8b'),
    ];
    this.star = makeStarSprite();
    this.bokehSprites = [softSprite('#ff5fa8'), softSprite('#ff9ccc'), softSprite('#ff2d6f')];
    this.glow = glowSprite('#ff3d8b', 256, 0.05);
    this.parts = [];
    this.stars = [];
    this.bokeh = [];
    this.anchor = { x: 0.5, y: 0.55 };
    this.anchorActive = false;
    this.spawnAcc = 0;
    this.ambientAcc = 0;
    this.pulse = 0;
  }

  resize(W, H, quality) {
    this.W = W;
    this.H = H;
    this.u = Math.min(W, H) / 720;
    this.max = { low: 90, medium: 150, high: 220 }[quality] ?? 220;
    this.bokeh = [];
    const nb = { low: 7, medium: 10, high: 14 }[quality] ?? 14;
    for (let i = 0; i < nb; i++) {
      this.bokeh.push({
        x: rand(0, W), y: rand(0, H), r: rand(60, 170) * this.u,
        vx: rand(-12, 12) * this.u, vy: rand(-22, -6) * this.u,
        s: Math.floor(rand(0, 3)), a: rand(0.12, 0.3), ph: rand(0, 6.28),
      });
    }
  }

  /** anchor & status tangan dari main.js (koordinat ternormalisasi). */
  setAnchor(anchor, active) {
    if (anchor) this.anchor = anchor;
    this.anchorActive = active;
  }

  trigger(anchor) {
    if (anchor) this.anchor = anchor;
    this.pulse = 1;
    for (let i = 0; i < 34; i++) this.#spawn(true);
  }

  #spawn(burst = false, ambient = false) {
    if (this.parts.length >= this.max) return;
    const u = this.u;
    let x;
    let y;
    let vx;
    let vy;
    if (ambient) {
      x = rand(0, this.W);
      y = this.H + 40 * u;
      vx = rand(-30, 30) * u;
      vy = rand(-170, -90) * u;
    } else {
      x = this.anchor.x * this.W + rand(-30, 30) * u;
      y = this.anchor.y * this.H + rand(-20, 20) * u;
      const ang = -Math.PI / 2 + rand(-1, 1) * (burst ? 1.25 : 0.7);
      const sp = (burst ? rand(260, 620) : rand(160, 330)) * u;
      vx = Math.cos(ang) * sp;
      vy = Math.sin(ang) * sp;
    }
    // hati dari tangan muncul di DEPAN (tangan ada di depan badan), hati ambient di belakang
    const front = Math.random() < (ambient ? 0.15 : 0.7);
    this.parts.push({
      x, y, vx, vy,
      size: (front ? rand(48, 90) : rand(22, 60)) * u,
      rot: rand(-0.4, 0.4), vr: rand(-1, 1),
      wob: rand(0, 6.28), wobS: rand(2, 4),
      life: 0, dur: rand(2.2, 3.6),
      s: Math.floor(rand(0, 3)), front,
    });
    if (Math.random() < 0.4) {
      this.stars.push({ x: x + rand(-60, 60) * u, y: y + rand(-60, 60) * u, life: 0, dur: rand(0.5, 1.1), size: rand(14, 34) * u });
    }
  }

  update(dt, now, w) {
    if (w < 0.01) {
      this.parts.length = 0;
      this.stars.length = 0;
      return;
    }
    // semburan terus-menerus dari tangan selama gestur ditahan
    if (this.anchorActive) {
      this.spawnAcc += dt * 26;
      while (this.spawnAcc > 1) { this.#spawn(); this.spawnAcc--; }
    }
    this.ambientAcc += dt * 7 * w;
    while (this.ambientAcc > 1) { this.#spawn(false, true); this.ambientAcc--; }

    for (const p of this.parts) {
      p.life += dt;
      p.vy += -40 * this.u * dt; // daya apung
      p.vx *= 1 - dt * 0.9;
      p.vy *= 1 - dt * 0.35;
      p.x += (p.vx + Math.sin(p.wob + p.life * p.wobS) * 40 * this.u) * dt;
      p.y += p.vy * dt;
      p.rot += p.vr * dt;
    }
    this.parts = this.parts.filter((p) => p.life < p.dur && p.y > -120 * this.u);
    for (const s of this.stars) s.life += dt;
    this.stars = this.stars.filter((s) => s.life < s.dur);
    for (const b of this.bokeh) {
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      if (b.y < -b.r) { b.y = this.H + b.r; b.x = rand(0, this.W); }
      if (b.x < -b.r) b.x = this.W + b.r;
      if (b.x > this.W + b.r) b.x = -b.r;
    }
    this.pulse = Math.max(0, this.pulse - dt * 1.6);
    this.t = now / 1000;
  }

  gradeBackground(ctx, W, H, w) {
    ctx.globalAlpha = w;
    ctx.globalCompositeOperation = 'multiply';
    ctx.fillStyle = '#ff86b8';
    ctx.fillRect(0, 0, W, H);
    ctx.globalCompositeOperation = 'screen';
    ctx.fillStyle = 'rgba(255,40,130,0.22)';
    ctx.fillRect(0, 0, W, H);
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = 'rgba(40,0,20,0.18)';
    ctx.fillRect(0, 0, W, H);
    ctx.globalAlpha = 1;
  }

  #drawHearts(ctx, front, w) {
    for (const p of this.parts) {
      if (p.front !== front) continue;
      const k = p.life / p.dur;
      const appear = Math.min(1, p.life / 0.18);
      const fade = k > 0.7 ? 1 - (k - 0.7) / 0.3 : 1;
      const sc = 0.4 + 0.6 * appear;
      const s = p.size * sc;
      ctx.globalAlpha = w * fade;
      ctx.setTransform(1, 0, 0, 1, p.x, p.y);
      ctx.rotate(p.rot * 0.5);
      ctx.drawImage(this.sprites[p.s], -s / 2, -s / 2, s, s);
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
  }

  drawBack(ctx, W, H, w) {
    ctx.globalCompositeOperation = 'lighter';
    for (const b of this.bokeh) {
      const a = b.a * (0.7 + 0.3 * Math.sin((this.t || 0) * 1.3 + b.ph)) * w;
      ctx.globalAlpha = a;
      ctx.drawImage(this.bokehSprites[b.s], b.x - b.r, b.y - b.r, b.r * 2, b.r * 2);
    }
    // cahaya dari titik hati di tangan
    const gs = (380 + 260 * this.pulse) * this.u;
    ctx.globalAlpha = (0.35 + 0.4 * this.pulse) * w;
    ctx.drawImage(this.glow, this.anchor.x * W - gs / 2, this.anchor.y * H - gs / 2, gs, gs);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    this.#drawHearts(ctx, false, w);
  }

  gradePerson(ctx, W, H, w) {
    ctx.globalAlpha = w * 0.55;
    ctx.globalCompositeOperation = 'soft-light';
    ctx.fillStyle = '#ff5fa2';
    ctx.fillRect(0, 0, W, H);
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
  }

  drawFront(ctx, W, H, w) {
    this.#drawHearts(ctx, true, w);
    ctx.globalCompositeOperation = 'lighter';
    for (const s of this.stars) {
      const k = s.life / s.dur;
      const a = Math.sin(k * Math.PI);
      const sz = s.size * (0.6 + 0.6 * a);
      ctx.globalAlpha = a * w;
      ctx.drawImage(this.star, s.x - sz / 2, s.y - sz / 2, sz, sz);
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  }
}
