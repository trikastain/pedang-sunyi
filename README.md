# Pedang Sunyi — Arena Wuxia

Game aksi side-view singkat bergaya wuxia, dibuat dengan HTML5 Canvas. Tujuannya sederhana: bertahan dari gelombang penyerang, memutuskan ketika menyerang, dan menaikkan skor.

## Jalankan

Butuh Python 3 (atau server statik apa pun):

```bash
cd wuxia-game
python3 -m http.server 8123
```

Buka <http://localhost:8123>.

Tidak ada build, install, atau dependency — semua berjalan di browser.

## Kendali

| Tombol | Aksi |
| --- | --- |
| A / D atau ← → | bergerak |
| W / Spasi / ↑ | lompat |
| J atau K | serang |
| P / Esc | pause |
| M | bunyi on/off |
| R | ulang |

## Fitur

- Gelombang makin sulit: lebih banyak musuh, lebih cepat, dan Brute (bertambah tinggi/paku) mulai di gelombang 3.
- Skor: 100 + 15 per gelombang untuk setiap musuh yang dikhabarkan.
- Best score tersimpan di browser (`localStorage`).
- Partikel ledakan, layar bergetar saat kena serangan, hit-flash, dan lompatan.
- SFX belati/hit/kill/terluka + musik loop, dengan tombol bunyi (M).
- Layar judul, pause, dan game-over.

## Struktur

```
index.html      markup dan canvas
style.css       tata letak halaman
game.js         logika, rendering, audio, gelombang
assets/bg.jpg   latar fotografis
assets/audio/   swing.mp3, hit.mp3, kill.mp3, hurt.mp3, music.mp3
```

## Aset

- Latar: Wikimedia Commons (publik domain / CC0).
- SFX dan musik: OpenGameArt (CC0 / CC-BY).

Atribusi juga ditampilkan di layar judul: "Asset: OpenGameArt (CC0/CC-BY) dan Wikimedia Commons (CC0/PD)". Kalau mengganti aset, perbarui atribusi sesuai lisensinya.

## Catatan tentang Unity

Game ini diimplementasikan sebagai HTML5 Canvas agar dapat dibuka langsung sebagai hasil "html" tanpa Unity Editor atau proses build WebGL. Kalau Anda membutuhkan project Unity asli (skrip C#) yang dapat dibuka di Unity dan di-build ke WebGL, itu bisa dibuat terpisah — tinggal bilang.
