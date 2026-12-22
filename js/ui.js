(() => {
  const G = window.Game;
  const { $, ASSETS, CARD_TYPES, ENVIRONMENTS, assetUrl, runtime } = G;
  let botsRenderKey = '';
  let activeNopeResolver = null;
  let activeStealResolver = null;

  function notify() {
  }

  function broadcastGameEvent(event, forGuest = () => event) {
    if (runtime.mode !== 'online-host') return;
    const net = G.online?.NET;
    if (!net || !G.online?.sendEventToGuest) return;
    net.players.filter((player) => !player.isHost).forEach((player) => {
      if (!net.hostConns.get(player.peerId)?.open) return;
      G.online.sendEventToGuest(player.peerId, forGuest(player));
    });
  }

  function triggerPlayerFx(playerId, type, durationMs = 1500) {
    const persistent = durationMs === null;
    broadcastGameEvent({ kind: 'player-fx', playerId, type, durationMs, persistent });
    const token = runtime.gameToken;
    runtime.playerFx[playerId] = type;
    if (runtime.state) renderAll();
    if (persistent) return;
    setTimeout(() => {
      if (token !== runtime.gameToken) return;
      if (runtime.playerFx[playerId] === type) {
        delete runtime.playerFx[playerId];
        if (runtime.state) renderAll();
      }
    }, durationMs);
  }

  function clearPlayerFx(playerId) {
    if (runtime.playerFx[playerId] === undefined) return;
    broadcastGameEvent({ kind: 'player-fx-clear', playerId });
    delete runtime.playerFx[playerId];
    if (runtime.state) renderAll();
  }

  function getAvatarFxClass(player, isTurn) {
    if (!player.alive) return 'fx-dead';
    if (player.panicPending || runtime.playerFx[player.id] === 'panic') return 'fx-panic';
    const fx = runtime.playerFx[player.id];
    if (fx) return `fx-${fx}`;
    if (isTurn) return 'fx-turn';
    return '';
  }

  function getFxStatusMeta(player, isTurn) {
    if (!player.alive) return { text: 'TERELIMINASI', color: 'text-rose-600' };
    if (runtime.state?.torvaldsTypingPlayerId === player.id) {
      return { text: 'MENGETIK CLI...', color: 'text-emerald-300 font-extrabold animate-pulse' };
    }
    if (player.panicPending || runtime.playerFx[player.id] === 'panic') {
      return { text: 'KERNEL PANIC!', color: 'text-rose-600 font-extrabold' };
    }
    const fx = runtime.playerFx[player.id];
    if (fx === 'favor') return { text: 'MINTA / TARGET', color: 'text-amber-600 font-extrabold' };
    if (fx === 'defuse') return { text: 'PATCHED!', color: 'text-emerald-600 font-extrabold' };
    if (fx === 'nope') return { text: 'FIREWALL!', color: 'text-violet-600 font-extrabold' };
    if (fx === 'attack') return { text: 'KENA SERANGAN!', color: 'text-orange-400 font-extrabold' };
    if (player.forkLocked) return { text: 'STACK OVERFLOW', color: 'text-amber-400 font-extrabold' };
    if (isTurn) return { text: 'GILIRAN', color: 'text-cyan-300 font-extrabold' };
    return { text: 'STANDBY', color: 'text-slate-500' };
  }

  function createFallback(label, file) {
    const d = document.createElement('div');
    d.className = 'flex w-full flex-col items-center justify-center text-center p-2 border-2 border-dashed border-slate-600 bg-slate-900';
    d.style.aspectRatio = '5 / 7';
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

  function animateCardTransfer(typeId, fromPlayerId, toPlayerId, { revealForBot = false } = {}) {
    G.Audio?.playCardSound('TRANSFER');
    broadcastGameEvent(
      { kind: 'card-transfer', typeId, fromPlayerId, toPlayerId },
      (player) => ({
        kind: 'card-transfer',
        typeId: player.id === fromPlayerId || player.id === toPlayerId ? typeId : null,
        fromPlayerId,
        toPlayerId,
      })
    );
    const from = seatEl(fromPlayerId);
    const to = seatEl(toPlayerId);
    if (!from || !to) return Promise.resolve();

    const start = from.getBoundingClientRect();
    const end = to.getBoundingClientRect();
    const card = document.createElement('img');
    card.onerror = () => {
      card.onerror = null;
      card.src = assetUrl(ASSETS.cardBack);
    };
    const recipient = runtime.state?.players?.find((player) => player.id === toPlayerId);
    const reveal = !!CARD_TYPES[typeId] && (
      fromPlayerId === localPlayerId() ||
      toPlayerId === localPlayerId() ||
      (revealForBot && recipient?.isBot)
    );
    card.src = assetUrl(reveal ? ASSETS.cards[typeId] : ASSETS.cardBack);
    card.alt = reveal ? (CARD_TYPES[typeId]?.name || 'Kartu') : 'Kartu tertutup';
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
    G.Audio?.playCardSound('DRAW');
    broadcastGameEvent(
      { kind: 'card-draw', typeId, playerId },
      (guest) => ({ kind: 'card-draw', typeId: guest.id === playerId ? typeId : null, playerId })
    );
    const deck = $('deck-draw-btn');
    const target = seatEl(playerId);
    if (!deck || !target) return Promise.resolve();

    const start = deck.getBoundingClientRect();
    const end = target.getBoundingClientRect();
    const card = document.createElement('img');
    card.onerror = () => {
      card.onerror = null;
      card.src = assetUrl(ASSETS.cardBack);
    };
    const reveal = playerId === localPlayerId();
    card.src = assetUrl(reveal ? ASSETS.cards[typeId] : ASSETS.cardBack);
    card.alt = reveal ? (CARD_TYPES[typeId]?.name || 'Kartu') : 'Kartu tertutup';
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

  function renderRulesEnvironments() {
    const list = $('rules-env-list');
    if (!list || !ENVIRONMENTS) return;
    list.replaceChildren();

    Object.values(ENVIRONMENTS).forEach((env) => {
      const box = document.createElement('div');
      box.className = 'rounded-xl border border-slate-700 bg-slate-950/60 p-3';

      const title = document.createElement('h5');
      title.className = `text-xs font-black font-mono ${env.textColor}`;
      title.textContent = env.name;

      const desc = document.createElement('p');
      desc.className = 'mt-1 text-[11px] text-slate-300 leading-relaxed';
      desc.textContent = env.desc;

      box.append(title, desc);
      list.appendChild(box);
    });
  }

  function renderRulesCards() {
    const list = $('rules-card-list');
    if (!list) return;
    list.replaceChildren();

    Object.entries(CARD_TYPES).forEach(([typeId, meta]) => {
      const card = document.createElement('article');
      card.className = 'rounded-xl border border-slate-700 bg-slate-950/60 p-2.5 sm:p-3';

      const imageWrap = document.createElement('div');
      imageWrap.className = 'mx-auto w-full max-w-[150px]';
      imageWrap.appendChild(createCardFace(typeId, 'rounded-lg drop-shadow-lg'));

      const title = document.createElement('h5');
      title.className = 'mt-2 text-[11px] sm:text-xs font-bold text-white leading-snug';
      title.textContent = meta.name;

      const description = document.createElement('p');
      description.className = 'mt-1 text-[10px] sm:text-[11px] text-slate-400 leading-relaxed';
      description.textContent = meta.desc;

      card.append(imageWrap, title, description);
      list.appendChild(card);
    });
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
    activeNopeResolver = null;
    cancelStealPicker();
    clearNopeTimer();
    clearKpTimer();
    const banner = $('turn-banner');
    if (banner) {
      banner.classList.add('hidden');
      banner.classList.remove('turn-banner-active');
    }
    const envAlert = $('env-alert-banner');
    if (envAlert) {
      envAlert.classList.add('hidden');
      envAlert.classList.remove('env-edge-active');
    }
    [
      'modal-kp-countdown',
      'modal-peek',
      'modal-defuse',
      'modal-target',
      'modal-torvalds',
      'modal-turing',
      'modal-give-card',
      'modal-steal',
      'modal-nope',
      'modal-rules',
      'modal-gameover',
      'modal-eliminated',
      'modal-leave-confirm',
    ].forEach((id) => { const el = $(id); if (el) el.classList.add('hidden'); });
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

  function showEnvShiftAlert(envMeta) {
    const alertBox = $('env-alert-banner');
    if (!alertBox || !envMeta) return;

    alertBox.className = `env-edge-fx ${envMeta.themeClass}`;
    alertBox.classList.remove('hidden', 'env-edge-active');
    void alertBox.offsetWidth;
    alertBox.classList.add('env-edge-active');
    const token = runtime.gameToken;
    setTimeout(() => {
      if (token !== runtime.gameToken) return;
      alertBox.classList.add('hidden');
      alertBox.classList.remove('env-edge-active');
    }, 1800);
  }

  function renderEnvironmentHud() {
    const state = runtime.state;
    const envId = state?.env?.id || 'NORMAL';
    const envMeta = ENVIRONMENTS?.[envId] || ENVIRONMENTS?.NORMAL;
    if (!envMeta) return;
    document.body.dataset.environment = envMeta.id;

    if (!state.gameOver && runtime.lastEnvId !== envId) {
      const isInitial = runtime.lastEnvId === null;
      runtime.lastEnvId = envId;
      if (!isInitial) showEnvShiftAlert(envMeta);
    }

    const banner = $('env-banner');
    const dot = $('env-dot');
    const nameEl = $('env-name');
    const turnsEl = $('env-turns-left');
    const descEl = $('env-desc');

    if (banner) {
      banner.className = `env-banner min-w-0 flex-1 max-w-md rounded-2xl bg-slate-900/90 border px-3.5 py-2 shadow-lg backdrop-blur-md transition-all ${envMeta.themeClass}`;
    }
    if (dot) {
      dot.className = `w-2 h-2 rounded-full shrink-0 animate-pulse ${envMeta.dotColor}`;
    }
    if (nameEl) {
      nameEl.textContent = envMeta.name;
      nameEl.className = `text-xs sm:text-sm font-black font-mono truncate ${envMeta.textColor}`;
    }
    if (turnsEl) {
      turnsEl.textContent = `${state.env?.turnsLeft ?? 8} turn`;
    }
    if (descEl) {
      descEl.textContent = envMeta.shortDesc;
    }
  }

  function localPlayerId() { return (typeof runtime.myPlayerId === 'number') ? runtime.myPlayerId : 0; }
  function localPlayer() { return runtime.state?.players?.find(p => p.id === localPlayerId()) || runtime.state?.players?.[0]; }

  function renderAll() {
    const state = runtime.state;
    const current = state.players[state.currentPlayerIdx];
    const lp = localPlayer();
    if (!state.gameOver && current && current.id !== runtime.lastTurnPlayerId) {
      runtime.lastTurnPlayerId = current.id;
      if (lp && current.id === lp.id && current.alive) {
        showTurnBanner();
      }
    }

    renderEnvironmentHud();
    renderBots();
    renderCenter();
    renderPlayerHand();
    try { window.Game.afterRender && window.Game.afterRender(); } catch (e) { console.error(e); }
  }

  function renderBots() {
    const state = runtime.state;
    const container = $('bots-container');
    const myId = localPlayerId();
    const bots = state.players.filter((p) => p.id !== myId);
    const key = JSON.stringify({
      current: state.players[state.currentPlayerIdx]?.id,
      gameOver: state.gameOver,
      torvaldsTypingPlayerId: state.torvaldsTypingPlayerId ?? null,
      bots: bots.map((bot) => [bot.id, bot.name, bot.alive, bot.hand.length, bot.avatarUrl || '', !!bot.panicPending, !!bot.forkLocked, runtime.playerFx[bot.id] || '']),
    });
    if (key === botsRenderKey) return;
    botsRenderKey = key;
    container.innerHTML = '';

    bots.forEach((bot) => {
      const isTurn = state.players[state.currentPlayerIdx].id === bot.id && !state.gameOver;
      const isPanicking = bot.alive && (bot.panicPending || runtime.playerFx[bot.id] === 'panic');
      const fxClass = getAvatarFxClass(bot, isTurn);
      const status = getFxStatusMeta(bot, isTurn);

      const seat = document.createElement('div');
      seat.className = [
        'bot-seat',
        isTurn && bot.alive && !isPanicking ? 'is-active' : '',
        !bot.alive ? 'is-dead' : '',
      ].join(' ');
      seat.dataset.botId = String(bot.id);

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
        if (uid != null && window.Game.handleCardDropOnTarget) window.Game.handleCardDropOnTarget(uid, bot.id);
      });

      const initials = (bot.name || 'BOT').replace('Bot-', '').replace(/[^A-Za-z0-9]/g, '').slice(0, 2).toUpperCase() || 'BT';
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
    const human = runtime.state.players.find(p => p.id === localPlayerId()) || runtime.state.players[0];
    const pct = deckLen > 0 ? Math.round((kpInDeck / deckLen) * 100) : 0;

    const badge = $('kp-count-badge');
    const pctEl = $('kp-percent');
    if (badge) badge.textContent = kpInDeck;
    if (pctEl) pctEl.textContent = `${pct}%`;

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
    const hiddenDeck = state.deck.length > 0 && state.deck[0] && state.deck[0].type === 'BACK';
    const kpInDeck = hiddenDeck ? (typeof state.kpInDeck === 'number' ? state.kpInDeck : null) : state.deck.filter((c) => c.type === 'KERNEL_PANIC').length;

    $('deck-count').textContent = `${state.deck.length}`;
    if (kpInDeck == null) {
      const badge = $('kp-count-badge'); if (badge) badge.textContent = '?';
      const pctEl = $('kp-percent'); if (pctEl) pctEl.textContent = '?';
      const bar = $('kp-risk-bar'); if (bar) { bar.style.width = '35%'; bar.className = 'h-full rounded-full transition-all duration-300 bg-amber-500'; }
      const proxEl = $('kp-proximity-label'); if (proxEl) { proxEl.textContent = 'Info host'; proxEl.className = 'text-[10px] font-mono leading-tight truncate text-amber-400 font-semibold'; }
    } else {
      renderKernelPanicMeter(kpInDeck, state.deck.length);
    }

    const myId = localPlayerId();
    const canAct = !state.gameOver && !state.busy && current && current.alive && current.id === myId;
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
    const player = state.players.find(p => p.id === localPlayerId()) || state.players[0];

    if (state.selectedCardUids.length === 0) return '';
    if (state.selectedCardUids.length === 2) {
      const c1 = player.hand.find((c) => c.uid === state.selectedCardUids[0]);
      const c2 = player.hand.find((c) => c.uid === state.selectedCardUids[1]);
      if (c1 && c2 && c1.type === c2.type) {
        return `Pasangan ${CARD_TYPES[c1.type].name} siap. Seret ke lawan untuk mencuri 1 kartu acak.`;
      }
    }
    return 'Pilih/seret kartu kembar yang sama untuk kombo.';
  }

  function updateSelectionButtons() {
    const hint = $('hand-hint');
    if (hint) hint.textContent = getDefaultHintText();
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
    const myId = localPlayerId();
    const player = state.players.find(p => p.id === myId) || state.players[0];
    const handEl = $('player-hand');

    const isMyTurn = !state.gameOver && !state.busy && state.players[state.currentPlayerIdx].id === player.id && player.alive;
    const avatarEl = $('player-avatar');
    if (avatarEl) {
      avatarEl.className = `player-avatar ${getAvatarFxClass(player, isMyTurn)}`;
      const initials = (player.name || 'KM').replace(/[^A-Za-z0-9]/g, '').slice(0, 2).toUpperCase() || 'KM';
      const avatarSrc = player.avatarUrl || runtime.playerAvatar || assetUrl('ui/avatar-default.svg');
      setAvatarContent(avatarEl, player.name, avatarSrc, initials);
    }
    const nameEl = document.querySelector('.player-nameplate');
    if (nameEl) nameEl.textContent = (player.name || 'KAMU').toUpperCase();

    const spectating = !player.alive && !state.gameOver;
    const isPanicking = player.alive && (player.panicPending || runtime.playerFx[player.id] === 'panic');
    const isTorvaldsTyping = state.torvaldsTypingPlayerId === player.id;
    $('player-status-badge').textContent = player.alive
      ? (isTorvaldsTyping ? 'MENGETIK CLI...' : (isPanicking ? 'KERNEL PANIC!' : (player.forkLocked ? 'STACK OVERFLOW' : 'ONLINE')))
      : (spectating ? 'SPECTATOR' : 'ELIMINASI');
    $('player-status-badge').className = player.alive
      ? (isTorvaldsTyping ? 'font-bold text-emerald-300 animate-pulse' : (isPanicking ? 'font-bold text-rose-400' : (player.forkLocked ? 'font-bold text-amber-400' : 'font-bold text-emerald-400')))
      : (spectating ? 'font-bold text-amber-400' : 'font-bold text-rose-400');

    const countEl = $('player-card-count');
    if (countEl) countEl.textContent = `${player.hand.length}`;

    const isFifo = state.env?.id === 'FIFO';
    const fifoAllowedUid = isFifo && G.getFifoAllowedUid ? G.getFifoAllowedUid(player) : null;

    // Saat FIFO aktif, urutkan sesuai waktu masuk tangan (uid) agar kartu paling kiri = terlama
    const order = { defuse: 0, action: 1, nope: 2, combo: 3, danger: 4 };
    const sorted = isFifo
      ? [...player.hand].sort((a, b) => a.uid - b.uid)
      : [...player.hand].sort((a, b) => {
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
      const rareClass = {
        SUDO: 'is-rare rare-sudo',
        GARBAGE: 'is-rare rare-garbage',
        FORK_BOMB: 'is-rare rare-stack-overflow',
        ROLLBACK: 'is-rare rare-rollback',
        TORVALDS: 'is-rare rare-torvalds',
        TURING: 'is-rare rare-turing',
      }[card.type] || '';
      const lockedByFork = !!(player.forkLocked && meta.category === 'action');
      const lockedByDeadlock = !!(G.isDeadlockLockedCard && G.isDeadlockLockedCard(card));
      const isQueueable = meta.category === 'action' || meta.category === 'combo';
      const lockedByFifo = !!(isFifo && isQueueable && fifoAllowedUid !== null && card.uid !== fifoAllowedUid);
      const isFifoHead = !!(isFifo && isQueueable && fifoAllowedUid !== null && card.uid === fifoAllowedUid);
      const canPlayCard = isMyTurn && !lockedByFork && !lockedByDeadlock && !lockedByFifo;

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.dataset.uid = String(card.uid);
      btn.dataset.type = card.type;
      btn.draggable = canPlayCard;
      btn.title = lockedByFork
        ? `${meta.name} — Terkunci oleh Stack Overflow! Kamu wajib menarik kartu.`
        : lockedByDeadlock
        ? `${meta.name} — Terkunci oleh DEADLOCK! Kartu target & serangan antar-pemain dinonaktifkan sementara.`
        : lockedByFifo
        ? `${meta.name} — Terkunci oleh FIFO / Queue! Mainkan kartu Action/Combo paling kiri dulu.`
        : `${meta.name} — ${meta.desc}`;
      const selected = state.selectedCardUids.includes(card.uid);
      btn.className = [
        'playing-card shrink-0 focus:outline-none',
        rareClass,
        (isNew && canPlayCard) ? 'is-new' : '',
        (selected && canPlayCard) ? 'selected' : '',
        lockedByFifo ? 'is-fifo-locked' : '',
        (isFifoHead && canPlayCard) ? 'is-fifo-head' : '',
        canPlayCard ? '' : 'is-locked opacity-75',
      ].join(' ');
      btn.appendChild(createCardFace(card.type, 'w-full'));
      btn.addEventListener('click', () => G.handlePlayerCardClick(card));
      btn.addEventListener('dragstart', (e) => {
        if (!canPlayCard) { e.preventDefault(); return; }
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

  function askHumanDefuse(hasDefuse, hasTorvalds = false) {
    return new Promise((resolve) => {
      const modal = $('modal-kp-countdown');
      const preview = $('kp-card-preview');
      const countdownEl = $('kp-countdown');
      const bar = $('kp-countdown-bar');
      const useBtn = $('btn-use-defuse');
      const torvaldsBtn = $('btn-use-torvalds-defuse');
      const acceptBtn = $('btn-accept-panic');
      const descEl = $('kp-countdown-desc');

      preview.innerHTML = '';
      preview.appendChild(createCardFace('KERNEL_PANIC', 'w-full'));

      useBtn.disabled = !hasDefuse;
      torvaldsBtn.disabled = !hasTorvalds;
      if (hasDefuse) {
        useBtn.textContent = 'Gunakan PATCH';
      } else {
        useBtn.textContent = 'Tidak Punya PATCH';
      }
      if (hasDefuse || hasTorvalds) {
        descEl.innerHTML = `Kamu punya <strong>10 detik</strong> untuk memakai ${[
          hasDefuse ? 'kartu <strong>PATCH</strong>' : '',
          hasTorvalds ? 'TORVALDS dengan perintah <strong>patch</strong>' : '',
        ].filter(Boolean).join(' atau ')}!`;
      } else {
        descEl.innerHTML = 'Kamu tidak punya kartu <strong>PATCH</strong>!';
      }

      const totalMs = 10000;
      let remainingMs = totalMs;
      let completed = false;
      countdownEl.textContent = '10';
      bar.style.width = '100%';
      modal.classList.remove('hidden');

      const cleanup = (cardType) => {
        if (completed) return;
        completed = true;
        clearKpTimer();
        modal.classList.add('hidden');
        useBtn.onclick = null;
        torvaldsBtn.onclick = null;
        acceptBtn.onclick = null;
        resolve(cardType);
      };

      const startTimer = () => {
        clearKpTimer();
        runtime.kpTimerId = setInterval(() => {
          remainingMs -= 100;
          bar.style.width = `${Math.max(0, (remainingMs / totalMs) * 100)}%`;
          countdownEl.textContent = String(Math.max(0, Math.ceil(remainingMs / 1000)));
          if (remainingMs <= 0) cleanup(null);
        }, 100);
      };

      useBtn.onclick = () => { if (hasDefuse) cleanup('DEFUSE'); };
      torvaldsBtn.onclick = async () => {
        if (!hasTorvalds) return;
        clearKpTimer();
        modal.classList.add('hidden');
        let valid = false;
        let cancelled = false;
        let error = '';
        while (!valid && !cancelled) {
          const command = await showTorvaldsTerminal({ mode: 'patch', error });
          cancelled = command === null;
          valid = command?.trim().toLowerCase() === 'patch';
          if (!valid && !cancelled) error = 'Perintah valid: patch.';
        }
        if (valid) cleanup('TORVALDS');
        else if (!completed) {
          modal.classList.remove('hidden');
          startTimer();
        }
      };
      acceptBtn.onclick = () => cleanup(null);
      startTimer();
    });
  }

  function showTorvaldsTerminal({ mode = 'turn', error = '' } = {}) {
    return new Promise((resolve) => {
      const state = runtime.state;
      const typingPlayerId = runtime.myPlayerId ?? 0;
      if (state) {
        state.torvaldsTypingPlayerId = typingPlayerId;
        renderAll();
      }
      if (runtime.activeGuestRequestId && runtime.mode === 'online-guest') {
        G.online?.sendResponse({ reqId: runtime.activeGuestRequestId, status: 'torvalds-typing' });
      }
      const modal = $('modal-torvalds');
      const form = $('torvalds-form');
      const input = $('torvalds-command');
      const context = $('torvalds-context');
      const help = $('torvalds-help');
      const errorEl = $('torvalds-error');
      const targetNames = runtime.state?.players
        ?.filter((player) => player.alive && player.id !== runtime.myPlayerId)
        .map((player) => `${player.name} (id: ${player.id})`) || [];
      const helpByMode = {
        turn: [
          'continue | ddos | git-log | rehash',
          'pull-request <target> | sudo <target>',
          'stack-overflow | garbage-collector',
          'steal <target> | bug <target> | cookie <target> | phishing <target> | spam <target>',
          `env|turing <${Object.keys(ENVIRONMENTS).join('|')}>`,
        ].join('\n'),
        reaction: 'firewall | rollback',
        patch: 'patch',
      };
      const contextByMode = {
        turn: 'Perintah valid menjalankan efek kartu melalui aturan game. Terminal ini bukan shell komputer.',
        reaction: 'Pilih efek reaksi yang ingin dijalankan untuk aksi ini.',
        patch: 'Ketik patch untuk menyelamatkan diri dari Kernel Panic.',
      };
      context.textContent = `${contextByMode[mode] || contextByMode.turn}${targetNames.length ? ` Target: ${targetNames.join(', ')}.` : ''}`;
      help.textContent = helpByMode[mode] || helpByMode.turn;
      errorEl.textContent = error;
      input.value = '';
      modal.classList.remove('hidden');

      const finish = (command) => {
        modal.classList.add('hidden');
        form.onsubmit = null;
        $('btn-cancel-torvalds').onclick = null;
        if (state === runtime.state && state?.torvaldsTypingPlayerId === typingPlayerId) {
          state.torvaldsTypingPlayerId = null;
          renderAll();
        }
        if (runtime.activeGuestRequestId && runtime.mode === 'online-guest') {
          G.online?.sendResponse({ reqId: runtime.activeGuestRequestId, status: 'torvalds-done' });
        }
        resolve(command);
      };
      form.onsubmit = (event) => {
        event.preventDefault();
        finish(input.value.trim());
      };
      $('btn-cancel-torvalds').onclick = () => finish(null);
      input.focus({ preventScroll: true });
    });
  }

  function chooseEnvironment() {
    return new Promise((resolve) => {
      const modal = $('modal-turing');
      const list = $('turing-environment-list');
      list.replaceChildren();
      Object.values(ENVIRONMENTS).forEach((env) => {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'w-full rounded-xl border border-slate-700 bg-slate-950/70 px-3 py-2.5 text-left transition hover:border-sky-400 hover:bg-sky-400/10';
        const name = document.createElement('span');
        name.className = `block text-xs font-black font-mono ${env.textColor}`;
        name.textContent = env.name;
        const description = document.createElement('span');
        description.className = 'mt-1 block text-[10px] leading-relaxed text-slate-400';
        description.textContent = env.shortDesc;
        button.append(name, description);
        button.onclick = () => finish(env.id);
        list.appendChild(button);
      });
      modal.classList.remove('hidden');
      $('btn-cancel-turing').onclick = () => finish(null);

      function finish(environmentId) {
        modal.classList.add('hidden');
        $('btn-cancel-turing').onclick = null;
        resolve(environmentId);
      }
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

      const myId = (typeof runtime.myPlayerId === 'number') ? runtime.myPlayerId : 0;
      runtime.state.players
        .filter((p) => p.alive && p.id !== myId)
        .forEach((p) => {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.disabled = p.hand.length === 0;
          btn.className =
            'w-full min-h-[72px] py-2.5 px-3 rounded-xl bg-slate-50 hover:bg-sky-50 border border-slate-200 hover:border-sky-400 flex items-center gap-3 text-left transition disabled:opacity-40 disabled:cursor-not-allowed';
          btn.setAttribute('aria-label', `${p.name}${p.isBot ? ' (AI)' : ''}, ${p.hand.length} kartu`);

          const avatar = document.createElement('img');
          avatar.src = p.avatarUrl || assetUrl('ui/avatar-default.svg');
          avatar.alt = '';
          avatar.draggable = false;
          avatar.className = 'w-11 h-11 shrink-0 rounded-full object-cover border-2 border-slate-300 bg-slate-200';
          avatar.onerror = () => {
            avatar.onerror = null;
            avatar.src = assetUrl('ui/avatar-default.svg');
          };

          const identity = document.createElement('span');
          identity.className = 'flex-1 min-w-0';
          const name = document.createElement('span');
          name.className = 'block truncate font-bold text-sm text-slate-900';
          name.textContent = p.name;
          const role = document.createElement('span');
          role.className = `inline-flex mt-1 px-1.5 py-0.5 rounded-md text-[9px] font-mono font-bold uppercase tracking-wide ${p.isBot ? 'bg-violet-100 text-violet-700' : 'bg-cyan-100 text-cyan-700'}`;
          role.textContent = p.isBot ? 'AI' : 'Pemain';
          identity.append(name, role);

          const hand = document.createElement('span');
          hand.className = 'flex items-center gap-2 shrink-0';
          const cardStack = document.createElement('span');
          cardStack.className = 'relative block w-8 h-8';
          cardStack.setAttribute('aria-hidden', 'true');
          [-5, 0, 5].forEach((offset, index) => {
            const card = document.createElement('img');
            card.src = assetUrl(ASSETS.cardBack);
            card.alt = '';
            card.draggable = false;
            card.className = 'absolute top-0.5 w-[19px] h-[27px] rounded-[3px] border border-white/80 object-cover shadow-sm';
            card.style.left = `${offset + 5}px`;
            card.style.transform = `rotate(${(index - 1) * 12}deg)`;
            cardStack.appendChild(card);
          });
          const count = document.createElement('span');
          count.className = 'min-w-[48px] text-right text-xs font-mono text-sky-700 font-bold';
          count.textContent = `${p.hand.length}`;
          const countLabel = document.createElement('span');
          countLabel.className = 'sr-only';
          countLabel.textContent = 'kartu';
          hand.append(cardStack, count, countLabel);

          btn.append(avatar, identity, hand);
          btn.onclick = () => {
            $('modal-target').classList.add('hidden');
            resolve(p.id);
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

  function openCardSelectModal(title, desc, cards) {
    return new Promise((resolve) => {
      $('give-card-title').textContent = title;
      $('give-card-desc').textContent = desc;
      const list = $('give-card-list');
      list.innerHTML = '';
      cards.forEach((card) => {
        const meta = CARD_TYPES[card.type] || { name: card.type, desc: '' };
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

  function askHumanToGiveFavorCard(requesterName) {
    const human = runtime.state.players[0];
    return openCardSelectModal(
      'PULL REQUEST diminta!',
      `${requesterName} meminta 1 kartu darimu. Pilih kartu yang akan kamu berikan (sesuai aturan: target memilih kartu yang diberikan).`,
      human.hand
    );
  }

  function showSudoPicker(targetPlayer) {
    return openCardSelectModal(
      `SUDO // Tangan ${targetPlayer.name}`,
      'Hak akses root aktif! Pilih 1 kartu secara terbuka untuk diambil paksa ke tanganmu.',
      targetPlayer.hand
    );
  }

  function showGarbagePicker(actionDiscardCards) {
    return openCardSelectModal(
      'GARBAGE COLLECTOR // Discard Pile',
      'Pilih 1 kartu Action dari tumpukan buangan untuk dikembalikan ke tanganmu.',
      actionDiscardCards
    );
  }

  function showStealPicker({
    count: cardCount,
    targetName,
    getCardType,
    autoPickIndex,
    autoCardType,
    thiefName,
  }) {
    const count = Number.isInteger(cardCount) ? Math.min(cardCount, 100) : 0;
    if (count < 1) return Promise.resolve(null);
    const automated = Number.isInteger(autoPickIndex) && autoPickIndex >= 0 && autoPickIndex < count;

    const token = runtime.gameToken;
    return new Promise((resolve, reject) => {
      const modal = $('modal-steal');
      const list = $('steal-cards');
      if (!modal || !list) {
        reject(new Error('Modal pemilihan kartu kombo tidak ditemukan.'));
        return;
      }

      $('steal-title').textContent = automated
        ? `${thiefName || 'Lawan'} memilih dari ${targetName || 'tanganmu'}`
        : `Pilih 1 kartu dari ${targetName || 'lawan'}`;
      $('steal-desc').textContent = automated
        ? 'Kartu yang dipilih akan dibuka.'
        : 'Kartunya tertutup. Klik salah satu untuk mengambilnya.';
      list.innerHTML = '';
      list.classList.remove('locked');
      let finished = false;
      const finish = (index) => {
        if (finished) return;
        finished = true;
        activeStealResolver = null;
        modal.classList.add('hidden');
        resolve(index);
      };
      activeStealResolver = finish;
      const fail = (error) => {
        if (finished) return;
        finished = true;
        activeStealResolver = null;
        modal.classList.add('hidden');
        reject(error);
      };
      const nodes = [];

      for (let index = 0; index < count; index++) {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'steal-card';
        button.setAttribute('aria-label', `Pilih kartu tertutup ${index + 1}`);
        button.style.setProperty('--i', String(index));
        button.innerHTML = '<span class="steal-inner"><img class="steal-back" alt="" draggable="false"><img class="steal-face" alt="" draggable="false"></span>';
        const back = button.querySelector('.steal-back');
        const face = button.querySelector('.steal-face');
        face.onerror = () => {
          face.onerror = null;
          face.src = assetUrl(ASSETS.cardBack);
        };
        back.src = assetUrl(ASSETS.cardBack);
        face.src = assetUrl(ASSETS.cardBack);
        button.addEventListener('click', () => {
          if (list.classList.contains('locked')) return;
          void revealSelected(index);
        });
        list.appendChild(button);
        nodes.push(button);
      }

      const revealSelected = async (index) => {
        if (finished) return;
        try {
          list.classList.add('locked');
          nodes.forEach((card, cardIndex) => {
            if (cardIndex !== index) card.classList.add('dim');
          });
          const button = nodes[index];
          const face = button.querySelector('.steal-face');
          button.classList.remove('scan');
          button.classList.add('picked');
          const typeId = typeof getCardType === 'function' ? getCardType(index) : autoCardType;
          if (CARD_TYPES[typeId] && ASSETS.cards[typeId]) {
            face.src = assetUrl(ASSETS.cards[typeId]);
            face.alt = CARD_TYPES[typeId].name;
            button.setAttribute('aria-label', `Kartu terpilih: ${CARD_TYPES[typeId].name}`);
          }
          await G.delay(150);
          button.classList.add('flipped');
          await G.delay(550);
          if (token !== runtime.gameToken) {
            finish(null);
            return;
          }
          finish(index);
        } catch (error) {
          fail(error);
        }
      };

      const animateAutomaticPick = async () => {
        list.classList.add('locked');
        try {
          await G.delay(300 + count * 30);
          const loops = count > 8 ? 1 : 2;
          const steps = autoPickIndex + count * loops;
          for (let step = 0; step <= steps; step++) {
            if (finished) return;
            if (token !== runtime.gameToken) {
              finish(null);
              return;
            }
            nodes.forEach((node) => node.classList.remove('scan'));
            nodes[step % count].classList.add('scan');
            const progress = steps === 0 ? 1 : step / steps;
            await G.delay(45 + progress * progress * progress * 260);
          }
          if (!finished) await revealSelected(autoPickIndex);
        } catch (error) {
          fail(error);
        }
      };

      modal.classList.remove('hidden');
      if (automated) {
        void animateAutomaticPick();
      } else {
        nodes[0]?.focus({ preventScroll: true });
      }
    });
  }

  function cancelStealPicker() {
    if (!activeStealResolver) return;
    const resolve = activeStealResolver;
    activeStealResolver = null;
    resolve(null);
  }

  function resolveActiveNope(reactionType) {
    if (typeof activeNopeResolver === 'function') {
      const fn = activeNopeResolver;
      activeNopeResolver = null;
      fn(typeof reactionType === 'string'
        ? { cardType: reactionType, reactionType }
        : reactionType);
    }
  }

  function askHumanNope(description, choices = []) {
    return new Promise((resolve) => {
      const modal = $('modal-nope');
      const progress = $('nope-progress');
      const countdown = $('nope-countdown');
      const firewallBtn = $('btn-use-nope');
      const rollbackBtn = $('btn-use-rollback');
      const torvaldsBtn = $('btn-use-torvalds-nope');
      $('nope-action-desc').textContent = description;
      firewallBtn.disabled = !choices.includes('NOPE');
      rollbackBtn.disabled = !choices.includes('ROLLBACK');
      torvaldsBtn.disabled = !choices.includes('TORVALDS');
      modal.classList.remove('hidden');

      let remainingMs = 3000;
      let completed = false;
      progress.style.width = '100%';
      countdown.textContent = '3';

      const cleanup = (result) => {
        if (completed) return;
        completed = true;
        activeNopeResolver = null;
        clearNopeTimer();
        modal.classList.add('hidden');
        firewallBtn.onclick = null;
        rollbackBtn.onclick = null;
        torvaldsBtn.onclick = null;
        $('btn-skip-nope').onclick = null;
        resolve(result);
      };

      activeNopeResolver = cleanup;
      firewallBtn.onclick = () => {
        if (choices.includes('NOPE')) cleanup({ cardType: 'NOPE', reactionType: 'NOPE' });
      };
      rollbackBtn.onclick = () => {
        if (choices.includes('ROLLBACK')) cleanup({ cardType: 'ROLLBACK', reactionType: 'ROLLBACK' });
      };
      torvaldsBtn.onclick = async () => {
        if (!choices.includes('TORVALDS')) return;
        clearNopeTimer();
        modal.classList.add('hidden');
        let reactionType = null;
        let cancelled = false;
        let error = '';
        while (!reactionType && !cancelled) {
          const command = await showTorvaldsTerminal({ mode: 'reaction', error });
          const normalized = command?.trim().toLowerCase();
          cancelled = command === null;
          if (normalized === 'firewall' || normalized === 'nope') reactionType = 'NOPE';
          else if (normalized === 'rollback' || normalized === 'system-rollback') reactionType = 'ROLLBACK';
          else if (!cancelled) error = 'Perintah valid: firewall atau rollback.';
        }
        if (reactionType) {
          cleanup({ cardType: 'TORVALDS', reactionType });
        } else if (!completed) {
          modal.classList.remove('hidden');
          startTimer();
        }
      };
      $('btn-skip-nope').onclick = () => cleanup(null);

      const startTimer = () => {
        clearNopeTimer();
        runtime.nopeTimerId = setInterval(() => {
          remainingMs -= 100;
          progress.style.width = `${Math.max(0, (remainingMs / 3000) * 100)}%`;
          countdown.textContent = Math.max(0, Math.ceil(remainingMs / 1000));
          if (remainingMs <= 0) cleanup(null);
        }, 100);
      };
      startTimer();
    });
  }

  // =====================================================
  // ANIMASI ELEMEN KARTU + PEMILIH KARTU CURIAN
  // =====================================================
  const FX_SVGS = {
    KERNEL_PANIC: `<svg viewBox="0 0 100 100" class="fx-icon"><path d="M50 8 L62 32 L88 26 L70 48 L92 66 L64 66 L60 92 L46 70 L20 82 L32 56 L10 42 L36 36 Z" fill="#ff4d5e" stroke="#fff" stroke-width="4" stroke-linejoin="round"/><circle cx="50" cy="52" r="14" fill="#ffe066"/></svg>`,
    DEFUSE: `<svg viewBox="0 0 100 100" class="fx-icon"><circle cx="50" cy="50" r="24" fill="none" stroke="#47e39a" stroke-width="10" stroke-dasharray="14 8"/><rect x="26" y="40" width="48" height="20" rx="6" transform="rotate(-35 50 50)" fill="#fff" stroke="#47e39a" stroke-width="4"/><path d="M40 52 L47 59 L61 43" fill="none" stroke="#10b981" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
    SKIP: `<svg viewBox="0 0 100 100" class="fx-icon"><path d="M18 26 L48 50 L18 74 Z" fill="#3fe3ff" stroke="#fff" stroke-width="4" stroke-linejoin="round"/><path d="M52 26 L82 50 L52 74 Z" fill="#3fe3ff" stroke="#fff" stroke-width="4" stroke-linejoin="round"/></svg>`,
    ATTACK: `<svg viewBox="0 0 100 100" class="fx-icon"><path d="M58 6 L20 56 H48 L38 94 L80 42 H52 Z" fill="#ff9d2e" stroke="#fff" stroke-width="4" stroke-linejoin="round"/></svg>`,
    PEEK: `<svg viewBox="0 0 100 100" class="fx-icon"><circle cx="44" cy="44" r="24" fill="rgba(169,139,255,0.28)" stroke="#fff" stroke-width="6"/><line x1="62" y1="62" x2="86" y2="86" stroke="#a98bff" stroke-width="10" stroke-linecap="round"/><circle cx="36" cy="36" r="5" fill="#fff"/></svg>`,
    SHUFFLE: `<svg viewBox="0 0 100 100" class="fx-icon"><path d="M22 34 H44 L62 66 H80" fill="none" stroke="#8c9bff" stroke-width="8" stroke-linecap="round" stroke-linejoin="round"/><path d="M72 56 L84 66 L72 76" fill="none" stroke="#fff" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/><path d="M22 66 H44 L62 34 H80" fill="none" stroke="#3fe3ff" stroke-width="8" stroke-linecap="round" stroke-linejoin="round"/><path d="M72 24 L84 34 L72 44" fill="none" stroke="#fff" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
    FAVOR: `<svg viewBox="0 0 100 100" class="fx-icon"><path d="M18 36 H72 M60 24 L74 36 L60 48" fill="none" stroke="#3fe0c0" stroke-width="8" stroke-linecap="round" stroke-linejoin="round"/><path d="M82 64 H28 M40 52 L26 64 L40 76" fill="none" stroke="#fff" stroke-width="8" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
    NOPE: `<svg viewBox="0 0 100 100" class="fx-icon"><path d="M50 8 L86 24 V52 C86 72 68 86 50 94 C32 86 14 72 14 52 V24 Z" fill="#164e63" stroke="#22d3ee" stroke-width="6"/><path d="M34 36 L66 68 M66 36 L34 68" stroke="#fff" stroke-width="9" stroke-linecap="round"/></svg>`,
    COMBO: `<svg viewBox="0 0 100 100" class="fx-icon"><rect x="14" y="24" width="42" height="58" rx="6" fill="#0f766e" stroke="#fff" stroke-width="4"/><rect x="44" y="16" width="42" height="58" rx="6" fill="#14b8a6" stroke="#fff" stroke-width="4"/><path d="M22 48h17m-7-8 8 8-8 8m46 4H61m7-8-8 8 8 8" fill="none" stroke="#fef08a" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
    SUDO: `<svg viewBox="0 0 100 100" class="fx-icon"><path d="M20 72 L14 34 L38 50 L50 24 L62 50 L86 34 L80 72 Z" fill="#fbbf24" stroke="#f59e0b" stroke-width="5" stroke-linejoin="round"/></svg>`,
    FORK_BOMB: `<svg viewBox="0 0 100 100" class="fx-icon"><rect x="24" y="62" width="52" height="18" rx="4" fill="#f97316" stroke="#fff" stroke-width="4"/><rect x="30" y="40" width="40" height="18" rx="4" fill="#fb923c" stroke="#fff" stroke-width="4"/><rect x="36" y="18" width="28" height="18" rx="4" fill="#22d3ee" stroke="#fff" stroke-width="4"/><path d="M50 16V4m-8 8 8-8 8 8" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
    ROLLBACK: `<svg viewBox="0 0 100 100" class="fx-icon"><path d="M30 44 A24 24 0 1 1 34 68" fill="none" stroke="#22d3ee" stroke-width="9" stroke-linecap="round"/><path d="M20 30 L28 48 L46 40" fill="none" stroke="#fff" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
    GARBAGE: `<svg viewBox="0 0 100 100" class="fx-icon"><rect x="30" y="34" width="40" height="48" rx="6" fill="#a855f7" stroke="#fff" stroke-width="5"/><path d="M24 34 H76 M42 24 H58" stroke="#e9d5ff" stroke-width="6" stroke-linecap="round"/></svg>`,
    TORVALDS: `<svg viewBox="0 0 100 100" class="fx-icon"><rect x="12" y="18" width="76" height="64" rx="8" fill="#052e16" stroke="#4ade80" stroke-width="6"/><path d="M28 42 L42 50 L28 58 M50 60 H72" fill="none" stroke="#dcfce7" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
    TURING: `<svg viewBox="0 0 100 100" class="fx-icon"><circle cx="50" cy="50" r="36" fill="#075985" stroke="#7dd3fc" stroke-width="6"/><path d="M50 24 V50 L69 62" fill="none" stroke="#fff" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/><path d="M20 50 H8 M92 50 H80" stroke="#e0f2fe" stroke-width="5" stroke-linecap="round"/></svg>`,
  };

  const FX_META = {
    KERNEL_PANIC: { color: '#ff4d5e', shake: true, wait: 600 },
    DEFUSE:       { color: '#47e39a', wait: 700 },
    SKIP:         { color: '#3fe3ff', streaks: true, wait: 600 },
    ATTACK:       { color: '#fbbf24', shake: true, wait: 800 },
    PEEK:         { color: '#a98bff', wait: 750 },
    SHUFFLE:      { color: '#8c9bff', wait: 950 },
    FAVOR:        { color: '#3fe0c0', wait: 800 },
    NOPE:         { color: '#22d3ee', shake: true, wait: 750 },
    BUG:          { color: '#a3e635', streaks: true, wait: 950 },
    COOKIE:       { color: '#fb923c', streaks: true, wait: 950 },
    PHISHING:     { color: '#f472b6', streaks: true, wait: 950 },
    SPAM:         { color: '#e879f9', streaks: true, wait: 950 },
    COMBO:        { color: '#ffd84a', streaks: true, wait: 950 },
    SUDO:         { color: '#fbbf24', shake: true, wait: 850 },
    FORK_BOMB:    { color: '#f59e0b', streaks: true, wait: 800 },
    ROLLBACK:     { color: '#22d3ee', streaks: true, wait: 750 },
    GARBAGE:      { color: '#a855f7', wait: 750 },
    TORVALDS:     { color: '#d6aa59', accent: '#4ade80', wait: 1100 },
    TURING:       { color: '#d6aa59', accent: '#38bdf8', wait: 1200 },
  };

  const fxMeta = (type) => FX_META[type] || FX_META.COMBO;

  function seatEl(playerId) {
    return playerId === localPlayerId()
      ? $('player-avatar')
      : document.querySelector(`.bot-seat[data-bot-id="${playerId}"] .bot-avatar`);
  }

  function centerOf(el) {
    const r = el.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  }

  function cardLandingFx(type) {
    const pile = $('discard-pile');
    if (!pile) return;
    const point = centerOf(pile);
    const meta = fxMeta(type);
    const fx = document.createElement('div');
    fx.className = `kc-card-landing-fx is-${type.toLowerCase()}`;
    fx.style.left = `${point.x}px`;
    fx.style.top = `${point.y}px`;
    fx.style.setProperty('--c', meta.color);
    fx.style.setProperty('--accent', meta.accent || meta.color);
    fx.innerHTML = type === 'TORVALDS'
      ? '<div class="terminal-burst"><span class="terminal-burst-bar">&gt;_ TORVALDS</span><span class="terminal-burst-line"></span><span class="terminal-burst-line"></span><span class="terminal-burst-line"></span><span class="terminal-burst-cursor">&gt;_</span></div>'
      : '<span class="turing-burst-ring"></span><span class="turing-burst-ring"></span><span class="turing-burst-ring"></span><span class="turing-burst-core">T</span>';
    document.body.appendChild(fx);
    setTimeout(() => fx.remove(), 1500);
  }

  function makeFlyCard(src, w, h, cx, cy) {
    const img = document.createElement('img');
    img.src = src;
    img.onerror = () => {
      img.onerror = null;
      img.src = assetUrl(ASSETS.cardBack);
    };
    img.draggable = false;
    Object.assign(img.style, {
      position: 'fixed', zIndex: '130', left: `${cx - w / 2}px`, top: `${cy - h / 2}px`,
      width: `${w}px`, height: `${h}px`, objectFit: 'contain', pointerEvents: 'none',
      borderRadius: '8px', willChange: 'transform',
    });
    document.body.appendChild(img);
    return img;
  }

  function throwIfAborted(token) {
    if (token !== runtime.gameToken) throw new G.Aborted();
  }

  async function animateCardPlay(types, actorId) {
    G.Audio?.playCardSound(types);
    broadcastGameEvent({ kind: 'card-play', types, actorId });
    const token = runtime.gameToken;
    const fromEl = seatEl(actorId);
    const pile = $('discard-pile');
    if (!fromEl || !pile || !document.body.animate) return;

    const a = centerOf(fromEl);
    const p = centerOf(pile);
    const pileW = pile.getBoundingClientRect().width || 120;
    const stage = { x: window.innerWidth / 2, y: window.innerHeight * 0.44 };
    const w = Math.min(180, window.innerWidth * 0.36);
    const h = w * 1.4;
    const n = types.length;

    const anims = types.map((type, i) => {
      const off = (i - (n - 1) / 2) * (w * 0.62);
      const rot = (i - (n - 1) / 2) * 9;
      const meta = fxMeta(type);
      const el = makeFlyCard(assetUrl(ASSETS.cards[type]), w, h, stage.x, stage.y);
      el.style.boxShadow = `0 0 24px ${meta.color}, 0 0 46px ${meta.accent || meta.color}`;
      const anim = el.animate([
        { transform: `translate(${a.x - stage.x}px, ${a.y - stage.y}px) scale(${56 / w}) rotate(-14deg)`, opacity: 0.2 },
        { transform: `translate(${off}px, 0) scale(1) rotate(${rot}deg)`, opacity: 1, offset: 0.38, easing: 'cubic-bezier(.2,.9,.2,1)' },
        { transform: `translate(${off}px, -6px) scale(1.04) rotate(${rot}deg)`, opacity: 1, offset: 0.74 },
        { transform: `translate(${p.x - stage.x}px, ${p.y - stage.y}px) scale(${pileW / w}) rotate(2deg)`, opacity: 1 },
      ], { duration: 1050, delay: i * 110, easing: 'ease-in', fill: 'both' });
      return anim.finished.catch(() => {}).then(() => el.remove());
    });
    await Promise.all(anims);
    throwIfAborted(token);
    if (types.includes('TORVALDS')) cardLandingFx('TORVALDS');
  }

  function deckShuffleFx() {
    const deck = $('deck-draw-btn');
    if (!deck || !deck.animate) return;
    deck.classList.remove('deck-shuffle');
    void deck.offsetWidth;
    deck.classList.add('deck-shuffle');
    setTimeout(() => deck.classList.remove('deck-shuffle'), 950);
    const c = centerOf(deck);
    for (let i = 0; i < 6; i++) {
      const img = makeFlyCard(assetUrl(ASSETS.cardBack), 56, 78, c.x, c.y);
      const side = i % 2 ? 1 : -1;
      const dist = 70 + (i >> 1) * 28;
      img.animate([
        { transform: 'translate(0,0) rotate(0deg)', opacity: 0 },
        { transform: `translate(${side * dist}px, ${-10 - i * 4}px) rotate(${side * (14 + i * 3)}deg)`, opacity: 1, offset: 0.35 },
        { transform: `translate(${-side * dist * 0.4}px, ${i * 3}px) rotate(${-side * 8}deg)`, opacity: 1, offset: 0.7 },
        { transform: 'translate(0,0) rotate(0deg)', opacity: 0 },
      ], { duration: 900, delay: i * 50, easing: 'ease-in-out', fill: 'both' }).finished.catch(() => {}).then(() => img.remove());
    }
  }

  function deckScanFx() {
    const deck = $('deck-draw-btn');
    if (!deck) return;
    deck.classList.add('deck-scan');
    setTimeout(() => deck.classList.remove('deck-scan'), 2000);
  }

  function flyBackBetween(fromId, toId, color) {
    const from = seatEl(fromId);
    const to = seatEl(toId);
    if (!from || !to || !document.body.animate) return;
    const a = centerOf(from);
    const b = centerOf(to);
    const img = makeFlyCard(assetUrl(ASSETS.cardBack), 52, 73, a.x, a.y);
    img.style.boxShadow = `0 0 26px ${color}`;
    img.animate([
      { transform: 'translate(0,0) scale(.6) rotate(-10deg)', opacity: 0 },
      { transform: `translate(${(b.x - a.x) * 0.5}px, ${(b.y - a.y) * 0.5 - 50}px) scale(1.2) rotate(8deg)`, opacity: 1, offset: 0.5 },
      { transform: `translate(${b.x - a.x}px, ${b.y - a.y}px) scale(.5) rotate(0deg)`, opacity: 0.2 },
    ], { duration: 700, easing: 'cubic-bezier(.3,.7,.3,1)', fill: 'both' }).finished.catch(() => {}).then(() => img.remove());
  }

  function cardFx(type, ctx = {}) {
    G.Audio?.playEffect(type);
    broadcastGameEvent({
      kind: 'card-fx',
      type,
      actorId: ctx.actorId ?? null,
      targetId: ctx.targetId ?? null,
    });
    const meta = fxMeta(ctx.colorType || type);
    const svgMarkup = FX_SVGS[type] || FX_SVGS.COMBO;
    const isTargetingOpponent = ctx.targetId != null && ctx.targetId !== localPlayerId();
    const hitHumanScreen = ctx.targetId === localPlayerId() || (type === 'KERNEL_PANIC' && ctx.actorId === localPlayerId());

    if (isTargetingOpponent) {
      const targetEl = seatEl(ctx.targetId);
      if (targetEl) {
        const c = centerOf(targetEl);
        const fx = document.createElement('div');
        fx.className = 'kc-target-fx';
        fx.style.setProperty('--c', meta.color);
        fx.style.left = `${c.x}px`;
        fx.style.top = `${c.y}px`;
        fx.innerHTML = `<span class="fx-ring"></span>${svgMarkup}`;
        document.body.appendChild(fx);
        setTimeout(() => fx.remove(), 1000);
      }
    }

    if (hitHumanScreen || (!isTargetingOpponent && (type === 'SKIP' || type === 'DEFUSE' || type === 'NOPE' || type === 'ROLLBACK' || type === 'SHUFFLE' || type === 'GARBAGE' || type === 'PEEK'))) {
      const el = document.createElement('div');
      el.className = 'kc-fx';
      el.style.setProperty('--c', meta.color);

      if (meta.streaks) {
        for (let i = 0; i < 8; i++) {
          const s = document.createElement('span');
          s.className = 'streak';
          s.style.top = `${8 + Math.random() * 84}%`;
          s.style.animationDelay = `${i * 45}ms`;
          el.appendChild(s);
        }
      }

      const wrap = document.createElement('div');
      wrap.className = 'fx-screen-icon';
      wrap.innerHTML = svgMarkup;
      el.appendChild(wrap);
      document.body.appendChild(el);
      setTimeout(() => el.remove(), 1150);

      const game = $('game-screen');
      if (meta.shake && game && hitHumanScreen) {
        game.classList.remove('kc-shake');
        void game.offsetWidth;
        game.classList.add('kc-shake');
        setTimeout(() => game.classList.remove('kc-shake'), 650);
      }
    }

    if (type === 'SHUFFLE' || type === 'GARBAGE') deckShuffleFx();
    if (type === 'PEEK') deckScanFx();
    if (type === 'TURING') cardLandingFx('TURING');
    if ((type === 'FAVOR' || type === 'SUDO') && ctx.actorId != null && ctx.targetId != null) flyBackBetween(ctx.actorId, ctx.targetId, meta.color);
    if (type === 'COMBO' && ctx.actorId != null && ctx.targetId != null) flyBackBetween(ctx.actorId, ctx.targetId, meta.color);
    return G.delay(meta.wait || 650);
  }

  G.isNopeWindowOpen = () => typeof activeNopeResolver === 'function';
  G.resolveActiveNope = resolveActiveNope;
  G.animateCardPlay = animateCardPlay;
  G.cardFx = cardFx;
  G.showSudoPicker = showSudoPicker;
  G.showGarbagePicker = showGarbagePicker;
  G.showStealPicker = showStealPicker;
  G.cancelStealPicker = cancelStealPicker;
  G.notify = notify;
  G.triggerPlayerFx = triggerPlayerFx;
  G.clearPlayerFx = clearPlayerFx;
  G.createCardFace = createCardFace;
  G.renderRulesCards = renderRulesCards;
  G.renderRulesEnvironments = renderRulesEnvironments;
  G.setupDeckArt = setupDeckArt;
  G.clearNopeTimer = clearNopeTimer;
  G.clearKpTimer = clearKpTimer;
  G.hideAllModals = hideAllModals;
  G.renderAll = renderAll;
  G.animateCardTransfer = animateCardTransfer;
  G.animateCardDraw = animateCardDraw;
  G.layoutHandCards = layoutHandCards;
  G.askHumanDefuse = askHumanDefuse;
  G.showTorvaldsTerminal = showTorvaldsTerminal;
  G.chooseEnvironment = chooseEnvironment;
  G.showPeekModal = showPeekModal;
  G.showDefuseModal = showDefuseModal;
  G.chooseTargetModal = chooseTargetModal;
  G.askHumanToGiveFavorCard = askHumanToGiveFavorCard;
  G.askHumanNope = askHumanNope;
  renderRulesEnvironments();
  renderRulesCards();
})();