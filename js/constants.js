window.Game = window.Game || {};

(() => {
  const G = window.Game;

  G.ASSET_BASE = 'assets/';

  G.ASSETS = {
    cardBack: 'cards/back.png',
    cards: {
      KERNEL_PANIC: 'cards/kernel_panic.png',
      DEFUSE: 'cards/defuse.png',
      SKIP: 'cards/skip.png',
      ATTACK: 'cards/attack.png',
      PEEK: 'cards/peek.png',
      SHUFFLE: 'cards/shuffle.png',
      FAVOR: 'cards/favor.png',
      NOPE: 'cards/nope.png',
      BUG: 'cards/bug.png',
      COOKIE: 'cards/cookie.png',
      PHISHING: 'cards/phishing.png',
      SPAM: 'cards/spam.png',
    },
    ui: {
      win: 'ui/win.png',
      lose: 'ui/lose.png',
      audioOn: 'ui/icon-audio-on.svg',
      audioOff: 'ui/icon-audio-off.svg',
    },
    story: {
      char1: {
        neutral: 'story/char1-neutral.png',
        talk: 'story/char1-talk.png',
      },
      char2: {
        neutral: 'story/char2-neutral.png',
        talk: 'story/char2-talk.png',
      },
    },
    audio: {
      // Letakkan file musik lokal di assets/audio/ (lihat PANDUAN_ASSET_STORY_AUDIO.md)
      lobby: 'audio/lobby.mp3',
      game: 'audio/game.mp3',
    },
  };

  G.CARD_TYPES = {
    KERNEL_PANIC: { name: 'KERNEL PANIC', desc: 'Meledak saat ditarik. Kalau tidak punya Patch, kamu kalah.', category: 'danger' },
    DEFUSE: { name: 'DEBUG / PATCH', desc: 'Saat menarik Kernel Panic, mainkan Patch untuk mengembalikannya diam-diam ke posisi mana pun di dek.', category: 'defuse' },
    SKIP: { name: 'SKIP / CONTINUE', desc: 'Akhiri 1 giliran tanpa menarik kartu.', category: 'action' },
    ATTACK: { name: 'DDOS / ATTACK', desc: 'Akhiri giliran tanpa menarik. Lawan berikutnya mendapat 2 giliran; Attack dapat ditumpuk.', category: 'action' },
    PEEK: { name: 'GIT LOG / PEEK', desc: 'Lihat 3 kartu teratas dek secara rahasia, lalu kembalikan dengan urutan yang sama.', category: 'action' },
    SHUFFLE: { name: 'SHUFFLE / REHASH', desc: 'Kocok ulang seluruh dek.', category: 'action' },
    FAVOR: { name: 'PULL REQUEST', desc: 'Pilih 1 lawan. Lawan memilih 1 kartu dari tangannya untuk diberikan kepadamu.', category: 'action' },
    NOPE: { name: 'NOPE / FIREWALL', desc: 'Batalkan aksi pemain, termasuk Nope lain. Tidak bisa membatalkan Kernel Panic atau Defuse.', category: 'nope' },
    BUG: { name: 'BUG', desc: 'Kombo 2 kartu sama: curi 1 kartu acak dari lawan (buta).', category: 'combo' },
    COOKIE: { name: 'COOKIE', desc: 'Kombo 2 kartu sama: curi 1 kartu acak dari lawan (buta).', category: 'combo' },
    PHISHING: { name: 'PHISHING', desc: 'Kombo 2 kartu sama: curi 1 kartu acak dari lawan (buta).', category: 'combo' },
    SPAM: { name: 'SPAM', desc: 'Kombo 2 kartu sama: curi 1 kartu acak dari lawan (buta).', category: 'combo' },
  };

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

  // URL server multiplayer (Render). Kosongkan untuk lokal: http://localhost:3000
  G.MULTIPLAYER_SERVER = localStorage.getItem('kc_mp_server') || 'https://kernel-chaos-server.onrender.com';

  G.normalizePlayerName = (name) => String(name || '').trim().replace(/\s+/g, ' ').slice(0, 18);
  G.isValidPlayerName = (name) => {
    const n = G.normalizePlayerName(name).toLowerCase().replace(/\s+/g, '');
    return !!n && n !== 'kamu';
  };

  const storedName = G.normalizePlayerName(localStorage.getItem('ie_player_name') || '');
  G.runtime = {
    selectedBotCount: 2,
    playerName: G.isValidPlayerName(storedName) ? storedName : '',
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
