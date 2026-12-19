# Panduan Kustomisasi (Kernel Chaos)

## 1) Ganti nama & gambar AI
Edit file: `js/constants.js`

Cari bagian `G.BOT_PROFILES`:

```js
G.BOT_PROFILES = [
  { name: 'AI Alpha', avatar: 'ui/bot-alpha.svg' },
  { name: 'AI Kernel', avatar: 'ui/bot-kernel.svg' },
  { name: 'AI Daemon', avatar: 'ui/bot-daemon.svg' },
];
```

- `name`: nama AI yang tampil di game.
- `avatar`: path gambar relatif dari folder `assets/`.

Contoh:
```js
{ name: 'Raka', avatar: 'ui/raka.png' }
```

Lalu taruh file gambarnya di:
`assets/ui/raka.png`

Catatan:
- Maksimal AI yang dipakai saat ini 3 (sesuai pilihan 1-3 AI).
- Kalau `avatar` dikosongkan (`''`), AI akan pakai inisial nama.
- Disarankan pakai file lokal di folder `assets/`.

## 2) Ganti nama & foto profil pemain (dari lobby)
Di layar lobby (sebelum mulai):
- Isi **Nama pemain**.
- Klik **Pilih gambar dari penyimpanan** untuk memilih foto dari device.

Nama/foto pemain disimpan di browser (`localStorage`) untuk sesi berikutnya.

## 3) Ganti gambar kartu / aset
Semua path aset ada di `js/constants.js` bagian `G.ASSETS`.

Contoh penting:
- Back kartu: `assets/cards/back.png`
- Kartu: `assets/cards/*.png`
- UI menang/kalah: `assets/ui/win.png`, `assets/ui/lose.png`

Ganti filenya dengan nama yang sama, atau ubah path di `G.ASSETS`.

## 4) Mode Online
Tombol **Online** di lobby saat ini menampilkan popup **Coming Soon** (belum multiplayer).

## 5) Uji cepat setelah edit
1. Buka `index.html` di browser.
2. Cek lobby: nama/foto pemain bisa dipilih.
3. Mulai game: nama/foto muncul di portrait pemain.
4. AI tampil sesuai `G.BOT_PROFILES`.
5. Coba drag kartu aksi ke tengah, drag FAVOR/kombo ke AI.
