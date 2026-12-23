window.Game = window.Game || {};

(() => {
  const G = window.Game;

  G.ASSET_BASE = 'assets/';

  G.ASSETS = {
    cardBack: 'cards/back.png',
    cards: {
      KERNEL_PANIC: 'cards/kernel_panic.png',
      DEFUSE: 'cards/patch.png',
      SKIP: 'cards/continue.png',
      ATTACK: 'cards/ddos.png',
      PEEK: 'cards/git_log.png',
      SHUFFLE: 'cards/rehash.png',
      FAVOR: 'cards/pull_request.png',
      NOPE: 'cards/firewall.png',
      BUG: 'cards/bug.png',
      COOKIE: 'cards/cookie.png',
      PHISHING: 'cards/phishing.png',
      SPAM: 'cards/spam.png',
      SUDO: 'cards/sudo.png',
      FORK_BOMB: 'cards/stack_overflow.png',
      ROLLBACK: 'cards/system_rollback.png',
      GARBAGE: 'cards/garbage_collector.png',
      TORVALDS: 'cards/torvalds.png',
      TURING: 'cards/turing.png',
    },
    ui: {
      win: 'ui/win.png',
      lose: 'ui/lose.png',
      audioOn: 'ui/icon-audio-on.svg',
      audioOff: 'ui/icon-audio-off.svg',
    },
    audio: {
      lobby: 'audio/lobby.mp3',
      game: 'audio/game.mp3',
    },
  };

  G.CARD_TYPES = {
    KERNEL_PANIC: { name: 'KERNEL PANIC', desc: 'Meledak saat ditarik. Kalau tidak punya Patch, kamu kalah.', category: 'danger' },
    DEFUSE: { name: 'PATCH', desc: 'Saat menarik Kernel Panic, mainkan Patch untuk mengembalikannya diam-diam ke posisi mana pun di dek.', category: 'defuse' },
    SKIP: { name: 'CONTINUE', desc: 'Akhiri 1 giliran tanpa menarik kartu.', category: 'action' },
    ATTACK: { name: 'DDOS', desc: 'Akhiri giliran tanpa menarik. Lawan berikutnya mendapat 2 giliran; DDOS dapat ditumpuk.', category: 'action' },
    PEEK: { name: 'GIT LOG', desc: 'Lihat 3 kartu teratas dek secara rahasia, lalu kembalikan dengan urutan yang sama.', category: 'action' },
    SHUFFLE: { name: 'REHASH', desc: 'Kocok ulang seluruh dek.', category: 'action' },
    FAVOR: { name: 'PULL REQUEST', desc: 'Pilih 1 lawan. Lawan memilih 1 kartu dari tangannya untuk diberikan kepadamu.', category: 'action' },
    NOPE: { name: 'FIREWALL', desc: 'Batalkan aksi pemain, termasuk Firewall lain. Tidak bisa membatalkan Kernel Panic atau Patch.', category: 'nope' },
    BUG: { name: 'BUG', desc: 'Kombo 2 kartu sama: pilih 1 kartu tertutup dari lawan tanpa melihat isinya.', category: 'combo' },
    COOKIE: { name: 'COOKIE', desc: 'Kombo 2 kartu sama: pilih 1 kartu tertutup dari lawan tanpa melihat isinya.', category: 'combo' },
    PHISHING: { name: 'PHISHING', desc: 'Kombo 2 kartu sama: pilih 1 kartu tertutup dari lawan tanpa melihat isinya.', category: 'combo' },
    SPAM: { name: 'SPAM', desc: 'Kombo 2 kartu sama: pilih 1 kartu tertutup dari lawan tanpa melihat isinya.', category: 'combo' },
    SUDO: { name: 'SUDO', desc: 'Pilih 1 lawan dan ambil 1 kartu pilihannya secara paksa. Kebal terhadap Firewall.', category: 'action' },
    FORK_BOMB: { name: 'STACK OVERFLOW', desc: 'Akhiri giliran. Lawan berikutnya wajib menarik 2 kartu tanpa bisa memainkan kartu Action, kecuali TORVALDS dan TURING.', category: 'action' },
    ROLLBACK: { name: 'SYSTEM ROLLBACK', desc: 'Batalkan efek kartu terakhir yang dimainkan dan kembalikan kartu tersebut ke posisi teratas dek.', category: 'nope' },
    GARBAGE: { name: 'GARBAGE COLLECTOR', desc: 'Ambil 1 kartu Action dari tumpukan buangan (discard pile) ke tanganmu, lalu kocok dek.', category: 'action' },
    TORVALDS: { name: 'TORVALDS', desc: 'Buka terminal dan jalankan perintah efek kartu apa pun, kecuali Kernel Panic. Tidak bisa dikunci oleh Stack Overflow. Bisa dipakai sebagai reaksi Patch, Firewall, atau Rollback.', category: 'action' },
    TURING: { name: 'TURING', desc: 'Pilih environment yang langsung aktif dan mulai ulang hitung mundurnya. Tidak bisa dikunci oleh Stack Overflow. Hanya TORVALDS yang dapat membatalkannya.', category: 'action' },
  };

  G.ENV_CYCLE_TURNS = 8;
  G.NORMAL_CYCLE_TURNS = 4;
  G.ENVIRONMENTS = {
    NORMAL: {
      id: 'NORMAL',
      name: 'NORMAL',
      shortDesc: 'Aturan dasar aktif; environment berikutnya belum muncul.',
      desc: 'Permainan berjalan dengan aturan dasar tanpa efek environment khusus.',
      themeClass: 'is-normal',
      dotColor: 'bg-cyan-400',
      textColor: 'text-cyan-300',
    },
    ROUND_ROBIN: {
      id: 'ROUND_ROBIN',
      name: 'ROUND ROBIN',
      shortDesc: 'Batas waktu 5 detik per giliran (auto-draw jika habis).',
      desc: 'Setiap pemain hanya punya 5 detik untuk bertindak. Jika waktu habis, sistem otomatis menarik 1 kartu dari dek.',
      themeClass: 'is-rr',
      dotColor: 'bg-amber-400',
      textColor: 'text-amber-300',
    },
    PRIORITY: {
      id: 'PRIORITY',
      name: 'PRIORITY SCHEDULING',
      shortDesc: 'Kartu paling sedikit jalan lebih dulu setiap putaran.',
      desc: 'Di awal setiap putaran baru, urutan giliran diurutkan berdasarkan jumlah kartu paling sedikit di tangan. Kartu SUDO memotong antrean ke paling depan.',
      themeClass: 'is-priority',
      dotColor: 'bg-sky-400',
      textColor: 'text-sky-300',
    },
    FIFO: {
      id: 'FIFO',
      name: 'FIFO / QUEUE',
      shortDesc: 'Hanya boleh mainkan kartu Action/Combo terlama (paling kiri).',
      desc: 'Antrean ketat! Kamu hanya boleh memainkan kartu Action atau Combo terlama (paling kiri) di tangan. Patch, Firewall, Rollback & Tarik Kartu tetap bebas.',
      themeClass: 'is-fifo',
      dotColor: 'bg-purple-400',
      textColor: 'text-purple-300',
    },
    MEMORY_LEAK: {
      id: 'MEMORY_LEAK',
      name: 'MEMORY LEAK',
      shortDesc: 'Tiap selesai 1 putaran, semua pemain menarik 1 kartu ekstra.',
      desc: 'Setiap kali 1 putaran penuh selesai, seluruh pemain yang masih hidup otomatis menarik 1 kartu tambahan secara berurutan.',
      themeClass: 'is-leak',
      dotColor: 'bg-rose-400',
      textColor: 'text-rose-300',
    },
    ZOMBIE: {
      id: 'ZOMBIE',
      name: 'ZOMBIE PROCESS',
      shortDesc: 'Tarik kartu dari dek juga membangkitkan 1 kartu acak dari discard pile.',
      desc: 'Setiap kali pemain menarik kartu, 1 kartu acak non-Kernel Panic dari discard pile ikut bangkit ke tangan.',
      themeClass: 'is-zombie',
      dotColor: 'bg-emerald-400',
      textColor: 'text-emerald-300',
    },
    DEADLOCK: {
      id: 'DEADLOCK',
      name: 'DEADLOCK',
      shortDesc: 'Kartu target, serangan, dan kombo terkunci sementara.',
      desc: 'Pull Request, SUDO, DDOS, Stack Overflow, dan semua kartu kombo tidak dapat dimainkan.',
      themeClass: 'is-deadlock',
      dotColor: 'bg-orange-400',
      textColor: 'text-orange-300',
    },
    RACE_CONDITION: {
      id: 'RACE_CONDITION',
      name: 'RACE CONDITION',
      shortDesc: 'Efek kartu Action berpeluang 50% tertukar dengan Action teratas di discard.',
      desc: 'Saat kartu Action dimainkan, ada peluang 50% efeknya tertukar dengan kartu Action teratas di discard pile.',
      themeClass: 'is-race',
      dotColor: 'bg-yellow-400',
      textColor: 'text-yellow-300',
    },
  };

  G.COMBO_ANY_PAIR = false;
  G.isComboType = (type) =>
    type !== 'KERNEL_PANIC' &&
    (G.COMBO_ANY_PAIR || (G.CARD_TYPES[type] && G.CARD_TYPES[type].category === 'combo'));

  G.BOT_PROFILES = [
    { name: 'AI Alpha',  avatar: 'ui/bot-alpha.svg' },
    { name: 'AI Kernel', avatar: 'ui/bot-kernel.svg' },
    { name: 'AI Byte', avatar: 'ui/bot-byte.svg' },
  ];

  G.normalizePlayerName = (name) => String(name || '').trim().replace(/\s+/g, ' ').slice(0, 18);
  G.isValidPlayerName = (name) => !!G.normalizePlayerName(name);

  const storedName = G.normalizePlayerName(localStorage.getItem('ie_player_name') || '');
  G.runtime = {
    selectedBotCount: 2,
    playerName: G.normalizePlayerName(storedName) || '',
    playerAvatar: localStorage.getItem('ie_player_avatar') || '',
    uidCounter: 1,
    gameToken: 0,
    state: null,
    nopeTimerId: null,
    kpTimerId: null,
    rrTimerId: null,
    playerFx: {},
    knownHandUids: new Set(),
    lastTurnPlayerId: null,
    lastEnvId: null,
    dragCardUid: null,
    mode: 'local',
    myPlayerId: 0,
    net: null,
  };

  class Aborted extends Error {}
  G.Aborted = Aborted;

  G.$ = (id) => document.getElementById(id);

  G.assetUrl = (path) => G.ASSET_BASE + path;

  G.makeCard = (typeId) => ({ uid: G.runtime.uidCounter++, type: typeId });

  G.shuffleArray = (arr) => {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  };

  G.delay = (ms) => {
    const token = G.runtime.gameToken;
    return new Promise((resolve, reject) => {
      setTimeout(() => (token === G.runtime.gameToken ? resolve() : reject(new Aborted())), ms);
    });
  };

  G.run = (fn) => {
    const state = G.runtime.state;
    const wasBusy = state?.busy;
    return Promise.resolve()
      .then(fn)
      .catch((e) => {
        if (e instanceof Aborted) return;
        console.error(e);
        if (state && !wasBusy && G.runtime.state === state && !state.gameOver && state.busy) {
          state.busy = false;
          if (Array.isArray(state.selectedCardUids)) state.selectedCardUids = [];
          try {
            G.renderAll?.();
          } catch (renderError) {
            console.error(renderError);
          }
        }
      });
  };
})();