/**
 * 👎 Thunderstorm — hujan deras, petir bercabang, kilat, dan tetesan air di "lensa".
 */
import { clamp, rand, makeCanvas, glowSprite } from './common.js';

const WIND = Math.tan((14 * Math.PI) / 180);

export class RainEffect {
  constructor() {
    this.name = 'thumbs_down';
    this.vignetteStrength = 0.75;
    this.drops = [];
    this.lens = [];
    this.bolts = [];
    this.flash = 0;
    this.nextStrike = 0;
    this.W = 0;
    this.H = 0;
    this.dropletSprite = this.#makeDroplet(96);
    this.boltGlow = glowSprite('#9cc8ff', 128, 0.1);
  }

  resize(W, H, quality) {
    this.W = W;
    this.H = H;
    this.u = Math.min(W, H) / 720;
    const density = { low: 0.45, medium: 0.7, high: 1 }[quality] ?? 1;
    const area = (W * H) / (1280 * 720);
    const nBack = Math.round(320 * density * Math.max(0.6, area));
    const nFront = Math.round(70 * density * Math.max(0.6, area));
    this.drops = [];
    for (let i = 0; i < nBack + nFront; i++) this.drops.push(this.#newDrop(i >= nBack, true));
    this.lens = [];
    const nLens = Math.round(26 * density);
    for (let i = 0; i < nLens; i++) this.lens.push(this.#newLensDrop(true));
  }

  #newDrop(front, anywhere) {
    const u = this.u || 1;
    const z = front ? rand(0.75, 1) : rand(0.15, 0.7);
    return {
      x: rand(-0.2, 1.05) * this.W,
      y: anywhere ? rand(-0.1, 1) * this.H : rand(-0.3, -0.05) * this.H,
      len: (front ? rand(38, 70) : rand(14, 34)) * u * (0.6 + z),
      speed: (front ? rand(1700, 2300) : rand(900, 1500)) * u * (0.6 + z * 0.6),
      front,
    };
  }

  #newLensDrop(anywhere) {
    const u = this.u || 1;
    return {
      x: rand(0, this.W),
      y: anywhere ? rand(0, this.H) : rand(-0.1, 0) * this.H,
      r: rand(5, 22) * u,
      vy: rand(4, 18) * u,
      slide: 0,
    };
  }

