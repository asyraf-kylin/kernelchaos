# Kernel Chaos

Kernel Chaos adalah game kartu bertema sistem operasi untuk browser. Pemain dapat melawan AI atau bermain bersama 1–3 teman melalui koneksi peer-to-peer.

## Fitur utama

- Mode **Vs AI** dengan 1–3 lawan.
- Multiplayer **2–4 pemain** dengan kode room.
- Mode host-authoritative: logika permainan berjalan di browser host.
- Kartu aksi, kombinasi dua kartu, Firewall (**NOPE**), dan intro cerita.
- Profil pemain, avatar lokal, efek kartu, serta musik dan efek suara.
- Tidak memerlukan backend, npm, atau proses build.

## Persyaratan

- Browser modern yang mendukung WebRTC.
- Server web statis untuk menjalankan proyek.
- Koneksi internet untuk memuat Tailwind CSS, PeerJS, dan font Google melalui CDN.

## Menjalankan proyek

Tidak ada tahap instalasi atau build. Dari direktori proyek, jalankan salah satu server web statis:

### Python 3

```bash
python3 -m http.server 8000
```

### PHP

```bash
php -S 127.0.0.1:8000
```

Buka <http://localhost:8000> di browser.

> Disarankan membuka melalui server web, bukan langsung dengan `file://`, agar semua aset dan modul dimuat dengan konsisten.

## Cara bermain

### Vs AI

1. Isi nama dan, jika perlu, pilih foto profil.
2. Pilih **Vs AI**.
3. Pilih jumlah lawan: 1, 2, atau 3.
4. Pilih **Mulai**.

### Multiplayer

1. Buka lobby dan pilih **Multiplayer**.
2. Isi nama pemain.
3. Salah satu pemain memilih **Buat Room** sebagai host.
4. Bagikan kode room kepada 1–3 pemain lain.
5. Pemain lain memilih **Join**, memasukkan kode, lalu menekan **Join**.
6. Host menekan **Mulai Game** setelah minimal 2 pemain bergabung.

Mode multiplayer menggunakan PeerJS dan WebRTC DataChannel. Tidak ada server game khusus dalam proyek ini; tab browser host harus tetap terbuka selama permainan.

Untuk mencoba permainan lintas perangkat atau jaringan, gunakan hosting statis dengan HTTPS. Firewall, NAT, atau konfigurasi jaringan tertentu dapat mengganggu koneksi peer-to-peer.

## Kartu dan aturan

- **KERNEL PANIC** mengeliminasi pemain yang menariknya tanpa **PATCH**.
- Kartu aksi mencakup **CONTINUE**, **DDOS**, **GIT LOG**, **REHASH**, **PULL REQUEST**, **SUDO**, **STACK OVERFLOW**, dan **GARBAGE COLLECTOR**.
- **FIREWALL** dan **SYSTEM ROLLBACK** dapat merespons efek tertentu; **TORVALDS** dan **TURING** memiliki aturan khusus.
- **BUG**, **COOKIE**, **PHISHING**, dan **SPAM** digunakan sebagai pasangan untuk mengambil kartu lawan secara tertutup.
- Environment mengubah aturan sementara, termasuk **ROUND ROBIN**, **FIFO / QUEUE**, dan **DEADLOCK**.

Penjelasan kartu, alur permainan, dan seluruh environment tersedia di [Panduan Permainan Kernel Chaos](PANDUAN_PERMAINAN.md).

## Teknologi

- HTML5
- CSS dan Tailwind CSS melalui CDN
- JavaScript vanilla tanpa bundler
- PeerJS dan WebRTC DataChannel
- Web Audio API untuk efek suara

## Struktur proyek

```text
.
├── assets/
│   ├── audio/       # Musik lobby dan permainan
│   ├── cards/       # Gambar kartu
│   ├── story/       # Aset intro cerita
│   └── ui/          # Logo, ikon, avatar, dan hasil pertandingan
├── css/
│   └── styles.css
├── js/
│   ├── constants.js     # Konfigurasi kartu, aset, dan profil AI
│   ├── game.js          # Aturan dan alur permainan
│   ├── online.js        # Room dan koneksi PeerJS
│   ├── tailwind-config.js
│   └── ui.js            # Tampilan dan animasi
├── index.html
├── PANDUAN_PERMAINAN.md
├── PANDUAN_KUSTOMISASI.md
├── PANDUAN_ASSET_STORY_AUDIO.md
└── README.md
```

## Kustomisasi

- Profil dan avatar AI dapat diubah pada `G.BOT_PROFILES` di [js/constants.js](js/constants.js).
- Daftar aset kartu, UI, dan audio dapat diubah pada `G.ASSETS` di [js/constants.js](js/constants.js).
- Instruksi lengkap tersedia di [PANDUAN_KUSTOMISASI.md](PANDUAN_KUSTOMISASI.md).
- Spesifikasi aset cerita dan audio tersedia di [PANDUAN_ASSET_STORY_AUDIO.md](PANDUAN_ASSET_STORY_AUDIO.md).

## Pengujian manual

Belum ada skrip build atau test otomatis. Periksa perubahan paling sedikit pada alur berikut:

1. Lobby dan penyimpanan nama/avatar.
2. Mode Vs AI dengan 1–3 lawan.
3. Pembuatan room, bergabung dengan kode, dan memulai permainan.
4. Giliran, aksi kartu, FIREWALL, kombo, dan kondisi menang/kalah.
5. Pemutusan koneksi guest serta keluarnya pemain dari room.

Untuk pengujian multiplayer lintas perangkat, gunakan HTTPS dan beberapa jaringan yang berbeda.
