(() => {
  const G = window.Game;
  const { $, ASSETS, CARD_TYPES, assetUrl, runtime } = G;
  let botsRenderKey = '';

  const DEFAULT_HINT =
    'Klik kartu aksi untuk main. Pilih 2 kartu kembar (BUG/COOKIE/PHISHING/SPAM) untuk kombo curi buta.';

  function notify() {
    // Log/toast dinonaktifkan; status disampaikan lewat animasi ikon & indikator meja.
  }

  function triggerPlayerFx(playerId, type, durationMs = 1500) {
    const token = runtime.gameToken;
    runtime.playerFx[playerId] = type;
    if (runtime.state) renderAll();
    setTimeout(() => {
      if (token !== runtime.gameToken) return;
      if (runtime.playerFx[playerId] === type) {
        delete runtime.playerFx[playerId];
        if (runtime.state) renderAll();
      }
    }, durationMs);
  }

  function getAvatarFxClass(player, isTurn) {
    if (!player.alive) return 'fx-dead';
    const fx = runtime.playerFx[player.id];
    if (fx) return `fx-${fx}`;
    if (isTurn) return 'fx-turn';
    return '';
  }

  function getFxStatusMeta(player, isTurn) {
    if (!player.alive) return { text: 'TERELIMINASI', color: 'text-rose-600' };
    const fx = runtime.playerFx[player.id];
    if (fx === 'panic') return { text: 'KERNEL PANIC!', color: 'text-rose-600 font-extrabold' };
    if (fx === 'favor') return { text: 'MINTA / TARGET', color: 'text-amber-600 font-extrabold' };
    if (fx === 'defuse') return { text: 'PATCHED!', color: 'text-emerald-600 font-extrabold' };
    if (fx === 'nope') return { text: 'FIREWALL!', color: 'text-violet-600 font-extrabold' };
          if (fx === 'attack') return { text: 'KENA DDOS!', color: 'text-orange-400 font-extrabold' };
      if (isTurn) return { text: 'GILIRAN', color: 'text-cyan-300 font-extrabold' };
      return { text: 'STANDBY', color: 'text-slate-500' };
  }

  function createFallback(label, file) {
    const d = document.createElement('div');
    d.className = 'absolute inset-0 flex flex-col items-center justify-center text-center p-2 border-2 border-dashed border-slate-600 bg-slate-900';
    d.innerHTML =
      '<span class="text-[11px] font-bold text-slate-200 leading-tight"></span>' +
      '<span class="mt-1 text-[9px] font-mono text-slate-500 break-all"></span>';
    d.children[0].textContent = label;
    d.children[1].textContent = file;
    return d;
  }

  function setAvatarContent(el, name, avatarUrl, fallbackText) {
    if (!el) return;
    const existingImage = el.querySelector('img');
    if (avatarUrl && existingImage && existingImage.getAttribute('src') === avatarUrl) return;
    el.innerHTML = '';
    if (avatarUrl) {
      const img = document.createElement('img');
      img.src = avatarUrl;
      img.alt = name || '';
      img.className = 'w-full h-full object-cover block rounded-full';
      img.onerror = () => { el.textContent = fallbackText; };
      el.appendChild(img);
      return;
    }
    el.textContent = fallbackText;
  }

  function animateCardTransfer(typeId, fromPlayerId, toPlayerId) {
    const from = fromPlayerId === 0
      ? $('player-avatar')
      : document.querySelector(`.bot-seat[data-bot-id="${fromPlayerId}"] .bot-avatar`);
    const to = toPlayerId === 0
      ? $('player-avatar')
      : document.querySelector(`.bot-seat[data-bot-id="${toPlayerId}"] .bot-avatar`);
    if (!from || !to) return Promise.resolve();

    const start = from.getBoundingClientRect();
    const end = to.getBoundingClientRect();
    const card = document.createElement('img');
    card.src = assetUrl(ASSETS.cards[typeId]);
    card.alt = CARD_TYPES[typeId]?.name || 'Kartu';
    card.draggable = false;
    Object.assign(card.style, {
      position: 'fixed', zIndex: '120', left: `${start.left + start.width / 2 - 24}px`,
      top: `${start.top + start.height / 2 - 34}px`, width: '48px', height: '68px',
      objectFit: 'contain', pointerEvents: 'none', filter: 'drop-shadow(0 8px 14px rgba(0,0,0,.7))',
    });
    document.body.appendChild(card);
    const dx = end.left + end.width / 2 - (start.left + start.width / 2);
    const dy = end.top + end.height / 2 - (start.top + start.height / 2);
    if (!card.animate) {
      card.remove();
      return Promise.resolve();
    }
    const animation = card.animate([
      { transform: 'translate(0, 0) scale(1) rotate(-8deg)', opacity: 1 },
      { transform: `translate(${dx * 0.55}px, ${dy - 48}px) scale(1.12) rotate(4deg)`, opacity: 1, offset: 0.72 },
      { transform: `translate(${dx}px, ${dy}px) scale(.3) rotate(0deg)`, opacity: .25 },
    ], { duration: 560, easing: 'cubic-bezier(.2,.75,.25,1)' });
    return animation.finished.catch(() => {}).then(() => card.remove());
  }

  function animateCardDraw(typeId, playerId) {
    const deck = $('deck-draw-btn');
    const target = playerId === 0
      ? $('player-avatar')
      : document.querySelector(`.bot-seat[data-bot-id="${playerId}"] .bot-avatar`);
    if (!deck || !target) return Promise.resolve();

    const start = deck.getBoundingClientRect();
    const end = target.getBoundingClientRect();
    const card = document.createElement('img');
    // Keep AI hands private while still showing the draw animation.
    card.src = assetUrl(playerId === 0 ? ASSETS.cards[typeId] : ASSETS.cardBack);
    card.alt = playerId === 0 ? (CARD_TYPES[typeId]?.name || 'Kartu') : 'Kartu tertutup';
    card.draggable = false;
    Object.assign(card.style, {
      position: 'fixed', zIndex: '120', left: `${start.left + start.width / 2 - 24}px`,
      top: `${start.top + start.height / 2 - 34}px`, width: '48px', height: '68px',
      objectFit: 'contain', pointerEvents: 'none', filter: 'drop-shadow(0 8px 14px rgba(0,0,0,.7))',
    });
    document.body.appendChild(card);
    const dx = end.left + end.width / 2 - (start.left + start.width / 2);
    const dy = end.top + end.height / 2 - (start.top + start.height / 2);
    if (!card.animate) {
      card.remove();
      return Promise.resolve();
    }
    const animation = card.animate([
      { transform: 'translate(0, 0) scale(1) rotate(5deg)', opacity: 1 },
      { transform: `translate(${dx * 0.58}px, ${dy - 42}px) scale(1.08) rotate(-4deg)`, opacity: 1, offset: 0.72 },
      { transform: `translate(${dx}px, ${dy}px) scale(.28) rotate(0deg)`, opacity: .25 },
    ], { duration: 560, easing: 'cubic-bezier(.2,.75,.25,1)' });
    return animation.finished.catch(() => {}).then(() => card.remove());
  }

  function createCardFace(typeId, extraClass = '') {
    const meta = CARD_TYPES[typeId];
    const file = ASSETS.cards[typeId];
    const img = document.createElement('img');
    img.alt = meta.name;
    img.draggable = false;
    img.className = `block w-full object-contain ${extraClass}`;
    img.style.aspectRatio = '5 / 7';
    img.onerror = () => img.replaceWith(createFallback(meta.name, file));
    img.src = assetUrl(file);
    return img;
  }

  function setupDeckArt() {
    const img = $('deck-back-img');
    img.onerror = () => {
      img.classList.add('hidden');
      $('deck-fallback').classList.remove('hidden');
      $('deck-fallback').classList.add('flex');
      $('deck-fallback-name').textContent = ASSETS.cardBack;
    };
    img.src = assetUrl(ASSETS.cardBack);
  }

  function clearNopeTimer() {
    if (runtime.nopeTimerId) {
      clearInterval(runtime.nopeTimerId);
      runtime.nopeTimerId = null;
    }
  }

  function clearKpTimer() {
    if (runtime.kpTimerId) {
      clearInterval(runtime.kpTimerId);
      runtime.kpTimerId = null;
    }
  }

  function hideAllModals() {
    clearNopeTimer();
    clearKpTimer();
    const banner = $('turn-banner');
    if (banner) {
      banner.classList.add('hidden');
      banner.classList.remove('turn-banner-active');
    }
    [
      'modal-kp-countdown',
      'modal-peek',
      'modal-defuse',
      'modal-target',
      'modal-give-card',
      'modal-nope',
      'modal-rules',
      'modal-gameover',
      'modal-coming-soon',
    ].forEach((id) => { const el=$(id); if(el) el.classList.add('hidden'); });
  }

  function showTurnBanner() {
    const banner = $('turn-banner');
    if (!banner) return;
    banner.classList.remove('hidden', 'turn-banner-active');
    void banner.offsetWidth;
    banner.classList.add('turn-banner-active');
    const token = runtime.gameToken;
    setTimeout(() => {
      if (token !== runtime.gameToken) return;
      banner.classList.add('hidden');
      banner.classList.remove('turn-banner-active');
    }, 1250);
  }

  function renderAll() {
    const state = runtime.state;
    const current = state.players[state.currentPlayerIdx];
    if (!state.gameOver && current && current.id !== runtime.lastTurnPlayerId) {
      runtime.lastTurnPlayerId = current.id;
      if (!current.isBot && current.alive) {
        showTurnBanner();
      }
    }

    renderBots();
    renderCenter();
    renderPlayerHand();
  }

  function renderBots() {
    const state = runtime.state;
    const container = $('bots-container');
    const bots = state.players.filter((p) => p.isBot);
    const key = JSON.stringify({ current: state.players[state.currentPlayerIdx]?.id, gameOver: state.gameOver,
      bots: bots.map((bot) => [bot.id, bot.name, bot.alive, bot.hand.length, bot.avatarUrl || '', runtime.playerFx[bot.id] || '']) });
    if (key === botsRenderKey) return;
    botsRenderKey = key;
    container.innerHTML = '';

    bots.forEach((bot) => {
      const isTurn = state.players[state.currentPlayerIdx].id === bot.id && !state.gameOver;
      const fxClass = getAvatarFxClass(bot, isTurn);
      const status = getFxStatusMeta(bot, isTurn);

      const seat = document.createElement('div');
      seat.className = [
        'bot-seat',
        isTurn && bot.alive ? 'is-active' : '',
        !bot.alive ? 'is-dead' : '',
      ].join(' ');
      seat.dataset.botId = String(bot.id);

      // allow dropping cards onto a bot (for FAVOR / combo target)
      seat.addEventListener('dragover', (e) => {
        if (!runtime.dragCardUid) return;
        e.preventDefault();
        seat.classList.add('drop-target-active');
        seat.style.borderColor = '#22d3ee';
      });
      seat.addEventListener('dragleave', (e) => {
        if (!seat.contains(e.relatedTarget)) {
          seat.classList.remove('drop-target-active');
          seat.style.borderColor = '';
        }
      });
      seat.addEventListener('drop', (e) => {
        e.preventDefault();
        seat.classList.remove('drop-target-active');
        seat.style.borderColor = '';
        const uid = runtime.dragCardUid;
        runtime.dragCardUid = null;
        if (uid != null && window.Game.handleCardDropOnBot) window.Game.handleCardDropOnBot(uid, bot.id);
      });

      const initials = (bot.name || 'BOT').replace('Bot-','').replace(/[^A-Za-z0-9]/g,'').slice(0, 2).toUpperCase() || 'BT';
      const count = bot.alive ? bot.hand.length : 0;

      const stack = document.createElement('div');
      stack.className = 'mini-card-stack';
      const showLayers = count === 0 ? 1 : Math.min(3, count);
      for (let i = 0; i < showLayers; i++) {
        const m = document.createElement('div');
        m.className = 'mini-card';
        if (count === 0) {
          m.style.opacity = '0.3';
          m.style.filter = 'grayscale(1)';
        }
        const img = document.createElement('img');
        img.src = assetUrl(ASSETS.cardBack);
        img.alt = '';
        img.draggable = false;
        img.onerror = () => {
          img.style.display = 'none';
          m.style.background = 'linear-gradient(160deg,#334155,#0f172a)';
        };
        m.appendChild(img);
        stack.appendChild(m);
      }

      seat.innerHTML = `
        <div class="bot-nameplate truncate max-w-[96px]"></div>
        <div class="bot-avatar ${fxClass} overflow-hidden"></div>
        <div class="text-[9px] font-mono leading-none ${status.color}">${status.text}</div>
        <div class="flex items-center justify-center gap-1.5 mt-0.5">
          <span class="stack-slot"></span>
          <span class="bot-count-badge">${count}</span>
        </div>
      `;
      seat.querySelector('.bot-nameplate').textContent = bot.name;
      setAvatarContent(seat.querySelector('.bot-avatar'), bot.name, bot.avatarUrl || '', initials);
      seat.querySelector('.stack-slot').replaceWith(stack);
      container.appendChild(seat);
    });
  }

  function renderKernelPanicMeter(kpInDeck, deckLen) {
    const human = runtime.state.players[0];
    const pct = deckLen > 0 ? Math.round((kpInDeck / deckLen) * 100) : 0;

    const badge = $('kp-count-badge');
    const pctEl = $('kp-percent');
    if (badge) badge.textContent = kpInDeck;
    if (pctEl) pctEl.textContent = `${pct}%`;
    const pctM = $('kp-percent-mobile');
    const countM = $('kp-count-mobile');
    if (pctM) pctM.textContent = `${pct}%`;
    if (countM) countM.textContent = kpInDeck;

    const bar = $('kp-risk-bar');
    if (bar) bar.style.width = `${Math.min(100, pct)}%`;

    let proxText = 'Relatif aman';
    let proxColor = 'text-emerald-400';
    let barColor = 'bg-emerald-500';

    const knownIdx = Array.isArray(human.knownTop3) ? human.knownTop3.indexOf('KERNEL_PANIC') : -1;
    if (knownIdx === 0) {
      proxText = 'Paling atas!';
      proxColor = 'text-rose-400 font-bold';
      barColor = 'bg-rose-500';
    } else if (knownIdx > 0) {
      proxText = `Ke-${knownIdx + 1} dari atas`;
      proxColor = 'text-rose-400 font-bold';
      barColor = 'bg-rose-500';
    } else if (pct >= 35) {
      proxText = 'Sangat kritis';
      proxColor = 'text-rose-400 font-bold';
      barColor = 'bg-rose-500';
    } else if (pct >= 20) {
      proxText = 'Waspada';
      proxColor = 'text-amber-400 font-semibold';
      barColor = 'bg-amber-500';
    } else if (pct === 0) {
      proxText = 'Tidak ada di dek';
      proxColor = 'text-slate-500';
      barColor = 'bg-slate-500';
    }

    if (bar) bar.className = `h-full rounded-full transition-all duration-300 ${barColor}`;
    const proxEl = $('kp-proximity-label');
    if (proxEl) {
      proxEl.textContent = proxText;
      proxEl.className = `text-[10px] font-mono leading-tight truncate ${proxColor}`;
    }
  }

  function renderCenter() {
    const state = runtime.state;
    const current = state.players[state.currentPlayerIdx];
    const kpInDeck = state.deck.filter((c) => c.type === 'KERNEL_PANIC').length;

    $('deck-count').textContent = `${state.deck.length}`;
    renderKernelPanicMeter(kpInDeck, state.deck.length);

    const canAct = !state.gameOver && !state.busy && !current.isBot && current.alive;
    $('deck-draw-btn').disabled = !canAct;

    const discardEl = $('discard-pile');
    discardEl.innerHTML = '';

    if (state.discard.length === 0) {
      discardEl.className =
        'w-28 sm:w-36 md:w-40 rounded-xl border-2 border-dashed border-slate-700/80 bg-slate-900/35 flex items-center justify-center text-center';
      discardEl.style.aspectRatio = '5 / 7';
      discardEl.innerHTML = '<span class="text-[10px] font-mono text-slate-500">kosong</span>';
    } else {
      discardEl.className = 'w-28 sm:w-36 md:w-40 shadow-xl rounded-xl rotate-[2deg]';
      discardEl.style.aspectRatio = '5 / 7';
      const top = state.discard[state.discard.length - 1];
      discardEl.appendChild(createCardFace(top.type, 'w-full'));
    }
  }

  function getDefaultHintText() {
    const state = runtime.state;
    const player = state.players[0];

    if (state.selectedCardUids.length === 0) return '';
    if (state.selectedCardUids.length === 2) {
      const c1 = player.hand.find((c) => c.uid === state.selectedCardUids[0]);
      const c2 = player.hand.find((c) => c.uid === state.selectedCardUids[1]);
      if (c1 && c2 && c1.type === c2.type) {
        return `Pasangan ${CARD_TYPES[c1.type].name} siap. Seret salah satunya ke AI target untuk mencuri 1 kartu acak.`;
      }
    }
    return 'Pilih/seret kartu kembar yang sama untuk kombo.';
  }

  function updateSelectionButtons() {
    const state = runtime.state;
    const hint = $('hand-hint');
    hint.textContent = getDefaultHintText();
  }

  function layoutHandCards() {
    const hand = $('player-hand');
    const cards = [...hand.querySelectorAll('.playing-card')];
    if (!cards.length || !hand.clientWidth) return;

    const area = hand.clientWidth - 16;
    const isMobile = window.innerWidth < 640;
    const maxCard = isMobile ? 96 : 150;
    const minCard = isMobile ? 72 : 96;

    const cardWidth = Math.min(maxCard, Math.max(minCard, area / (1 + (cards.length - 1) * 0.42)));
    let spacing = cards.length > 1 ? cardWidth * 0.58 : 0;
    const total = cards.length > 1 ? cardWidth + spacing * (cards.length - 1) : cardWidth;
    if (total > area && cards.length > 1) {
      spacing = (area - cardWidth) / (cards.length - 1);
    }

    cards.forEach((card, index) => {
      const progress = cards.length === 1 ? 0 : (index / (cards.length - 1)) * 2 - 1;
      card.style.width = `${cardWidth}px`;
      card.style.marginLeft = index ? `${spacing - cardWidth}px` : '0px';
      card.style.zIndex = String(index + 1);
      const angle = progress * Math.min(6, 1.5 + cards.length * 0.45);
      const lift = Math.abs(progress) * Math.min(14, 4 + cards.length * 0.9);
      card.style.setProperty('--fan-angle', `${angle}deg`);
      card.style.setProperty('--fan-lift', `${lift}px`);
      card.style.transform = `translateY(var(--fan-lift)) rotate(var(--fan-angle))`;
    });
  }

  function renderPlayerHand() {
    const state = runtime.state;
    const player = state.players[0];
    const handEl = $('player-hand');

    const isMyTurn = !state.gameOver && !state.busy && state.currentPlayerIdx === 0 && player.alive;
    const avatarEl = $('player-avatar');
    if (avatarEl) {
      avatarEl.className = `player-avatar ${getAvatarFxClass(player, isMyTurn)}`;
      const initials = (player.name || 'KM').replace(/[^A-Za-z0-9]/g,'').slice(0,2).toUpperCase() || 'KM';
      const avatarSrc = player.avatarUrl || runtime.playerAvatar || assetUrl('ui/avatar-default.svg');
      setAvatarContent(avatarEl, player.name, avatarSrc, initials);
    }
    const nameEl = document.querySelector('.player-nameplate');
    if (nameEl) nameEl.textContent = (player.name || 'KAMU').toUpperCase();

    const spectating = !player.alive && !state.gameOver;
    $('player-status-badge').textContent = player.alive ? 'ONLINE' : (spectating ? 'SPECTATOR' : 'ELIMINASI');
    $('player-status-badge').className = player.alive
      ? 'font-bold text-emerald-400'
      : (spectating ? 'font-bold text-amber-400' : 'font-bold text-rose-400');

    const countEl = $('player-card-count');
    if (countEl) countEl.textContent = `${player.hand.length}`;

    const order = { defuse: 0, action: 1, nope: 2, combo: 3, danger: 4 };
    const sorted = [...player.hand].sort((a, b) => {
      const ta = CARD_TYPES[a.type];
      const tb = CARD_TYPES[b.type];
      if (order[ta.category] !== order[tb.category]) return order[ta.category] - order[tb.category];
      return ta.name.localeCompare(tb.name);
    });

    if (sorted.length === 0) {
      handEl.innerHTML =
        '<div class="text-sm font-mono text-slate-500 my-auto mx-auto">Tidak ada kartu di tangan.</div>';
      runtime.knownHandUids = new Set();
      updateSelectionButtons();
      return;
    }

    handEl.innerHTML = '';
    sorted.forEach((card) => {
      const meta = CARD_TYPES[card.type];
      const isNew = !runtime.knownHandUids.has(card.uid);
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.dataset.uid = String(card.uid);
      btn.dataset.type = card.type;
      btn.draggable = isMyTurn;
      btn.title = `${meta.name} — ${meta.desc}`;
      const selected = state.selectedCardUids.includes(card.uid);
      btn.className = [
        'playing-card shrink-0 focus:outline-none',
        (isNew && isMyTurn) ? 'is-new' : '',
        (selected && isMyTurn) ? 'selected' : '',
        isMyTurn ? '' : 'is-locked opacity-90',
      ].join(' ');
      btn.appendChild(createCardFace(card.type, 'w-full'));
      btn.addEventListener('click', () => G.handlePlayerCardClick(card));
      btn.addEventListener('dragstart', (e) => {
        if (!isMyTurn) { e.preventDefault(); return; }
        runtime.dragCardUid = card.uid;
        btn.classList.add('dragging');
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('text/plain', String(card.uid));
      });
      btn.addEventListener('dragend', () => {
        runtime.dragCardUid = null;
        btn.classList.remove('dragging');
        G.clearDropHighlights();
      });
      handEl.appendChild(btn);
    });

    runtime.knownHandUids = new Set(sorted.map((c) => c.uid));
    layoutHandCards();
    updateSelectionButtons();
  }

  function askHumanDefuse(hasDefuse) {
    return new Promise((resolve) => {
      const modal = $('modal-kp-countdown');
      const preview = $('kp-card-preview');
      const countdownEl = $('kp-countdown');
      const bar = $('kp-countdown-bar');
      const useBtn = $('btn-use-defuse');
      const acceptBtn = $('btn-accept-panic');
      const descEl = $('kp-countdown-desc');

      preview.innerHTML = '';
      preview.appendChild(createCardFace('KERNEL_PANIC', 'w-full'));

      useBtn.disabled = !hasDefuse;
      if (hasDefuse) {
        useBtn.textContent = 'Gunakan DEBUG / PATCH';
        descEl.innerHTML = 'Kamu punya <strong>10 detik</strong> untuk memakai kartu <strong>DEBUG / PATCH</strong>!';
      } else {
        useBtn.textContent = 'Tidak Punya DEBUG / PATCH';
        descEl.innerHTML = 'Kamu tidak punya kartu <strong>DEBUG / PATCH</strong>!';
      }

      const totalMs = 10000;
      let remainingMs = totalMs;
      countdownEl.textContent = '10';
      bar.style.width = '100%';
      modal.classList.remove('hidden');

      const cleanup = (usedDefuse) => {
        clearKpTimer();
        modal.classList.add('hidden');
        useBtn.onclick = null;
        acceptBtn.onclick = null;
        resolve(usedDefuse);
      };

      useBtn.onclick = () => {
        if (hasDefuse) cleanup(true);
      };
      acceptBtn.onclick = () => cleanup(false);

      clearKpTimer();
      runtime.kpTimerId = setInterval(() => {
        remainingMs -= 100;
        bar.style.width = `${Math.max(0, (remainingMs / totalMs) * 100)}%`;
        countdownEl.textContent = String(Math.max(0, Math.ceil(remainingMs / 1000)));
        if (remainingMs <= 0) cleanup(false);
      }, 100);
    });
  }

  function showPeekModal(topCards) {
    return new Promise((resolve) => {
      const container = $('peek-cards-container');
      container.innerHTML = '';
      if (topCards.length === 0) {
        container.innerHTML =
          '<div class="col-span-3 text-center text-sm font-mono text-slate-500">Dek kosong.</div>';
      } else {
        topCards.forEach((c, idx) => {
          const cell = document.createElement('div');
          cell.className = 'flex flex-col items-center gap-1.5';
          const num = document.createElement('span');
          num.className = 'text-[10px] font-mono text-slate-500 font-semibold';
          num.textContent = `#${idx + 1}`;
          cell.appendChild(num);
          cell.appendChild(createCardFace(c.type, 'w-full shadow-md'));
          container.appendChild(cell);
        });
      }
      $('modal-peek').classList.remove('hidden');
      $('btn-close-peek').onclick = () => {
        $('modal-peek').classList.add('hidden');
        resolve();
      };
    });
  }

  function showDefuseModal(maxIdx) {
    return new Promise((resolve) => {
      const slider = $('defuse-slider');
      const display = $('defuse-pos-display');
      $('defuse-max-label').textContent = `${maxIdx} = paling bawah`;
      slider.max = String(maxIdx);
      slider.value = '0';

      const updateLabel = () => {
        const v = parseInt(slider.value, 10);
        const note = v === 0 ? ' (Paling Atas)' : v === maxIdx ? ' (Paling Bawah)' : '';
        display.textContent = `${v}${note}`;
      };
      updateLabel();
      slider.oninput = updateLabel;

      document.querySelectorAll('.defuse-preset').forEach((btn) => {
        btn.onclick = () => {
          const p = btn.dataset.preset;
          if (p === 'top') slider.value = '0';
          if (p === 'mid') slider.value = String(Math.floor(maxIdx / 2));
          if (p === 'bottom') slider.value = String(maxIdx);
          if (p === 'random') slider.value = String(Math.floor(Math.random() * (maxIdx + 1)));
          updateLabel();
        };
      });

      $('modal-defuse').classList.remove('hidden');
      $('btn-confirm-defuse').onclick = () => {
        $('modal-defuse').classList.add('hidden');
        resolve(parseInt(slider.value, 10));
      };
    });
  }

  function chooseTargetModal(title, desc) {
    return new Promise((resolve) => {
      $('target-modal-title').textContent = title;
      $('target-modal-desc').textContent = desc;
      const list = $('target-list');
      list.innerHTML = '';

      runtime.state.players
        .filter((p) => p.isBot && p.alive)
        .forEach((bot) => {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.disabled = bot.hand.length === 0;
          btn.className =
            'w-full py-2.5 px-4 rounded-xl bg-slate-50 hover:bg-sky-50 border border-slate-200 hover:border-sky-400 flex items-center justify-between transition disabled:opacity-40 disabled:cursor-not-allowed';
          btn.innerHTML =
            '<span class="font-bold text-sm text-slate-900"></span><span class="text-xs font-mono text-sky-600 font-semibold"></span>';
          btn.children[0].textContent = bot.name;
          btn.children[1].textContent = `${bot.hand.length} kartu`;
          btn.onclick = () => {
            $('modal-target').classList.add('hidden');
            resolve(bot.id);
          };
          list.appendChild(btn);
        });

      $('modal-target').classList.remove('hidden');
      $('btn-cancel-target').onclick = () => {
        $('modal-target').classList.add('hidden');
        resolve(null);
      };
    });
  }

  function askHumanToGiveFavorCard(requesterName) {
    return new Promise((resolve) => {
      const human = runtime.state.players[0];
      $('give-card-title').textContent = 'PULL REQUEST diminta!';
      $('give-card-desc').textContent =
        `${requesterName} meminta 1 kartu darimu. Pilih kartu yang akan kamu berikan (sesuai aturan: target memilih kartu yang diberikan).`;
      const list = $('give-card-list');
      list.innerHTML = '';
      human.hand.forEach((card) => {
        const meta = CARD_TYPES[card.type];
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className =
          'rounded-xl border border-slate-200 hover:border-teal-500 bg-slate-50 hover:bg-teal-50/40 p-1.5 transition text-left';
        btn.title = `${meta.name} — ${meta.desc}`;
        btn.appendChild(createCardFace(card.type, 'w-full'));
        const label = document.createElement('div');
        label.className = 'mt-1.5 text-[10px] font-mono text-slate-700 font-semibold truncate text-center';
        label.textContent = meta.name;
        btn.appendChild(label);
        btn.onclick = () => {
          $('modal-give-card').classList.add('hidden');
          resolve(card.uid);
        };
        list.appendChild(btn);
      });
      $('modal-give-card').classList.remove('hidden');
    });
  }

  function askHumanNope(description) {
    return new Promise((resolve) => {
      const modal = $('modal-nope');
      const progress = $('nope-progress');
      const countdown = $('nope-countdown');
      $('nope-action-desc').textContent = description;
      modal.classList.remove('hidden');

      let remainingMs = 3000;
      progress.style.width = '100%';
      countdown.textContent = '3';

      const cleanup = (result) => {
        clearNopeTimer();
        modal.classList.add('hidden');
        $('btn-use-nope').onclick = null;
        $('btn-skip-nope').onclick = null;
        resolve(result);
      };

      $('btn-use-nope').onclick = () => cleanup(true);
      $('btn-skip-nope').onclick = () => cleanup(false);

      clearNopeTimer();
      runtime.nopeTimerId = setInterval(() => {
        remainingMs -= 100;
        progress.style.width = `${Math.max(0, (remainingMs / 3000) * 100)}%`;
        countdown.textContent = Math.max(0, Math.ceil(remainingMs / 1000));
        if (remainingMs <= 0) cleanup(false);
      }, 100);
    });
  }

  G.notify = notify;
  G.triggerPlayerFx = triggerPlayerFx;
  G.createCardFace = createCardFace;
  G.setupDeckArt = setupDeckArt;
  G.clearNopeTimer = clearNopeTimer;
  G.clearKpTimer = clearKpTimer;
  G.hideAllModals = hideAllModals;
  G.renderAll = renderAll;
  G.animateCardTransfer = animateCardTransfer;
  G.animateCardDraw = animateCardDraw;
  G.layoutHandCards = layoutHandCards;
  G.askHumanDefuse = askHumanDefuse;
  G.showPeekModal = showPeekModal;
  G.showDefuseModal = showDefuseModal;
  G.chooseTargetModal = chooseTargetModal;
  G.askHumanToGiveFavorCard = askHumanToGiveFavorCard;
  G.askHumanNope = askHumanNope;
})();
