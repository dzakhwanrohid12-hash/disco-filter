# 🪩 GestureFX — Filter Gestur Tangan Real-time di Browser

Filter kamera ala TikTok yang bereaksi pada **gestur tangan**, berjalan langsung di browser, **tanpa install**, bisa di laptop maupun HP.

| Gestur | Efek |
|---|---|
| 👎 Jempol ke bawah | **Thunderstorm**: hujan deras, petir bercabang, kilat, tetesan air di lensa |
| 🫶 Tangan membentuk hati | **Love**: hati mengkilap menyembur dari tangan, bokeh pink, kilau bintang |
| 🤘 Gestur metal | **Disco**: ruangan digelapkan, laser warna-warni, spotlight, bola disko berputar, equalizer LED |

✨ **Orang selalu berada di depan efek.** Laser, petir, dan hati muncul di *belakang* tubuhmu berkat segmentasi orang (person segmentation), persis seperti filter aslinya.

> 🔗 **Demo live:** `https://<username>.github.io/gesture-disco-filter/` (ganti dengan link GitHub Pages kamu)

---

## 🚀 Cara Pakai

1. Buka link demo di Chrome / Edge / Safari (HP atau laptop).
2. Klik **Nyalakan Kamera**, lalu izinkan akses kamera.
3. Tunggu status di kiri atas berubah menjadi **LIVE**.
4. Lakukan gestur dan tahan ±0,2 detik. Cincin pada tombol di bawah menunjukkan progres gestur.

**Tips agar deteksi akurat**
- Pastikan tangan terlihat jelas dan pencahayaan cukup terang.
- 🤘 Telunjuk dan kelingking lurus, jari tengah dan jari manis ditekuk. 🤟 (dengan jempol keluar) juga terhitung.
- 🫶 Pertemukan ujung jari kedua tangan di atas dan kedua jempol di bawah.
- 👎 Kepalkan tangan dengan jempol mengarah lurus ke bawah.

### Shortcut keyboard

| Tombol | Fungsi |
|---|---|
| `1` / `2` / `3` | Paksa efek Petir / Love / Disko (untuk demo tanpa gestur) |
| `0` / `Esc` | Matikan efek |
| `H` | Tampilkan kerangka tangan |
| `Q` | Ganti kualitas (HD → SD → LITE) |
| `F` | Layar penuh |
| `M` | Lihat mask segmentasi (debug) |
| `D` | Info FPS & deteksi (debug) |

Di HP, tombol efek di bagian bawah layar juga bisa di-tap.

---

## 🌐 Upload ke GitHub & Aktifkan GitHub Pages

```bash
git init
git add .
git commit -m "GestureFX: filter gestur real-time"
git branch -M main
git remote add origin https://github.com/<username>/gesture-disco-filter.git
git push -u origin main
```

Lalu di GitHub: **Settings → Pages → Source: Deploy from a branch → Branch: `main` / root → Save**.
Dalam 1–2 menit situs aktif di `https://<username>.github.io/gesture-disco-filter/`.

> Kamera hanya bisa diakses lewat **HTTPS** atau **localhost**. GitHub Pages sudah otomatis HTTPS.

## 💻 Menjalankan di Komputer Sendiri

Jangan buka `index.html` dengan klik dua kali (`file://`), karena kamera dan modul JS tidak akan jalan. Jalankan server lokal:

```bash
# pilih salah satu
python -m http.server 8000
npx serve .
```

Lalu buka `http://localhost:8000`.

Uji logika gestur (butuh Node.js 18+):

```bash
npm test
```

---

## 🧠 Cara Kerja

