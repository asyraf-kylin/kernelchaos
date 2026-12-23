# Panduan Asset Story & Audio (Kernel Chaos)

Dokumen ini untuk menyiapkan aset **intro story (2 karakter dialog)** dan **musik**.
Cocok untuk dilempar ke AI image generator / AI assistant lain.

Catatan: dialog pembuka saat ini sudah dinonaktifkan dan tidak muncul di game. Bagian story di bawah disimpan sebagai panduan aset jika fitur intro dipakai lagi nanti.

---

## 1) Aset Story Intro (saat ini tidak aktif)

Saat web dibuka/refresh, akan muncul overlay dialog 2 karakter sebelum masuk lobby.
Aset saat ini memakai placeholder:
- `assets/story/char1.svg`
- `assets/story/char2.svg`

Ganti dengan gambar final (nama file sama) agar otomatis kepakai.

### Spesifikasi gambar karakter (DISARANKAN)

**Tipe:** Half-body / bust (setengah badan), transparan, cocok untuk dialog visual novel ringan.

- **Resolusi utama (disarankan):** `1200 x 1500 px` (portrait 4:5)
- **Minimum aman:** `1000 x 1250 px`
- **Alternatif full-body:** `1200 x 1800 px` (opsional, tapi biasanya kebesaran untuk dialog)
- **Format:** `PNG` transparan (utama) / `WebP` transparan (opsional)
- **DPI:** 72–144 (tidak terlalu penting untuk web, yang penting dimensi pixel)
- **Background:** transparan (wajib)
- **Safe area:** sisakan margin atas 80–120 px dan samping 80 px (jangan mepet)

### Kenapa 1200x1500?
- Cukup tajam untuk tampilan desktop (tinggi render ~55–75vh).
- Masih aman untuk HP (browser akan mengecilkan).
- Tidak terlalu berat dibanding 2K/4K.

### Konsistensi antar 2 karakter (penting)
Gunakan kanvas sama untuk kedua karakter:
- Ukuran sama: `1200 x 1500 px`
- Posisi kepala/mata sejajar
- Skala tubuh mirip
- Arah cahaya konsisten
- Gaya gambar konsisten (line art / shading / palet)

### Penamaan file
Simpan di folder: `assets/story/`

**Minimal (yang dipakai sekarang):**
- `char1.png`  → karakter kiri (Daemon / karakter penjaga sistem)
- `char2.png`  → karakter kanan (GLITCH / karakter "ancaman")

**Jika mau ekspresi (opsional, untuk pengembangan):**
- `char1-neutral.png`
- `char1-talk.png`
- `char1-alert.png`
- `char2-neutral.png`
- `char2-talk.png`
- `char2-smirk.png`

> Saat ini kode memakai 1 gambar per karakter (`char1` & `char2`). Kalau kamu kirim versi ekspresi, nanti bisa dihubungkan ke dialog.

### Role / karakter (sesuai cerita saat ini)
- **Char 1 (kiri) — Daemon**
  - Persona: penjaga sistem, tenang, teknis, membantu pemain
  - Warna aksen: cyan/teal
- **Char 2 (kanan) — GLITCH**
  - Persona: antagonis, mengganggu, percaya diri, provokatif
  - Warna aksen: merah/rose

### Prompt siap pakai (untuk AI image generator)

> Sesuaikan style dengan art direction project kamu. Prompt di bawah dibuat netral-aman (tanpa IP).

#### Char 1 (Daemon) — PNG transparan
```text
Original character, half-body portrait of a calm system administrator in a futuristic cyber interface world, friendly but focused expression, short cyan-accented hair, lightweight tech jacket with subtle cyan glowing details, clean silhouette, standing pose for visual novel dialogue, transparent background, centered composition, high detail, sharp edges, consistent lighting, game character art, 4:5 portrait
```

#### Char 2 (GLITCH) — PNG transparan
```text
Original character, half-body portrait of a mischievous glitch antagonist in a futuristic cyber world, confident smirk, magenta/rose-accented hair, dark tech outfit with subtle red glitch accents, expressive but readable silhouette, standing pose for visual novel dialogue, transparent background, centered composition, high detail, sharp edges, consistent lighting, game character art, 4:5 portrait
```

#### Negative prompt (opsional)
```text
background, scenery, crowded scene, text, logo, watermark, blurry, low-res, cropped head, cropped hands badly, extra limbs, messy outline
```

### Catatan integrasi (penting)
- Kalau kamu pakai PNG, **ubah path di** `js/constants.js`:
  - `G.ASSETS.story.char1 = 'story/char1.png'`
  - `G.ASSETS.story.char2 = 'story/char2.png'`
