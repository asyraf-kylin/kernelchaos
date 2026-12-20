# Rencana Pengembangan Mode Online (P2P) — Kernel Chaos

## 1. Tujuan & Arsitektur

Menambahkan mode **Multiplayer Online (2–4 pemain)** ke game kartu **Kernel Chaos** tanpa perlu membuat/menyewa server backend sendiri.

* **Teknologi:** PeerJS (WebRTC DataChannel) via CDN.
* **Model Jaringan:** **Host-Authoritative** (semua logika permainan, dek, dan validasi giliran berjalan di browser **Host**).
* **Keamanan Anti-Intip:** Host **hanya mengirim data tangan milik masing-masing Guest** (`hand` pemain tersebut saja). Data dek dan kartu lawan tidak pernah dikirim utuh ke client.

### Kompatibilitas Deployment & Jaringan
* **Cocok untuk Vercel / Hosting Statis:** Tidak memerlukan backend Node.js atau WebSocket persistent (`Socket.io`). Cukup *push* file HTML/CSS/JS ke repository dan Vercel akan otomatis re-deploy dengan SSL/HTTPS yang sudah memenuhi syarat WebRTC.
* **Mendukung Beda Jaringan / Beda Kota:** Tidak harus berada di satu WiFi/LAN. Browser akan saling terhubung lewat *signaling server* publik gratis milik PeerJS menggunakan Room Code, lalu bertukar data langsung *peer-to-peer* lewat internet.
* **Catatan Firewall:** WiFi rumah dan data seluler (4G/5G) umumnya langsung lancar. Beberapa jaringan kampus/kantor dengan *firewall* ketat (Symmetric NAT) mungkin memblokir koneksi langsung WebRTC.

---

## 2. Perubahan Struktur File

```text
folder-game/
├── index.html          # Tambah CDN PeerJS, modal Lobby Online, & script js/net.js
├── css/styles.css      # Styling kecil untuk room code & daftar pemain di lobby online
└── js/
    ├── constants.js    # Tetap (tidak perlu diubah)
    ├── ui.js           # Penyesuaian kecil agar render menerima state dari Host/P2P
    ├── game.js         # Pisahkan aksi pemain menjadi dispatcher (lokal vs kirim ke Host)
    └── net.js          # [BARU] Modul koneksi PeerJS, Host/Guest handler, & sync state
```

---

## 3. Alur Pengguna (UI/UX)

1. Pemain klik tombol **Multiplayer** (`#btn-mode-online`) di lobby.
2. Muncul modal **Mode Online** dengan 2 pilihan:
   * **Buat Room (Host):**
     * Membuat Peer ID acak dengan prefix pendek, misal `KC-XXXX` (4 karakter alfanumerik).
     * Menampilkan Kode Room + tombol salin.
     * Menampilkan daftar pemain yang sudah bergabung.
     * Tombol **Mulai Game** aktif jika minimal ada 2 pemain.
   * **Gabung Room (Guest):**
     * Input Kode Room (`KC-XXXX`).
     * Tombol **Gabung** → mengirim nama & avatar pemain ke Host.
     * Menunggu sampai Host menekan **Mulai Game**.

---

## 4. Protokol Pesan (JSON)

### A. Guest → Host (Aksi Pemain)

| `type` | Payload | Keterangan |
| :--- | :--- | :--- |
| `JOIN` | `{ name, avatarUrl }` | Guest mendaftar ke lobby Host |
| `PLAY_CARD` | `{ uid, targetId? }` | Guest memainkan kartu aksi |
| `PLAY_COMBO` | `{ cardType, targetId }` | Guest memainkan pasangan kombo 2 kartu |
| `DRAW_CARD` | `{}` | Guest menarik kartu dari dek |
| `DEFUSE_DECISION` | `{ useDefuse: boolean }` | Pilihan saat terkena Kernel Panic |
| `DEFUSE_INSERT` | `{ index: number }` | Posisi penyisipan kembali Kernel Panic |
| `NOPE_DECISION` | `{ useNope: boolean }` | Respons jendela 3 detik Firewall / Nope |
| `FAVOR_GIVE` | `{ uid }` | Kartu yang diberikan Guest saat diminta Pull Request |

### B. Host → Guest (Update & Prompt)

| `type` | Payload | Keterangan |
| :--- | :--- | :--- |
| `LOBBY_UPDATE` | `{ roomCode, players[] }` | Daftar pemain yang masuk room |
| `STATE_SYNC` | `{ yourId, deckCount, discardTop, kpInDeck, currentPlayerId, playersSummary[], yourHand[] }` | State terfilter (hanya tangan Guest yang bersangkutan) |
| `PROMPT` | `{ promptType, meta }` | Meminta modal interaksi di sisi Guest (`NOPE`, `DEFUSE`, `DEFUSE_INSERT`, `FAVOR_GIVE`, `PEEK_TOP3`, `STEAL_PICK`) |
| `FX_EVENT` | `{ fxType, actorId, targetId }` | Memicu animasi kartu/efek di layar Guest |
| `GAME_OVER` | `{ winnerId, winnerName }` | Menampilkan layar selesai |

---

## 5. Aturan Teknis Penting

* **Penanganan `yourHand`:** Di sisi Host, buat fungsi `buildClientState(forPlayerId)` yang menghapus `hand` asli pemain lain dan menggantinya dengan `handCount` (angka saja).
* **Penanganan Jendela `NOPE`:** Saat kartu aksi dimainkan, Host mengirim `PROMPT: NOPE` secara paralel ke semua pemain lain yang punya kartu `NOPE` dan menunggu maksimal **3 detik**.
* **Pemutusan Koneksi (`disconnect`):**
  * Jika **Guest** terputus di tengah game → tandai sebagai offline/tereliminasi atau digantikan AI (*fallback* opsional).
  * Jika **Host** terputus → tampilkan notifikasi bahwa Host menutup room dan kembalikan Guest ke Lobby.
* **CDN PeerJS di `index.html`:**

  ```html
  <script src="https://unpkg.com/peerjs@1.5.4/dist/peerjs.min.js"></script>
  ```

---

## 6. Tahapan Implementasi (Checklist)

- [ ] Tambah CDN PeerJS & ganti modal `coming-soon` di `index.html` menjadi modal Lobby Online (Host/Join).
- [ ] Buat `js/net.js` untuk `createRoom()`, `joinRoom(code)`, `broadcast()`, dan `sendTo(playerId, data)`.
- [ ] Buat fungsi `buildClientState(playerId)` di `game.js` untuk menyembunyikan kartu lawan.
- [ ] Hubungkan aksi klik/drag kartu dan tombol tarik dek di mode online agar mengirim JSON ke Host alih-alih mengubah state lokal langsung.
- [x] Implementasikan `PROMPT` untuk interaksi asinkron (`DEFUSE`, `FAVOR_GIVE`, `PEEK`, dan `NOPE`).
- [ ] Uji coba di 2 tab browser / 2 perangkat berbeda jaringan (misal WiFi vs data seluler).