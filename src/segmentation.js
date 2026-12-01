/**
 * segmentation.js — Mengubah confidence mask MediaPipe menjadi kanvas alpha
 * yang dipakai untuk "memotong" orang dari video, sehingga orang berada
 * DI DEPAN efek.
 *
 * - Diproses di resolusi kecil (±256px) → sangat ringan.
 * - Smoothing antar-frame → tepi tidak berkedip.
 * - Kalibrasi otomatis: titik telapak tangan pasti bagian dari orang,
 *   dipakai untuk memastikan mask tidak terbalik.
 */
export class PersonMask {
  constructor() {
    this.canvas = document.createElement('canvas');
    this.ctx = this.canvas.getContext('2d', { willReadFrequently: false });
    this.w = 0;
    this.h = 0;
    this.buf = null;
    this.img = null;
    this.ready = false;
    this.invert = false;
    this.vote = 0;
    this.lastUpdate = 0;
  }

  #resize(w, h) {
    this.w = w;
    this.h = h;
    this.canvas.width = w;
    this.canvas.height = h;
    this.buf = new Float32Array(w * h);
    this.tmp = new Float32Array(w * h);
    this.blur = new Float32Array(w * h);
    this.img = this.ctx.createImageData(w, h);
    const d = this.img.data;
    for (let i = 0; i < d.length; i += 4) {
      d[i] = 255;
      d[i + 1] = 255;
      d[i + 2] = 255;
      d[i + 3] = 0;
    }
  }

  /** @param {Float32Array} data confidence 0..1, @param {number} w @param {number} h */
  update(data, w, h, now = performance.now()) {
    if (w !== this.w || h !== this.h || !this.buf) this.#resize(w, h);
    // Cek awal: dua pojok atas frame hampir selalu background.
    // Jika 6 frame pertama pojoknya terbaca "orang", berarti mask terbalik.
    if ((this.cornerChecks ?? 0) < 6) {
      const cw = Math.max(2, Math.floor(w * 0.08));
      const ch = Math.max(2, Math.floor(h * 0.08));
      let sum = 0;
      for (let y = 0; y < ch; y++) {
        for (let x = 0; x < cw; x++) sum += data[y * w + x] + data[y * w + (w - 1 - x)];
      }
      this.cornerSum = (this.cornerSum ?? 0) + sum / (cw * ch * 2);
      this.cornerChecks = (this.cornerChecks ?? 0) + 1;
      if (this.cornerChecks === 6 && this.cornerSum / 6 > 0.65) {
        this.invert = true;
        for (let i = 0; i < this.buf.length; i++) this.buf[i] = 1 - this.buf[i];
        console.info('[mask] arah mask dibalik (cek pojok)');
      }
    }
    const buf = this.buf;
    // smoothing temporal: lebih cepat saat baru mulai
    const k = this.ready ? 0.6 : 1;
    const inv = this.invert;
    for (let i = 0; i < buf.length; i++) {
      const v = inv ? 1 - data[i] : data[i];
      buf[i] += (v - buf[i]) * k;
    }
    this.#render();
    this.ready = true;
    this.lastUpdate = now;
  }

  /** Box blur 3x3 terpisah (sangat murah di resolusi kecil) → tepi lebih halus. */
  #smooth() {
    const { w, h, buf, tmp, blur } = this;
    for (let y = 0; y < h; y++) {
      const r = y * w;
      for (let x = 0; x < w; x++) {
        const a = buf[r + (x > 0 ? x - 1 : x)];
        const c = buf[r + (x < w - 1 ? x + 1 : x)];
        tmp[r + x] = (a + buf[r + x] * 2 + c) * 0.25;
      }
    }
    for (let y = 0; y < h; y++) {
      const up = (y > 0 ? y - 1 : y) * w;
      const dn = (y < h - 1 ? y + 1 : y) * w;
      const r = y * w;
      for (let x = 0; x < w; x++) blur[r + x] = (tmp[up + x] + tmp[r + x] * 2 + tmp[dn + x]) * 0.25;
    }
    return blur;
  }

  #render() {
    const d = this.img.data;
    const buf = this.#smooth();
    // ambang lembut (smoothstep 0.3..0.7) agar tepi halus tapi tidak "berbayang"
    for (let i = 0, j = 3; i < buf.length; i++, j += 4) {
      let t = (buf[i] - 0.3) / 0.4;
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      d[j] = (t * t * (3 - 2 * t) * 255) | 0;
    }
    this.ctx.putImageData(this.img, 0, 0);
  }

  /** Nilai mask (sebelum ambang) di koordinat ternormalisasi. */
  sample(nx, ny) {
    if (!this.buf) return 0.5;
    const x = Math.min(this.w - 1, Math.max(0, Math.round(nx * (this.w - 1))));
    const y = Math.min(this.h - 1, Math.max(0, Math.round(ny * (this.h - 1))));
    return this.buf[y * this.w + x];
  }

  /**
   * Kalibrasi arah mask memakai titik yang pasti "orang" (pangkal jari tengah).
   * Jika berkali-kali titik itu terbaca sebagai background, mask dibalik.
   */
  calibrate(points) {
    if (!this.ready || !points.length) return;
    for (const p of points) {
      const v = this.sample(p.x, p.y);
      if (v > 0.6) this.vote = Math.min(20, this.vote + 1);
      else if (v < 0.3) this.vote = Math.max(-20, this.vote - 1);
    }
    if (this.vote <= -12) {
      this.invert = !this.invert;
      this.vote = 0;
      for (let i = 0; i < this.buf.length; i++) this.buf[i] = 1 - this.buf[i];
      this.#render();
      console.info('[mask] arah mask dibalik otomatis, invert =', this.invert);
    }
  }
}
