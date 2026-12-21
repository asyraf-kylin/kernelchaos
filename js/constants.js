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
    },
    ui: {
      win: 'ui/win.png',
      lose: 'ui/lose.png',
      audioOn: 'ui/icon-audio-on.svg',
      audioOff: 'ui/icon-audio-off.svg',
    },
    audio: {
      // Letakkan file musik lokal di assets/audio/ (lihat PANDUAN_ASSET_STORY_AUDIO.md)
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
        SUDO: { name: 'SUDO', desc: 'Pilih 1 lawan dan ambil 1 kartu pilihannya secara paksa. Kebal terhadap Firewall.', category: 'action'},
    FORK_BOMB: { name: 'STACK OVERFLOW', desc: 'Lawan berikutnya wajib menarik 2 kartu tanpa bisa memainkan kartu Action.', category: 'action'},
    GARBAGE: { name: 'GARBAGE COLLECTOR', desc: 'Ambil 1 kartu Action dari tumpukan buangan (discard pile) ke tanganmu, lalu kocok dek.', category: 'action'},
    ROLLBACK: { name: 'SYSTEM ROLLBACK', desc: 'Batalkan efek kartu terakhir yang dimainkan dan kembalikan kartu tersebut ke posisi teratas dek.', category: 'nope'},
    NOPE: { name: 'FIREWALL', desc: 'Batalkan aksi pemain, termasuk Firewall lain. Tidak bisa membatalkan Kernel Panic atau Patch.', category: 'nope' },
    BUG: { name: 'BUG', desc: 'Kombo 2 kartu sama: curi 1 kartu acak dari lawan (buta).', category: 'combo' },
    COOKIE: { name: 'COOKIE', desc: 'Kombo 2 kartu sama: curi 1 kartu acak dari lawan (buta).', category: 'combo' },
    PHISHING: { name: 'PHISHING', desc: 'Kombo 2 kartu sama: curi 1 kartu acak dari lawan (buta).', category: 'combo' },
    SPAM: { name: 'SPAM', desc: 'Kombo 2 kartu sama: curi 1 kartu acak dari lawan (buta).', category: 'combo' },
  };

  // Aturan kombo:
  //   false = hanya BUG / COOKIE / PHISHING / SPAM yang bisa dipasangkan (default)
  //   true  = pasangan kartu apa pun yang judulnya sama (kecuali Kernel Panic)
  // Dipakai oleh pemain DAN bot supaya aturannya selalu sama.
  G.COMBO_ANY_PAIR = false;
  G.isComboType = (type) =>
    type !== 'KERNEL_PANIC' &&
    (G.COMBO_ANY_PAIR || (G.CARD_TYPES[type] && G.CARD_TYPES[type].category === 'combo'));

  // =============================
  // KUSTOMISASI AI (EDIT DI SINI)
  // - name: nama yang tampil di meja
  // - avatar: path gambar di folder assets/ (contoh: 'ui/bot1.png')
  //   kosongkan '' kalau mau pakai inisial otomatis
  // =============================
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
    playerFx: {},
    knownHandUids: new Set(),
    lastTurnPlayerId: null,
    dragCardUid: null,
    mode: 'local', // local | online-host | online-guest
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

  G.run = (fn) => fn().catch((e) => {
    if (!(e instanceof Aborted)) console.error(e);
  });
})();
