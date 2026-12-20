# Kernel Chaos

Kernel Chaos adalah game kartu bertema sistem operasi yang bisa dimainkan di browser, melawan AI atau bersama teman secara online.

## Fitur

- **Vs AI:** main sendiri dengan jumlah lawan AI yang bisa diatur.
- **Multiplayer online 2–4 pemain:** host membuat room, pemain lain bergabung dengan kode.
- **Host-authoritative:** host menjalankan logika game dan membagikan state yang sudah difilter; guest hanya menerima isi tangannya sendiri.
- **Kartu aksi:** Skip, Attack, Peek, Shuffle, Favor, Nope, serta kombo Bug, Cookie, Phishing, dan Spam.
- **Profil dan tampilan:** nama pemain, avatar, efek kartu, dan audio.

## Menjalankan secara lokal

Tidak diperlukan Node.js, npm, atau proses build. Jalankan server web statis dari direktori proyek:

```bash
python3 -m http.server 8000
```

Buka <http://localhost:8000> di browser. Koneksi internet diperlukan untuk memuat PeerJS, Tailwind CSS, dan font dari CDN.

## Bermain online

1. Buka game di dua hingga empat browser/perangkat. Untuk perangkat lain, deploy ke hosting statis dengan HTTPS.
2. Masukkan nama pemain.
3. Host pilih **Multiplayer → Buat Room**, lalu bagikan kode room.
4. Pemain lain masukkan kode dan pilih **Join**.
5. Setelah semua bergabung, host pilih **Mulai Game**.

Mode online memakai PeerJS dan WebRTC peer-to-peer. Tidak ada backend game khusus di proyek ini. PeerJS membantu proses signaling; setelah terhubung, data game dikirim antar-browser. Host perlu tetap membuka tab selama permainan. Firewall atau NAT tertentu dapat menghalangi koneksi.

Pada mode online, prompt **NOPE** diberikan kepada pemain yang memenuhi syarat selama jendela respons singkat. Pemilihan kartu pada kombo remote dilakukan otomatis secara acak.

## Teknologi

- HTML, CSS, dan JavaScript tanpa bundler.
- Tailwind CSS dan PeerJS dimuat melalui CDN.
- WebRTC DataChannel untuk komunikasi multiplayer.

## Struktur proyek

```text
.
├── assets/
│   ├── audio/
│   ├── cards/
│   ├── story/
│   └── ui/
├── css/
│   └── styles.css
├── js/
│   ├── constants.js
│   ├── game.js
│   ├── online.js
│   ├── tailwind-config.js
│   └── ui.js
├── index.html
└── README.md
```

## Kustomisasi

- Profil dan avatar AI: lihat bagian `BOT_PROFILES` di [`js/constants.js`](js/constants.js).
- Panduan kustomisasi: [`PANDUAN_KUSTOMISASI.md`](PANDUAN_KUSTOMISASI.md).
- Panduan aset audio dan story: [`PANDUAN_ASSET_STORY_AUDIO.md`](PANDUAN_ASSET_STORY_AUDIO.md).
- Aturan lengkap: [`Panduan Kernel Chaos.pdf`](Panduan%20Kernel%20Chaos.pdf).

## Pengujian

Belum ada skrip build atau test otomatis. Uji mode lokal dan multiplayer langsung di browser; untuk pengujian online lintas perangkat, gunakan HTTPS dan coba jaringan yang berbeda.
