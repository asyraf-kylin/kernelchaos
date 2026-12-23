# Panduan Permainan Kernel Chaos

Dokumen ini menjelaskan aturan permainan yang diterapkan saat ini dan dapat dijadikan bahan untuk membuat panduan pemain baru.

## Tujuan permainan

Bertahanlah selama mungkin. Pemain yang menarik **KERNEL PANIC** akan tereliminasi jika tidak dapat menggunakan **PATCH**. Pemain terakhir yang masih bertahan memenangkan permainan.

## Alur dasar

Pada giliranmu, mainkan kartu yang memenuhi syarat atau tarik kartu dari dek. Beberapa kartu mengakhiri giliran tanpa menarik kartu, sementara kartu lain memberi efek kepada pemain berikutnya atau mengubah keadaan dek.

Jika kamu menarik **KERNEL PANIC**, gunakan **PATCH** bila memilikinya. PATCH menyelamatkanmu dan memungkinkan KERNEL PANIC dikembalikan secara diam-diam ke posisi mana pun di dek. Tanpa PATCH, kamu tereliminasi.

## Kartu

| Kartu | Efek |
| --- | --- |
| **KERNEL PANIC** | Kartu bahaya. Pemain yang menariknya tereliminasi kecuali menggunakan PATCH. |
| **PATCH** | Menyelamatkanmu dari KERNEL PANIC yang baru ditarik. Masukkan kembali KERNEL PANIC ke posisi pilihanmu di dek tanpa memperlihatkannya. |
| **CONTINUE** | Akhiri giliran tanpa menarik kartu. |
| **DDOS** | Akhiri giliran tanpa menarik kartu; pemain berikutnya mendapat dua giliran. Efek DDOS dapat ditumpuk. |
| **GIT LOG** | Lihat tiga kartu teratas dek secara rahasia, lalu kembalikan dengan urutan yang sama. |
| **REHASH** | Kocok ulang dek. |
| **PULL REQUEST** | Pilih lawan. Lawan tersebut memilih satu kartu dari tangannya dan memberikannya kepadamu. |
| **FIREWALL** | Batalkan aksi yang sedang berlangsung. FIREWALL juga dapat membatalkan FIREWALL lain. Tidak dapat membatalkan KERNEL PANIC atau PATCH. |
| **BUG**, **COOKIE**, **PHISHING**, **SPAM** | Mainkan dua kartu dengan jenis yang sama sebagai kombo. Pilih satu kartu tertutup dari lawan; isi kartu tidak terlihat saat dipilih. |
| **SUDO** | Pilih lawan dan ambil satu kartu pilihannya secara paksa. Kebal terhadap FIREWALL. |
| **STACK OVERFLOW** | Akhiri giliran. Pemain berikutnya harus menarik dua kartu tanpa memainkan kartu Action selama efek ini berlangsung, kecuali TORVALDS dan TURING yang tetap bisa dimainkan. |
| **SYSTEM ROLLBACK** | Batalkan efek kartu terakhir yang dimainkan dan kembalikan kartu itu ke posisi teratas dek. Tidak dapat membatalkan TORVALDS atau TURING. |
| **GARBAGE COLLECTOR** | Ambil satu kartu Action dari discard pile ke tanganmu, lalu kocok dek. |
| **TORVALDS** | Buka terminal untuk menjalankan efek kartu lain, mengganti environment, atau merespons dengan PATCH, FIREWALL, maupun SYSTEM ROLLBACK. Tidak dapat menjalankan KERNEL PANIC, tidak dapat dibatalkan oleh FIREWALL atau SYSTEM ROLLBACK biasa, dan tidak terkunci oleh STACK OVERFLOW. |
| **TURING** | Pilih environment yang langsung aktif dan mulai ulang hitung mundurnya. TURING mengakhiri giliran, tidak terkunci oleh STACK OVERFLOW, dan hanya TORVALDS yang dapat membatalkannya; FIREWALL dan SYSTEM ROLLBACK biasa tidak bisa. |