```
Kamera ─┬─► MediaPipe Hand Landmarker (21 titik × 2 tangan) ─► aturan gestur ─► penstabil ─► mode efek
        └─► MediaPipe Selfie Segmenter (mask orang, 256px) ─► smoothing + blur ─┐
                                                                                │
Render tiap frame:                                                              ▼
  1. Background kamera  → diblur & digelapkan (color grading per efek)
  2. Efek belakang      → laser, spotlight, bola disko, petir, hati, bokeh
  3. ORANG              → video dipotong dengan mask  ◄── selalu di depan efek
  4. Efek depan         → tetes air di lensa, hati dari tangan, kabut tipis, strobo
  5. Vignette
```

**Kenapa ringan?**
- Segmentasi diproses di resolusi kecil (±256px), lalu diperbesar dengan smoothing sehingga tepinya halus.
- Segmentasi hanya berjalan penuh saat efek aktif, jadi hemat baterai saat idle.
- Semua partikel (hati, cahaya, tetes air) memakai sprite yang di-render sekali lalu digambar ulang.
- Blur background memakai teknik perkecil-perbesar, bukan `filter: blur()` yang berat.
- Kualitas otomatis turun ke **SD** di HP atau perangkat dengan core sedikit.

**Deteksi gestur.** Gestur dihitung dari rasio jarak pergelangan→ujung jari dibanding pergelangan→ruas tengah, sehingga tetap akurat walau tangan dimiringkan, jauh/dekat, kiri/kanan. Gestur harus tertahan ±220 ms agar efek tidak berkedip.

---

## 🗂️ Struktur Proyek

```
├── index.html
├── style.css
├── src/
│   ├── main.js            # kamera, loop render, susunan lapisan, HUD
│   ├── gestures.js        # deteksi 👎 🫶 🤘 + penstabil (tanpa DOM, bisa dites)
│   ├── segmentation.js    # olah mask orang + kalibrasi otomatis
│   ├── vision.js          # memuat MediaPipe (GPU → fallback CPU)
│   └── effects/
│       ├── common.js
│       ├── rain.js        # 👎 Thunderstorm
│       ├── hearts.js      # 🫶 Love
│       └── disco.js       # 🤘 Disco
└── tests/gestures.test.mjs
```

## 🎨 Kustomisasi

| Ingin mengubah… | Lokasi |
|---|---|
| Lama efek bertahan setelah gestur dilepas | `LINGER_MS` di `src/main.js` |
| Kepekaan gestur | `EXTENDED`, `CURLED`, dan ambang di `src/gestures.js` |
| Warna laser & tempo beat | `PALETTE` dan `BPM` di `src/effects/disco.js` |
| Jumlah hati / tetes hujan | `resize()` pada masing-masing efek |
| Menambah efek baru | Buat class dengan method `resize`, `trigger`, `update`, `gradeBackground`, `drawBack`, `gradePerson`, `drawFront`, lalu daftarkan di `effects` (`main.js`) |

Dari console browser kamu juga bisa mencoba: `gfx.forceMode('metal')`.

### Mode offline / self-host model

Secara default library dan model dimuat dari CDN (jsDelivr & Google Storage). Untuk self-host, unduh:
- `hand_landmarker.task`
- `selfie_segmenter.tflite`
- folder `wasm/` dari paket npm `@mediapipe/tasks-vision`

Simpan di repo, lalu ubah URL di `CONFIG` pada `src/vision.js`.

---

## 📱 Dukungan Browser

Chrome / Edge (desktop & Android) ✅ · Safari iOS 16.4+ ✅ · Firefox ✅ (GPU kadang jatuh ke CPU, sedikit lebih lambat)

## 🔒 Privasi

Seluruh proses (deteksi tangan & segmentasi) berjalan **di perangkat pengguna**. Tidak ada gambar atau video yang dikirim ke server.

## 📄 Lisensi & Kredit

- Kode: [MIT](LICENSE). Bebas dipakai, dimodifikasi, dan dibagikan.
- [MediaPipe](https://developers.google.com/mediapipe) oleh Google (Apache 2.0) untuk deteksi tangan & segmentasi.
- Terinspirasi dari tren filter TikTok "kau goreskan luka hati".