- Atau cukup ganti file dan sesuaikan nama/path yang sama.
- Ukuran kanvas harus sama agar posisi dialog tidak loncat.

---

## 2) Musik / Audio (Lobby + In-Game)

Efek suara kartu dan kejadian game dibuat langsung oleh Web Audio API, jadi tidak membutuhkan file aset tambahan. Gerakan kartu memakai bunyi flick, gesek, dan kocok; setiap skill menambahkan efeknya sendiri. Kernel Panic punya efek ledakan berlapis. Menu lobby dan pengaturan juga punya bunyi hover/pilih. Semua efek mengikuti tombol **Audio** di lobby dan saat game.
Level efek suara dibuat lebih menonjol dari musik latar, dengan kompresor untuk menahan puncak volume.

Musik latar memakai sistem audio yang sama, tetapi **file musiknya belum diisi**. Kamu tinggal taruh file di folder:

- `assets/audio/lobby.ogg` (musik lobby/menu)
- `assets/audio/game.ogg` (musik saat permainan)

Format yang disarankan:
- **Utama:** `.ogg` (ringan, bagus untuk web loop)
- **Alternatif:** `.mp3` (lebih umum, tapi pastikan loop halus)

Kalau pakai `.mp3`, ubah path di `js/constants.js`:
```js
audio: {
  lobby: 'audio/lobby.mp3',
  game: 'audio/game.mp3',
}
```

### Rekomendasi mood
- **Lobby:** tenang, misterius, synth ambient, pulse ringan (tidak mengganggu)
- **Game:** lebih tegang/aktif, tempo sedang, loop halus, tetap tidak terlalu ramai

### Rekomendasi judul lagu (royalty-free, cocok tema)

> Tetap cek lisensi sebelum publish. Untuk Kevin MacLeod umumnya perlu atribusi (CC BY).

**Lobby (tenang / ambient):**
- **"Cipher" — Kevin MacLeod** (Incompetech) — nuansa misterius/teknologi, pas untuk menu.
- Alternatif: **"The Lift" — Kevin MacLeod** (lebih ringan/ambient).

**In-game (tegang / fokus):**
- **"Volatile Reaction" — Kevin MacLeod** (Incompetech) — tegang, cocok saat permainan berjalan.
- Alternatif: **"Mechanolith" — Kevin MacLeod** (drive elektronik, lebih intens).

### Saran sumber musik no-copyright / royalty-free (aman dipakai)

1. **Pixabay Music** (https://pixabay.com/music/)
   - Banyak track royalty-free untuk project web/game
   - Cari keyword: `cyberpunk ambient`, `synthwave menu`, `tension loop`, `dark electronic game`

2. **OpenGameArt.org** (https://opengameart.org/)
   - Banyak aset musik game (CC0 / CC-BY / GPL, cek per aset)
   - Cari keyword: `menu music`, `cyber`, `sci-fi loop`, `puzzle tension`

3. **FreePD / CC0 Music** (https://freepd.com/)
   - Musik domain publik (CC0)

4. **Kevin MacLeod (Incompetech)** (https://incompetech.com/music/)
   - Royalty-free dengan atribusi (umumnya CC BY)

### Contoh keyword pencarian (biar cepat cocok tema)
- Lobby: `cyber ambient menu loop`, `dark synth ambient`, `terminal ambient`, `sci-fi lobby`
- Game: `cyber tension loop`, `synthwave action light`, `tech suspense loop`, `hacker game background`

### Catatan teknis audio di project ini
- Musik tidak dipaksa autoplay (browser sering blokir). Musik mulai setelah interaksi user (klik tombol/overlay).
- Saat berpindah antara lobby dan game, lagu sebelumnya dijeda dan dilanjutkan dari posisi terakhir saat kembali.
- Toggle audio tersedia (lobby & in-game), dan preferensi disimpan di `localStorage`.
- Kalau file audio belum ada, game tetap jalan normal (tidak error fatal).

---

## 3) Checklist cepat setelah ganti aset

- [ ] `assets/story/char1.png` / `.svg` tampil di intro (kiri)
- [ ] `assets/story/char2.png` / `.svg` tampil di intro (kanan)
- [ ] Ukuran kanvas kedua karakter sama (mis. 1200x1500)
- [ ] `assets/audio/lobby.ogg` bisa diputar di lobby
- [ ] `assets/audio/game.ogg` bisa diputar saat mulai game
- [ ] Toggle audio mengaktifkan/nonaktifkan musik dan efek suara
- [ ] Jika intro diaktifkan kembali, story muncul saat refresh/masuk web