### Terminal TORVALDS

TORVALDS menjalankan perintah dengan efek kartu terkait. Perintah yang memerlukan lawan menerima target berupa nama pemain atau ID pemain. Contoh:

```text
continue
ddos
git-log
pull-request NamaPemain
sudo NamaPemain
steal NamaPemain
env zombie-process
```

`steal` menjalankan kombo pencurian kartu. Nama environment dapat ditulis setelah `env`, misalnya `env round-robin`. Saat digunakan sebagai respons terhadap KERNEL PANIC atau aksi pemain, terminal juga dapat menjalankan `patch`, `firewall`, atau `rollback` sesuai konteks responsnya.

## Environment

Environment aktif mengubah aturan untuk sementara. **NORMAL** memiliki hitung mundur 4 giliran; environment khusus memiliki hitung mundur 8 giliran. TURING atau perintah environment TORVALDS dapat langsung mengganti environment dan mengatur ulang hitung mundurnya.

| Environment | Warna UI | Aturan |
| --- | --- | --- |
| **NORMAL** | 🩵 Cyan (`#22D3EE`) | Aturan dasar tanpa efek environment khusus. |
| **ROUND ROBIN** | 🟠 Amber (`#FBBF24`) | Setiap pemain memiliki 5 detik untuk bertindak. Jika waktunya habis, sistem otomatis menarik satu kartu untuk pemain tersebut. |
| **PRIORITY SCHEDULING** | 🔵 Biru langit (`#38BDF8`) | Pada awal putaran baru, urutan pemain ditentukan berdasarkan jumlah kartu di tangan: pemain dengan kartu paling sedikit mendapat giliran lebih dulu. SUDO dapat memotong antrean ke posisi terdepan. |
| **FIFO / QUEUE** | 🟣 Ungu (`#C084FC`) | Hanya kartu Action atau Combo paling lama (paling kiri dalam antrean tangan) yang boleh dimainkan. PATCH, FIREWALL, SYSTEM ROLLBACK, dan menarik kartu tetap bebas. |
| **MEMORY LEAK** | 🩷 Rose (`#FB7185`) | Setelah satu putaran penuh selesai, semua pemain yang masih hidup menarik satu kartu tambahan secara berurutan. |
| **ZOMBIE PROCESS** | 🟢 Emerald (`#34D399`) | Setiap kali pemain menarik kartu, satu kartu acak selain KERNEL PANIC dari discard pile ikut kembali ke tangannya, jika tersedia. |
| **DEADLOCK** | 🟠 Oranye (`#F97316`) | PULL REQUEST, SUDO, DDOS, STACK OVERFLOW, dan semua kartu Combo terkunci selama environment ini aktif. |
| **RACE CONDITION** | 🟡 Kuning (`#FACC15`) | Saat kartu Action dimainkan, ada peluang 50% efeknya tertukar dengan efek kartu Action teratas di discard pile. |

## Respons dan pembatalan

- FIREWALL dapat membatalkan aksi yang sedang berlangsung, dan dapat dibalas oleh FIREWALL lain.
- SUDO kebal terhadap FIREWALL.
- KERNEL PANIC dan PATCH tidak dapat dibatalkan oleh FIREWALL.
- SYSTEM ROLLBACK membatalkan efek kartu terakhir dan mengembalikan kartu itu ke atas dek, kecuali TORVALDS dan TURING.
- TORVALDS tidak dapat dibatalkan oleh FIREWALL atau SYSTEM ROLLBACK biasa.
- TURING hanya dapat dibatalkan oleh TORVALDS.

## Mode permainan

Game menyediakan mode melawan 1–3 AI dan multiplayer 2–4 pemain. Dalam multiplayer, pemain membuat atau bergabung ke room menggunakan kode room; host harus tetap terhubung selama permainan berlangsung.