  #makeDroplet(s) {
    const c = makeCanvas(s, s);
    const g = c.getContext('2d');
    const r = s / 2 - 2;
    const cx = s / 2;
    // badan tetesan: tipis, sedikit gelap di bawah (refraksi)
    let grd = g.createRadialGradient(cx, cx * 0.85, r * 0.1, cx, cx, r);
    grd.addColorStop(0, 'rgba(220,235,255,0.05)');
    grd.addColorStop(0.75, 'rgba(180,205,240,0.12)');
    grd.addColorStop(0.92, 'rgba(10,20,45,0.35)');
    grd.addColorStop(1, 'rgba(10,20,45,0)');
    g.fillStyle = grd;
    g.beginPath();
    g.arc(cx, cx, r, 0, Math.PI * 2);
    g.fill();
    // pantulan cahaya
    grd = g.createRadialGradient(cx - r * 0.35, cx - r * 0.4, 0, cx - r * 0.35, cx - r * 0.4, r * 0.4);
    grd.addColorStop(0, 'rgba(255,255,255,0.9)');
    grd.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grd;
    g.beginPath();
    g.arc(cx - r * 0.35, cx - r * 0.4, r * 0.4, 0, Math.PI * 2);
    g.fill();
    // garis tepi bawah yang terang
    g.strokeStyle = 'rgba(200,225,255,0.35)';
    g.lineWidth = s * 0.03;
    g.beginPath();
    g.arc(cx, cx, r * 0.86, Math.PI * 0.15, Math.PI * 0.85);
    g.stroke();
    return c;
  }

  trigger() {
    this.#strike(true);
    this.nextStrike = performance.now() + rand(900, 1600);
  }

  #strike(big = false) {
    const W = this.W;
    const H = this.H;
    const x0 = rand(0.1, 0.9) * W;
    const x1 = x0 + rand(-0.25, 0.25) * W;
    const y1 = rand(0.45, 0.85) * H;
    const main = this.#boltPath(x0, -10, x1, y1, 7, 0.22);
    const branches = [];
    const nb = big ? 4 : 2;
    for (let i = 0; i < nb; i++) {
      const p = main[Math.floor(rand(0.15, 0.7) * main.length)];
      const ang = rand(0.3, 1.2) * (Math.random() < 0.5 ? -1 : 1);
      const len = rand(0.12, 0.3) * H;
      branches.push(this.#boltPath(p[0], p[1], p[0] + Math.sin(ang) * len, p[1] + Math.cos(ang) * len, 5, 0.25));
    }
    this.bolts.push({ main, branches, life: 0, dur: big ? 0.55 : 0.4 });
    this.flash = Math.max(this.flash, big ? 1 : 0.7);
  }

  #boltPath(x0, y0, x1, y1, depth, rough) {
    let pts = [[x0, y0], [x1, y1]];
    let off = Math.hypot(x1 - x0, y1 - y0) * rough;
    for (let d = 0; d < depth; d++) {
      const next = [pts[0]];
      for (let i = 0; i < pts.length - 1; i++) {
        const a = pts[i];
        const b = pts[i + 1];
        const mx = (a[0] + b[0]) / 2 + rand(-off, off);
        const my = (a[1] + b[1]) / 2 + rand(-off, off) * 0.3;
        next.push([mx, my], b);
      }
      pts = next;
      off *= 0.55;
    }
    return pts;
  }

  update(dt, now, w) {
    if (w < 0.01) {
      this.bolts.length = 0;
      this.flash = 0;
      return;
    }
    const W = this.W;
    const H = this.H;
    for (const d of this.drops) {
      d.y += d.speed * dt;
      d.x += d.speed * dt * WIND;
      if (d.y - d.len > H || d.x > W * 1.1) Object.assign(d, this.#newDrop(d.front, false));
    }
    for (const l of this.lens) {
      // tetesan di lensa kadang meluncur cepat lalu melambat
      if (l.slide <= 0 && Math.random() < dt * 0.25) l.slide = rand(0.4, 1.2);
      const sp = l.slide > 0 ? l.vy * 9 : l.vy;
      l.slide -= dt;
      l.y += sp * dt;
      if (l.y - l.r > H) Object.assign(l, this.#newLensDrop(false));
    }
    if (now > this.nextStrike) {
      this.#strike(Math.random() < 0.35);
      this.nextStrike = now + rand(1400, 3400);
    }
    for (const b of this.bolts) b.life += dt;
    this.bolts = this.bolts.filter((b) => b.life < b.dur);
    this.flash = Math.max(0, this.flash - dt * 3.2);
  }

  /** Warna dingin kebiruan + langit gelap untuk background. */
  gradeBackground(ctx, W, H, w) {
    ctx.globalAlpha = w;
    ctx.globalCompositeOperation = 'multiply';
    ctx.fillStyle = '#4f72b0';
    ctx.fillRect(0, 0, W, H);
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = 'rgba(2,8,24,0.42)';
    ctx.fillRect(0, 0, W, H);
    const sky = ctx.createLinearGradient(0, 0, 0, H * 0.55);
    sky.addColorStop(0, 'rgba(0,4,16,0.75)');
    sky.addColorStop(1, 'rgba(0,4,16,0)');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, W, H * 0.55);
    ctx.globalAlpha = 1;
  }

  #drawRain(ctx, front, w) {
    ctx.beginPath();
    for (const d of this.drops) {
      if (d.front !== front) continue;
      ctx.moveTo(d.x, d.y);
      ctx.lineTo(d.x - d.len * WIND, d.y - d.len);
    }
    ctx.strokeStyle = front ? `rgba(215,232,255,${0.42 * w})` : `rgba(180,210,255,${0.38 * w})`;
    ctx.lineWidth = (front ? 2.2 : 1.1) * this.u;
    ctx.lineCap = 'round';
    ctx.stroke();
  }

  #drawBolts(ctx, w) {
    if (!this.bolts.length) return;
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    const u = this.u;
    for (const b of this.bolts) {
      const k = b.life / b.dur;
      // kedip-kedip di awal, lalu memudar
      const flicker = k < 0.35 ? (Math.random() < 0.7 ? 1 : 0.25) : 1 - (k - 0.35) / 0.65;
      const a = flicker * w;
      const passes = [
        [26 * u, `rgba(90,140,255,${0.10 * a})`],
        [10 * u, `rgba(140,185,255,${0.28 * a})`],
        [3.5 * u, `rgba(210,230,255,${0.9 * a})`],
        [1.4 * u, `rgba(255,255,255,${a})`],
      ];
      for (const [lw, col] of passes) {
        ctx.strokeStyle = col;
        ctx.lineWidth = lw;
        ctx.beginPath();
        this.#path(ctx, b.main);
        ctx.stroke();
        ctx.lineWidth = lw * 0.5;
        ctx.beginPath();
        for (const br of b.branches) this.#path(ctx, br);
        ctx.stroke();
      }
      // cahaya di titik awal petir
      const s = 340 * u;
      ctx.globalAlpha = 0.5 * a;
      ctx.drawImage(this.boltGlow, b.main[0][0] - s / 2, -s / 2, s, s);
      ctx.globalAlpha = 1;
    }
    ctx.globalCompositeOperation = 'source-over';
  }

  #path(ctx, pts) {
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
  }

  drawBack(ctx, W, H, w) {
    // kilat menerangi langit di belakang
    if (this.flash > 0) {
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = `rgba(120,160,255,${0.35 * this.flash * w})`;
      ctx.fillRect(0, 0, W, H);
      ctx.globalCompositeOperation = 'source-over';
    }
    this.#drawBolts(ctx, w);
    this.#drawRain(ctx, false, w);
  }

  gradePerson(ctx, W, H, w) {
    ctx.globalAlpha = w * 0.75;
    ctx.globalCompositeOperation = 'multiply';
    ctx.fillStyle = '#7d98c8';
    ctx.fillRect(0, 0, W, H);
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = 'rgba(4,10,28,0.22)';
    ctx.fillRect(0, 0, W, H);
    ctx.globalAlpha = 1;
    if (this.flash > 0) {
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = `rgba(150,185,255,${0.22 * this.flash * w})`;
      ctx.fillRect(0, 0, W, H);
      ctx.globalCompositeOperation = 'source-over';
    }
  }

  drawFront(ctx, W, H, w) {
    this.#drawRain(ctx, true, w);
    ctx.globalAlpha = clamp(w);
    for (const l of this.lens) {
      const s = l.r * 2;
      ctx.drawImage(this.dropletSprite, l.x - l.r, l.y - l.r, s, s * 1.08);
    }
    ctx.globalAlpha = 1;
  }
}
