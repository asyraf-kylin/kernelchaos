(() => {
  const G = window.Game;
  const {
    $,
    ASSETS,
    CARD_TYPES,
    ENVIRONMENTS,
    ENV_CYCLE_TURNS,
    NORMAL_CYCLE_TURNS,
    assetUrl,
    delay,
    hideAllModals,
    layoutHandCards,
    makeCard,
    renderAll,
    run,
    runtime,
    setupDeckArt,
    shuffleArray,
    triggerPlayerFx,
    showPeekModal,
    showDefuseModal,
    chooseTargetModal,
    askHumanToGiveFavorCard,
    askHumanNope,
  } = G;

  const NEW_SPECIAL_TYPES = ['SUDO', 'FORK_BOMB', 'ROLLBACK', 'GARBAGE', 'TORVALDS', 'TURING'];
  const DEADLOCK_LOCKED_TYPES = ['FAVOR', 'SUDO', 'ATTACK', 'FORK_BOMB'];
  const ENV_IDS = Object.keys(ENVIRONMENTS);

  function pickRandomEnv(excludeId = null) {
    const pool = ENV_IDS.filter((id) => id !== excludeId);
    return pool[Math.floor(Math.random() * pool.length)] || ENV_IDS[0];
  }

  function createInitialEnvState() {
    return {
      id: 'NORMAL',
      turnsLeft: NORMAL_CYCLE_TURNS,
      roundTurnsCompleted: 0,
      priorityBonusPlayerId: null,
    };
  }

  function getActiveEnvId() {
    return runtime.state?.env?.id || 'NORMAL';
  }

  function isDeadlockLockedCard(card) {
    if (!card || getActiveEnvId() !== 'DEADLOCK') return false;
    const meta = CARD_TYPES[card.type];
    return !!meta && (meta.category === 'combo' || DEADLOCK_LOCKED_TYPES.includes(card.type));
  }
  G.isDeadlockLockedCard = isDeadlockLockedCard;

  function isForkLockedCard(card) {
    return CARD_TYPES[card?.type]?.category === 'action' &&
      card.type !== 'TORVALDS' &&
      card.type !== 'TURING';
  }
  G.isForkLockedCard = isForkLockedCard;

  function chooseBotEnvironmentId() {
    const choices = Object.keys(ENVIRONMENTS).filter((id) => id !== getActiveEnvId());
    return choices[Math.floor(Math.random() * choices.length)] || 'NORMAL';
  }

  function resolveTargetName(player, name) {
    const normalized = String(name || '').trim().replace(/^["']|["']$/g, '').toLocaleLowerCase();
    if (!normalized) return null;
    const candidates = runtime.state.players.filter((target) =>
      target.alive && target.id !== player.id && target.hand.length > 0
    );
    const byId = /^\d+$/.test(normalized)
      ? candidates.find((target) => target.id === Number(normalized))
      : null;
    const matchingNames = candidates.filter((target) => target.name.toLocaleLowerCase() === normalized);
    return byId || (matchingNames.length === 1 ? matchingNames[0] : null);
  }

  function parseTorvaldsCommand(input, player, mode = 'turn') {
    const text = String(input || '').trim();
    const separator = text.search(/\s/);
    const command = (separator < 0 ? text : text.slice(0, separator)).toLocaleLowerCase().replace(/_/g, '-');
    let argument = separator < 0 ? '' : text.slice(separator).trim();
    if ((argument.startsWith('"') && argument.endsWith('"')) || (argument.startsWith("'") && argument.endsWith("'"))) {
      argument = argument.slice(1, -1);
    }

    if (mode === 'reaction') {
      if (command === 'firewall' || command === 'nope') return { kind: 'reaction', cardType: 'NOPE' };
      if (command === 'rollback' || command === 'system-rollback') return { kind: 'reaction', cardType: 'ROLLBACK' };
      return null;
    }
    if (mode === 'patch') return command === 'patch' || command === 'defuse' ? { kind: 'patch', cardType: 'DEFUSE' } : null;
    if (mode !== 'turn') return null;

    const actions = {
      continue: 'SKIP',
      skip: 'SKIP',
      ddos: 'ATTACK',
      attack: 'ATTACK',
      'git-log': 'PEEK',
      peek: 'PEEK',
      rehash: 'SHUFFLE',
      shuffle: 'SHUFFLE',
      'pull-request': 'FAVOR',
      favor: 'FAVOR',
      sudo: 'SUDO',
      'stack-overflow': 'FORK_BOMB',
      'fork-bomb': 'FORK_BOMB',
      'garbage-collector': 'GARBAGE',
      garbage: 'GARBAGE',
      bug: 'BUG',
      cookie: 'COOKIE',
      phishing: 'PHISHING',
      spam: 'SPAM',
      steal: 'BUG',
    };

    if (command === 'env' || command === 'environment' || command === 'turing') {
      const requested = argument.toLocaleUpperCase().replace(/[\s-]+/g, '_');
      const env = Object.values(ENVIRONMENTS).find((candidate) =>
        candidate.id === requested || candidate.name.toLocaleUpperCase().replace(/[\s-]+/g, '_') === requested
      );
      return env ? { kind: 'environment', environmentId: env.id } : null;
    }

    const cardType = actions[command];
    if (!cardType) return null;
    if (['FAVOR', 'SUDO', 'BUG', 'COOKIE', 'PHISHING', 'SPAM'].includes(cardType)) {
      const target = resolveTargetName(player, argument);
      if (!target) return null;
      if (['BUG', 'COOKIE', 'PHISHING', 'SPAM'].includes(cardType)) {
        return { kind: 'combo', cardType, targetId: target.id };
      }
      return { kind: 'action', cardType, targetId: target.id };
    }
    return { kind: 'action', cardType, targetId: null };
  }

  function setTorvaldsTyping(playerId) {
    if (!runtime.state) return;
    runtime.state.torvaldsTypingPlayerId = playerId;
    renderAll();
  }

  async function getTorvaldsCommand(player, mode = 'turn', error = '') {
    const state = runtime.state;
    setTorvaldsTyping(player.id);
    try {
      if (player.isBot) {
        await delay(700);
        if (mode === 'reaction') return 'firewall';
        if (mode === 'patch') return 'patch';
        if (getActiveEnvId() === 'DEADLOCK') return 'continue';
        const target = runtime.state.players.find((candidate) =>
          candidate.alive && candidate.id !== player.id && candidate.hand.length > 0
        );
        return target ? `steal ${target.id}` : 'continue';
      }
      if (isOnline() && isHost() && player.id !== localPlayerId()) {
        return await requestRemoteTorvaldsCommand(player, mode, error);
      }
      return await G.showTorvaldsTerminal({ mode, error });
    } finally {
      if (state && runtime.state === state && state.torvaldsTypingPlayerId === player.id) {
        setTorvaldsTyping(null);
      }
    }
  }

  function setEnvironment(environmentId) {
    const env = ENVIRONMENTS[environmentId];
    if (!env || !runtime.state) return false;
    runtime.state.env = {
      id: environmentId,
      turnsLeft: environmentId === 'NORMAL' ? NORMAL_CYCLE_TURNS : ENV_CYCLE_TURNS,
      roundTurnsCompleted: 0,
      priorityBonusPlayerId: null,
      prioritySchedulePending: environmentId === 'PRIORITY',
    };
    G.Audio?.playEffect('ENV_SHIFT');
    return true;
  }

  function getFifoAllowedUid(player) {
    if (!player || !Array.isArray(player.hand)) return null;
    const queueable = player.hand
      .filter((c) => {
        const cat = CARD_TYPES[c.type]?.category;
        return cat === 'action' || cat === 'combo';
      })
      .sort((a, b) => a.uid - b.uid);
    return queueable.length > 0 ? queueable[0].uid : null;
  }
  G.getFifoAllowedUid = getFifoAllowedUid;

  function clearRrTimer() {
    if (runtime.rrTimerId) {
      clearInterval(runtime.rrTimerId);
      runtime.rrTimerId = null;
    }
  }
  G.clearRrTimer = clearRrTimer;

  function syncRoundRobinTimer() {
    const st = runtime.state;
    const rrWrap = $('rr-timer-wrap');
    const rrBar = $('rr-timer-bar');
    const rrText = $('rr-timer-text');

    if (!st || st.gameOver || getActiveEnvId() !== 'ROUND_ROBIN') {
      clearRrTimer();
      runtime._rrTrackingKey = null;
      if (rrWrap) rrWrap.classList.add('hidden');
      return;
    }

    const cur = st.players[st.currentPlayerIdx];
    const isMyTurn = cur && cur.alive && cur.id === localPlayerId();
    if (!isMyTurn) {
      clearRrTimer();
      runtime._rrTrackingKey = null;
      if (rrWrap) rrWrap.classList.add('hidden');
      return;
    }

    if (rrWrap) rrWrap.classList.remove('hidden');

    const turnKey = `${cur.id}_${st.env.turnsLeft}_${st.turnsRemaining}_${st.deck.length}`;
    if (runtime._rrTrackingKey !== turnKey) {
      runtime._rrTrackingKey = turnKey;
      runtime._rrRemainingMs = 5000;
    }

    const hasModalOpen =
      !$('modal-nope')?.classList.contains('hidden') ||
      !$('modal-kp-countdown')?.classList.contains('hidden') ||
      !$('modal-defuse')?.classList.contains('hidden') ||
      !$('modal-target')?.classList.contains('hidden') ||
      !$('modal-give-card')?.classList.contains('hidden') ||
      !$('modal-peek')?.classList.contains('hidden');

    if (st.busy || hasModalOpen) return;

    if (!runtime.rrTimerId) {
      runtime.rrTimerId = setInterval(() => {
        const s = runtime.state;
        if (!s || s.gameOver || getActiveEnvId() !== 'ROUND_ROBIN') {
          clearRrTimer();
          return;
        }
        const activeP = s.players[s.currentPlayerIdx];
        if (!activeP || !activeP.alive || activeP.id !== localPlayerId()) {
          clearRrTimer();
          return;
        }
        const modalPaused =
          !$('modal-nope')?.classList.contains('hidden') ||
          !$('modal-kp-countdown')?.classList.contains('hidden') ||
          !$('modal-defuse')?.classList.contains('hidden') ||
          !$('modal-target')?.classList.contains('hidden') ||
          !$('modal-give-card')?.classList.contains('hidden') ||
          !$('modal-peek')?.classList.contains('hidden');

        if (s.busy || modalPaused) return;

        runtime._rrRemainingMs = Math.max(0, (runtime._rrRemainingMs ?? 5000) - 100);
        const pct = (runtime._rrRemainingMs / 5000) * 100;
        if (rrBar) {
          rrBar.style.width = `${pct}%`;
          rrBar.className = `h-full transition-all duration-100 ${runtime._rrRemainingMs <= 1600 ? 'bg-rose-500' : 'bg-amber-400'}`;
        }
        if (rrText) {
          rrText.textContent = `${(runtime._rrRemainingMs / 1000).toFixed(1)}s`;
        }

        if (runtime._rrRemainingMs <= 0) {
          clearRrTimer();
          runtime._rrTrackingKey = null;
          run(handlePlayerDraw);
        }
      }, 100);
    }
  }
  G.syncRoundRobinTimer = syncRoundRobinTimer;

  function buildActionDeck() {
    const types = [
      'SKIP', 'ATTACK', 'PEEK', 'SHUFFLE', 'FAVOR', 'NOPE', 'BUG', 'COOKIE', 'PHISHING', 'SPAM',
      ...NEW_SPECIAL_TYPES,
    ];
    const deck = [];
    for (const t of types) {
      const count = NEW_SPECIAL_TYPES.includes(t) ? 2 : 4;
      for (let i = 0; i < count; i++) deck.push(makeCard(t));
    }
    return shuffleArray(deck);
  }

  function clearKnownTops() {
    if (!runtime.state) return;
    runtime.state.players.forEach((p) => {
      p.knownTop = null;
      p.knownTop3 = null;
    });
  }

  function isOnline() { return runtime.mode === 'online-host' || runtime.mode === 'online-guest'; }
  function isHost() { return runtime.mode === 'online-host'; }

  function sendGuestIntent(intent) {
    const state = runtime.state;
    if (!state || state.gameOver || state.busy || !isOnline() || isHost()) return false;

    const sent = G.online?.sendIntent?.(intent);
    if (!sent) {
      state.busy = false;
      renderAll();
      G.online?.setStatus?.('Koneksi ke host tidak tersedia. Coba lagi.', true);
      return false;
    }

    state.busy = true;
    state.selectedCardUids = [];
    renderAll();
    return true;
  }
  function localPlayerId() { return (typeof runtime.myPlayerId === 'number') ? runtime.myPlayerId : 0; }
  function localPlayer() { return runtime.state?.players?.find(p => p.id === localPlayerId()) || runtime.state?.players?.[0]; }

  function showNameRequiredModal() {
    const m = $('modal-name-required'); if (m) m.classList.remove('hidden');
    const inp = $('player-name-input'); if (inp) { inp.focus(); inp.classList.add('border-rose-500'); }
    const err = $('player-name-error'); if (err) { err.textContent = 'Nama wajib diisi dulu.'; err.classList.remove('hidden'); }
  }
  function hideNameRequiredModal() { const m = $('modal-name-required'); if (m) m.classList.add('hidden'); }
  function hasValidName() {
    const inp = $('player-name-input');
    const nm = G.normalizePlayerName ? G.normalizePlayerName(inp ? inp.value : runtime.playerName || '') : String((inp ? inp.value : runtime.playerName) || '').trim();
    return !!nm;
  }
  function requirePlayerName() {
    if (hasValidName()) {
      clearNameError();
      return true;
    }
    showNameRequiredModal();
    return false;
  }
  function saveProfileFromInputs() {
    const inp = $('player-name-input');
    const nm = G.normalizePlayerName ? G.normalizePlayerName(inp ? inp.value : runtime.playerName || '') : String((inp ? inp.value : runtime.playerName) || '').trim();
    if (nm) {
      runtime.playerName = nm;
      localStorage.setItem('ie_player_name', nm);
      clearNameError();
    }
    return nm;
  }
  G.requirePlayerName = requirePlayerName;
  G.saveProfileFromInputs = saveProfileFromInputs;
  G.showScreen = showScreen;

  function showScreen(name) {
    hideNameRequiredModal();
    $('lobby-screen').classList.toggle('hidden', name !== 'menu');
    $('ai-settings-screen').classList.toggle('hidden', name !== 'ai');
    $('online-screen')?.classList.toggle('hidden', name !== 'online');
    $('game-screen').classList.toggle('hidden', name !== 'game');
    $('main-header').classList.toggle('hidden', name !== 'ai' && name !== 'online');
    document.body.classList.toggle('in-game', name === 'game');
    if (name !== 'game') {
      clearRrTimer();
      hideSpectatorBar();
    }
    if (G.Audio) G.Audio.play(name === 'game' ? 'game' : 'lobby');
  }

  function startNewGame() {
    runtime.mode = 'local';
    runtime.myPlayerId = 0;
    runtime.gameToken++;
    clearRrTimer();
    hideAllModals();
    hideSpectatorBar();
    runtime.uidCounter = 1;
    runtime.playerFx = {};
    runtime.knownHandUids = new Set();
    runtime.lastTurnPlayerId = null;
    runtime.lastEnvId = null;
    runtime.dragCardUid = null;

    const nameInput = $('player-name-input');
    const pickedName = (window.Game.normalizePlayerName ? window.Game.normalizePlayerName(nameInput ? nameInput.value : runtime.playerName || '') : (nameInput ? nameInput.value : runtime.playerName || '').trim());
    runtime.playerName = (window.Game.isValidPlayerName && window.Game.isValidPlayerName(pickedName)) ? pickedName : (runtime.playerName || 'Player');
    localStorage.setItem('ie_player_name', runtime.playerName);

    showScreen('game');

    const players = [{ id: 0, name: runtime.playerName, avatarUrl: runtime.playerAvatar || '', isBot: false, alive: true, hand: [], knownTop: null, knownTop3: null, forkLocked: false }];
    for (let i = 0; i < runtime.selectedBotCount; i++) {
      const profile = (window.Game.BOT_PROFILES && window.Game.BOT_PROFILES[i]) || { name: `Bot-${i + 1}`, avatar: '' };
      const avatarUrl = profile.avatar ? (profile.avatar.startsWith('data:') || profile.avatar.startsWith('http') ? profile.avatar : (window.Game.ASSET_BASE + profile.avatar)) : '';
      players.push({ id: i + 1, name: profile.name || `Bot-${i + 1}`, avatarUrl, isBot: true, alive: true, hand: [], knownTop: null, knownTop3: null, forkLocked: false });
    }

    const deck = buildActionDeck();
    for (const p of players) {
      p.hand.push(makeCard('DEFUSE'));
      for (let i = 0; i < 7; i++) p.hand.push(deck.shift());
    }

    const extraDefuse = Math.min(2, Math.max(0, 6 - players.length));
    for (let i = 0; i < extraDefuse; i++) deck.push(makeCard('DEFUSE'));

    const kpCount = players.length - 1;
    for (let i = 0; i < kpCount; i++) deck.push(makeCard('KERNEL_PANIC'));
    shuffleArray(deck);

    runtime.state = {
      players,
      deck,
      discard: [],
      currentPlayerIdx: Math.floor(Math.random() * players.length),
      turnsRemaining: 1,
      busy: false,
      selectedCardUids: [],
      gameOver: false,
      env: createInitialEnvState(),
    };

    renderAll();
    if (runtime.state.players[runtime.state.currentPlayerIdx].isBot) {
      run(async () => {
        await delay(650);
        await runBotTurnStep();
      });
    }
  }

  function getPlayerById(id) {
    return runtime.state.players.find((p) => p.id === id);
  }

  function removeCardFromHand(playerId, uid) {
    const p = getPlayerById(playerId);
    if (!p) return null;
    const idx = p.hand.findIndex((c) => c.uid === uid);
    if (idx === -1) return null;
    return p.hand.splice(idx, 1)[0];
  }

  async function playComboPair(actorId, targetId, cardType, virtualCard = null) {
    const state = runtime.state;
    const gameToken = runtime.gameToken;
    const actor = getPlayerById(actorId);
    const target = getPlayerById(targetId);
    if (!actor || !target || !actor.alive || !target.alive || target.id === actor.id) return false;
    if (target.hand.length === 0 || !G.isComboType(cardType)) return false;
    if (getActiveEnvId() === 'DEADLOCK') return false;

    const pairs = actor.hand.filter((c) => c.type === cardType).sort((a, b) => a.uid - b.uid);
    if (!virtualCard && pairs.length < 2) return false;
    if (virtualCard && (virtualCard.type !== 'TORVALDS' || !actor.hand.some((c) => c.uid === virtualCard.uid))) return false;

    if (getActiveEnvId() === 'FIFO') {
      const allowedUid = getFifoAllowedUid(actor);
      if (allowedUid !== null && (virtualCard ? virtualCard.uid : pairs[0].uid) !== allowedUid) return false;
    }

    const pair = virtualCard ? [virtualCard] : pairs.slice(0, 2);

    state.busy = true;
    state.selectedCardUids = [];
    actor.hand = actor.hand.filter((c) => !pair.some((played) => played.uid === c.uid));
    renderAll();

    await G.animateCardPlay(pair.map((played) => played.type), actorId);
    state.discard.push(...pair);
    triggerPlayerFx(actorId, 'favor', 1500);
    triggerPlayerFx(targetId, 'favor', 1500);
    renderAll();

    const cancelled = await resolveNopeChain(actorId, `pasangan ${CARD_TYPES[cardType].name}`, 'COMBO', virtualCard);
    if (cancelled || !target.alive || target.hand.length === 0) {
      state.busy = false;
      renderAll();
      return true;
    }

    await G.cardFx('COMBO', { actorId, targetId, colorType: cardType });
    const actorIsRemoteGuest = isOnline() && isHost() && !actor.isBot && actor.id !== localPlayerId();
    let pickedIndex;
    if (actorIsRemoteGuest) {
      pickedIndex = await requestRemoteComboPick(actor, target.name, target.hand.length);
    } else if (actor.isBot) {
      pickedIndex = Math.floor(Math.random() * target.hand.length);
      const selectedCard = target.hand[pickedIndex];
      const targetIsRemoteGuest = isOnline() && isHost() && !target.isBot && target.id !== localPlayerId();
      if (targetIsRemoteGuest) {
        await requestRemoteComboReveal(actor, target, pickedIndex);
      } else if (selectedCard && !target.isBot) {
        await G.showStealPicker({
          count: target.hand.length,
          targetName: target.name,
          thiefName: actor.name,
          autoPickIndex: pickedIndex,
          autoCardType: selectedCard.type,
        });
      }
    } else {
      pickedIndex = await G.showStealPicker({
          count: target.hand.length,
          targetName: target.name,
          getCardType: (index) => target.hand[index]?.type,
        });
    }
    if (gameToken !== runtime.gameToken || runtime.state !== state) return false;
    if (!target.alive || target.hand.length === 0) {
      state.busy = false;
      renderAll();
      return true;
    }
    const idx = Number.isInteger(pickedIndex) && pickedIndex >= 0 && pickedIndex < target.hand.length
      ? pickedIndex
      : Math.floor(Math.random() * target.hand.length);
    const stolen = target.hand[idx];
    if (!stolen) {
      state.busy = false;
      renderAll();
      return true;
    }
    if (G.animateCardTransfer) {
      await G.animateCardTransfer(stolen.type, targetId, actorId, { revealForBot: true });
    }
    target.hand.splice(idx, 1);
    actor.hand.push(stolen);
    triggerPlayerFx(actorId, 'favor', 1200);
    triggerPlayerFx(targetId, 'favor', 1200);
    state.busy = false;
    renderAll();
    return true;
  }

  function giveCardTo(targetGiverId, receiverId, cardUid) {
    const giver = getPlayerById(targetGiverId);
    const receiver = getPlayerById(receiverId);
    const idx = giver.hand.findIndex((c) => c.uid === cardUid);
    if (idx === -1) return null;
    const [card] = giver.hand.splice(idx, 1);
    receiver.hand.push(card);
    return card;
  }

  function chooseBotFavorCardToGive(bot) {
    const priority = {
      DEFUSE: 100, SUDO: 90, NOPE: 80, ROLLBACK: 80, ATTACK: 70, FORK_BOMB: 70,
      SKIP: 60, GARBAGE: 55, SHUFFLE: 50, PEEK: 40, FAVOR: 35,
      BUG: 10, COOKIE: 10, PHISHING: 10, SPAM: 10, KERNEL_PANIC: 0,
    };
    let best = bot.hand[0];
    for (const c of bot.hand) {
      if ((priority[c.type] ?? 20) < (priority[best.type] ?? 20)) best = c;
    }
    const low = bot.hand.filter((c) => (priority[c.type] ?? 20) <= (priority[best.type] ?? 20) + 10);
    return low[Math.floor(Math.random() * low.length)] || best;
  }

  async function playActionCard(playerId, card, forcedTargetId = null) {
    const state = runtime.state;
    const player = getPlayerById(playerId);
    const cardMeta = CARD_TYPES[card.type];
    if (!player || !cardMeta) return;
    let targetId = null;

    if (player.forkLocked && isForkLockedCard(card)) {
      renderAll();
      return;
    }

    if (isDeadlockLockedCard(card)) {
      renderAll();
      return;
    }

    if (getActiveEnvId() === 'FIFO' && (cardMeta.category === 'action' || cardMeta.category === 'combo')) {
      const allowedUid = getFifoAllowedUid(player);
      if (allowedUid !== null && card.uid !== allowedUid) {
        renderAll();
        return;
      }
    }

    state.busy = true;

    let effectType = card.type;
    let environmentId = null;
    let torvaldsCombo = null;
    if (card.type === 'TORVALDS') {
      renderAll();
      let parsed = null;
      let error = '';
      while (!parsed) {
        const command = await getTorvaldsCommand(player, 'turn', error);
        if (command === null) {
          state.busy = false;
          renderAll();
          return;
        }
        parsed = parseTorvaldsCommand(command, player);
        if (parsed && parsed.cardType && isDeadlockLockedCard({ type: parsed.cardType })) {
          parsed = null;
          error = 'DEADLOCK mengunci kartu target, serangan, dan kombo.';
        }
        if (!parsed && !error) error = 'Perintah atau target tidak valid. Coba lagi.';
      }
      if (parsed.kind === 'combo') {
        torvaldsCombo = parsed;
        effectType = parsed.cardType;
        forcedTargetId = parsed.targetId;
      }
      if (parsed.kind === 'environment') {
        effectType = 'TURING';
        environmentId = parsed.environmentId;
      } else if (parsed.kind !== 'combo') {
        effectType = parsed.cardType;
        forcedTargetId = parsed.targetId;
      }
    }

    let raceSwapped = false;
    if (getActiveEnvId() === 'RACE_CONDITION' && cardMeta.category === 'action') {
      const topDiscardAction = [...state.discard].reverse()
        .find((discarded) =>
          CARD_TYPES[discarded.type]?.category === 'action' && discarded.type !== 'TORVALDS'
        );
      if (topDiscardAction && topDiscardAction.type !== effectType && Math.random() < 0.5) {
        effectType = topDiscardAction.type;
        raceSwapped = true;
      }
    }
    if (raceSwapped) triggerPlayerFx(player.id, 'nope', 1400);

    if (torvaldsCombo && !raceSwapped) {
      state.busy = false;
      const played = await playComboPair(playerId, torvaldsCombo.targetId, torvaldsCombo.cardType, card);
      if (player.isBot && !state.gameOver) {
        await delay(850);
        await runBotTurnStep();
      }
      return played;
    }

    if (effectType === 'TURING' && environmentId === null) {
      renderAll();
      if (player.isBot) {
        environmentId = chooseBotEnvironmentId();
      } else if (isOnline() && isHost() && player.id !== localPlayerId()) {
        environmentId = await requestRemoteEnvironment(player);
      } else {
        environmentId = await G.chooseEnvironment();
      }
      if (!environmentId || !ENVIRONMENTS[environmentId]) {
        state.busy = false;
        renderAll();
        return;
      }
    }

    const meta = CARD_TYPES[effectType] || cardMeta;
    if (effectType === 'FAVOR' || effectType === 'SUDO') {
      const others = state.players.filter((p) => p.alive && p.id !== player.id && p.hand.length > 0);
      if (others.length === 0) {
        state.busy = false;
        renderAll();
        return;
      }
      if (forcedTargetId !== null && others.some((p) => p.id === forcedTargetId)) {
        targetId = forcedTargetId;
      } else if (player.id === localPlayerId()) {
        renderAll();
        const modalTitle = effectType === 'SUDO' ? 'SUDO // ROOT ACCESS' : 'PULL REQUEST / FAVOR';
        const modalDesc = effectType === 'SUDO'
          ? 'Pilih lawan untuk mengambil 1 kartu pilihannya secara paksa (Kebal Firewall).'
          : 'Pilih lawan yang akan diminta 1 kartu. (Sesuai aturan: lawan memilih kartu apa yang diberikan.)';
        targetId = await chooseTargetModal(modalTitle, modalDesc);
        if (targetId === null) {
          state.busy = false;
          renderAll();
          return;
        }
      } else {
        const sortedTargets = [...others].sort(
          (a, b) => (b.isBot ? 0 : 1) - (a.isBot ? 0 : 1) || b.hand.length - a.hand.length
        );
        targetId = (Math.random() < 0.75 ? sortedTargets[0] : others[Math.floor(Math.random() * others.length)]).id;
      }
      triggerPlayerFx(player.id, 'favor', 1600);
      triggerPlayerFx(targetId, effectType === 'SUDO' ? 'attack' : 'favor', 1600);
    }

    if (effectType === 'GARBAGE') {
      const actionDiscard = state.discard.filter((c) => CARD_TYPES[c.type]?.category === 'action');
      if (actionDiscard.length === 0) {
        state.busy = false;
        renderAll();
        return;
      }
    }

    removeCardFromHand(player.id, card.uid);
    renderAll();
    await G.animateCardPlay([card.type], player.id);
    state.discard.push(card);
    renderAll();

    const actionLabel = raceSwapped ? `${meta.name} (Race Condition)` : meta.name;
    const cancelled = effectType === 'SUDO'
      ? false
      : await resolveNopeChain(player.id, actionLabel, effectType, card);

    if (cancelled) {
      state.busy = false;
      renderAll();
      if (player.isBot) {
        await delay(600);
        await runBotTurnStep();
      }
      return;
    }

    if (effectType !== 'ATTACK' && effectType !== 'FORK_BOMB') {
      await G.cardFx(effectType, { actorId: player.id, targetId });
    }

    if (effectType === 'SKIP') {
      await endSingleTurn();
      return;
    }

    if (effectType === 'ATTACK' || effectType === 'FORK_BOMB') {
      player.forkLocked = false;
      state.turnsRemaining = effectType === 'ATTACK' && state.turnsRemaining > 1
        ? state.turnsRemaining + 2
        : 2;
      advanceToNextAlivePlayer();
      const victim = state.players[state.currentPlayerIdx];
      if (effectType === 'FORK_BOMB') victim.forkLocked = true;
      await stepEnvironmentTurn(true);
      if (checkGameOver()) return;
      triggerPlayerFx(victim.id, 'attack', 1500);
      await G.cardFx(effectType, { actorId: player.id, targetId: victim.id });
      state.busy = false;
      renderAll();
      if (victim.isBot && (!isOnline() || isHost())) {
        await delay(900);
        await runBotTurnStep();
      }
      return;
    }

    if (effectType === 'TURING') {
      setEnvironment(environmentId);
      await endSingleTurn();
      return;
    }

    if (effectType === 'SHUFFLE') {
      shuffleArray(state.deck);
      clearKnownTops();
    }

    if (effectType === 'PEEK') {
      const top3 = state.deck.slice(0, 3);
      if (!player.isBot) {
        player.knownTop3 = top3.map((c) => c.type);
        renderAll();
        if (isOnline() && isHost() && player.id !== localPlayerId()) {
          await requestRemotePeek(player, top3);
        } else {
          await showPeekModal(top3);
        }
      } else {
        player.knownTop = top3.length > 0 ? top3[0].type : null;
      }
    }

    if (effectType === 'FAVOR') {
      const target = getPlayerById(targetId);
      if (target && target.alive && target.hand.length > 0) {
        triggerPlayerFx(player.id, 'favor', 1400);
        triggerPlayerFx(target.id, 'favor', 1400);
        let chosen;
        if (target.isBot) {
          chosen = chooseBotFavorCardToGive(target);
        } else if (isOnline() && isHost() && target.id !== localPlayerId()) {
          chosen = await requestRemoteFavorChoice(target, player.name);
        } else {
          const chosenUid = await askHumanToGiveFavorCard(player.name);
          chosen = target.hand.find((c) => c.uid === chosenUid) || chooseBotFavorCardToGive(target);
        }
        if (G.animateCardTransfer) await G.animateCardTransfer(chosen.type, target.id, player.id);
        giveCardTo(target.id, player.id, chosen.uid);
      }
    }

    if (effectType === 'SUDO') {
      if (getActiveEnvId() === 'PRIORITY' && state.env) {
        state.env.priorityBonusPlayerId = player.id;
      }
      const target = getPlayerById(targetId);
      if (target && target.alive && target.hand.length > 0) {
        triggerPlayerFx(player.id, 'favor', 1400);
        triggerPlayerFx(target.id, 'attack', 1400);
        let chosen;
        if (!player.isBot && player.id === localPlayerId()) {
          const pickedUid = await G.showSudoPicker(target);
          chosen = target.hand.find((c) => c.uid === pickedUid) || target.hand[0];
        } else if (isOnline() && isHost() && !player.isBot && player.id !== localPlayerId()) {
          const pickedUid = await requestRemoteSudoPick(player, target);
          chosen = target.hand.find((c) => c.uid === pickedUid) || target.hand[0];
        } else {
          const priority = { DEFUSE: 100, SUDO: 90, NOPE: 80, ROLLBACK: 80, ATTACK: 70, FORK_BOMB: 70 };
          chosen = [...target.hand].sort((a, b) => (priority[b.type] || 10) - (priority[a.type] || 10))[0];
        }
        if (G.animateCardTransfer) await G.animateCardTransfer(chosen.type, target.id, player.id);
        giveCardTo(target.id, player.id, chosen.uid);
      }
    }

    if (effectType === 'GARBAGE') {
      const actionDiscard = state.discard.filter((c) => CARD_TYPES[c.type]?.category === 'action' && c.uid !== card.uid);
      if (actionDiscard.length > 0) {
        let chosen;
        if (!player.isBot && player.id === localPlayerId()) {
          const pickedUid = await G.showGarbagePicker(actionDiscard);
          chosen = actionDiscard.find((c) => c.uid === pickedUid) || actionDiscard[actionDiscard.length - 1];
        } else if (isOnline() && isHost() && !player.isBot && player.id !== localPlayerId()) {
          const pickedUid = await requestRemoteGarbagePick(player, actionDiscard);
          chosen = actionDiscard.find((c) => c.uid === pickedUid) || actionDiscard[actionDiscard.length - 1];
        } else {
          chosen = actionDiscard[Math.floor(Math.random() * actionDiscard.length)];
        }
        const idx = state.discard.findIndex((c) => c.uid === chosen.uid);
        if (idx !== -1) state.discard.splice(idx, 1);
        player.hand.push(chosen);
        shuffleArray(state.deck);
        clearKnownTops();
        await G.cardFx('SHUFFLE', { actorId: player.id });
      }
    }

    state.busy = false;
    renderAll();
    if (player.isBot && !state.gameOver) {
      await delay(850);
      await runBotTurnStep();
    }
  }

  function isReactionCard(card) {
    return card && (card.type === 'NOPE' || card.type === 'ROLLBACK' || card.type === 'TORVALDS');
  }

  async function resolveNopeChain(actorId, actionLabel, typeId, playedCard = null) {
    const state = runtime.state;
    if (playedCard?.type === 'TORVALDS') return false;
    let isCancelled = false;
    let lastActorId = actorId;
    let lastPlayedCard = playedCard;
    let lastPlayedEffectType = typeId;
    let rollbackTarget = null;

    const recordReaction = (reactionCard, reactionType) => {
      if (lastPlayedEffectType === 'ROLLBACK') rollbackTarget = null;
      if (reactionType === 'ROLLBACK') rollbackTarget = lastPlayedCard;
      lastPlayedCard = reactionCard;
      lastPlayedEffectType = reactionType;
    };

    while (true) {
      let someoneNoped = false;
      const responder = await askNopeResponder(lastActorId, actionLabel, lastPlayedEffectType);
      if (responder) {
        const reactionCard = responder.player.hand.find((c) => c.type === responder.reactionCardType);
        let reactionType = responder.reactionType;
        if (reactionCard?.type === 'TORVALDS' && reactionType === 'TORVALDS') {
          let parsed = null;
          let error = '';
          while (!parsed) {
            const command = await getTorvaldsCommand(responder.player, 'reaction', error);
            if (command === null) break;
            parsed = parseTorvaldsCommand(command, responder.player, 'reaction');
            if (!parsed) error = 'Ketik firewall atau rollback.';
          }
          reactionType = parsed?.cardType || null;
        }
        if (reactionCard && reactionType) {
          removeCardFromHand(responder.player.id, reactionCard.uid);
          renderAll();
          await G.animateCardPlay([reactionCard.type], responder.player.id);
          state.discard.push(reactionCard);
          isCancelled = !isCancelled;
          recordReaction(reactionCard, reactionType);
          lastActorId = responder.player.id;
          someoneNoped = true;
          triggerPlayerFx(responder.player.id, 'nope', 1200);
          renderAll();
          await G.cardFx(reactionType, { actorId: responder.player.id });

          continue;
        }
      }

      const botsWithNope = state.players.filter(
        (p) => p.isBot && p.alive && p.id !== lastActorId &&
          p.hand.some((c) => isReactionCard(c) && (lastPlayedEffectType !== 'TURING' || c.type === 'TORVALDS'))
      );
      for (const bot of botsWithNope) {
        const chance = (typeId === 'ATTACK' || typeId === 'FORK_BOMB') ? 0.55 : typeId === 'FAVOR' ? 0.45 : 0.25;
        if (Math.random() < chance) {
          const reactionCard = bot.hand.find((c) =>
            isReactionCard(c) && (lastPlayedEffectType !== 'TURING' || c.type === 'TORVALDS')
          );
          if (reactionCard?.type === 'TORVALDS') setTorvaldsTyping(bot.id);
          await delay(650);
          if (reactionCard?.type === 'TORVALDS' && state.torvaldsTypingPlayerId === bot.id) setTorvaldsTyping(null);
          if (!reactionCard || !bot.hand.some((card) => card.uid === reactionCard.uid)) continue;
          const reactionType = reactionCard.type === 'TORVALDS'
            ? (isCancelled ? 'ROLLBACK' : 'NOPE')
            : reactionCard.type;
          removeCardFromHand(bot.id, reactionCard.uid);
          renderAll();
          await G.animateCardPlay([reactionCard.type], bot.id);
          state.discard.push(reactionCard);
          isCancelled = !isCancelled;
          recordReaction(reactionCard, reactionType);
          lastActorId = bot.id;
          someoneNoped = true;
          triggerPlayerFx(bot.id, 'nope', 1200);
          renderAll();
          await G.cardFx(reactionType, { actorId: bot.id });

          break;
        }
      }

      if (!someoneNoped) break;
    }

    if (rollbackTarget) {
      const dIdx = state.discard.findIndex((card) => card.uid === rollbackTarget.uid);
      if (dIdx !== -1) {
        const [restored] = state.discard.splice(dIdx, 1);
        state.deck.unshift(restored);
        clearKnownTops();
      }
    }

    return isCancelled;
  }

  async function askNopeResponder(lastActorId, actionLabel, currentEffectType) {
    const state = runtime.state;
    const local = localPlayer();
    const canReact = (card) => isReactionCard(card) &&
      (currentEffectType !== 'TURING' || card.type === 'TORVALDS');
    const localChoices = local ? [...new Set(local.hand.filter(canReact).map((c) => c.type))] : [];
    const canPromptLocal = !!(local && local.alive && local.id !== lastActorId && localChoices.length > 0 && (!isOnline() || isHost()));
    const net = G.online?.NET;
    const remotePlayers = isOnline() && isHost()
      ? state.players.filter((p) =>
        !p.isBot &&
        p.alive &&
        p.id !== lastActorId &&
        p.peerId &&
        p.hand.some(canReact) &&
        net?.hostConns?.has(p.peerId)
      )
      : [];

    if (!canPromptLocal && remotePlayers.length === 0) return null;

    const actorName = getPlayerById(lastActorId)?.name || 'Pemain';
    const description = `${actorName} memainkan ${actionLabel}.`;
    if (remotePlayers.length === 0) {
      const reaction = await askHumanNope(description, localChoices);
      return reaction ? {
        player: local,
        reactionCardType: reaction.cardType,
        reactionType: reaction.reactionType,
        reqId: null,
      } : null;
    }

    runtime._pendingReqs = runtime._pendingReqs || new Map();
    let resolveRemoteWinner;
    const remoteWinner = new Promise((resolve) => { resolveRemoteWinner = resolve; });
    const requests = remotePlayers.map((player) => {
      const reqId = `nope_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      const choices = [...new Set(player.hand.filter(canReact).map((c) => c.type))];
      runtime._pendingReqs.set(reqId, (payload) => {
        const reaction = payload?.reaction;
        const cardType = reaction?.cardType;
        const reactionType = reaction?.reactionType;
        const card = player.hand.find((c) => c.type === cardType && isReactionCard(c));
        const validEffect = cardType === 'TORVALDS'
          ? reactionType === 'NOPE' || reactionType === 'ROLLBACK'
          : reactionType === cardType;
        if (choices.includes(cardType) && validEffect && player.alive && card) {
          resolveRemoteWinner({ player, reactionCardType: cardType, reactionType, reqId });
        }
      });
      G.online.sendRequestToGuest(player.peerId, { reqId, kind: 'nope-choice', description, choices });
      return { player, reqId };
    });

    const localWinner = canPromptLocal
      ? askHumanNope(description, localChoices).then((reaction) => reaction
        ? {
          player: local,
          reactionCardType: reaction.cardType,
          reactionType: reaction.reactionType,
          reqId: null,
        }
        : new Promise(() => {}))
      : new Promise(() => {});
    let timeoutId;
    const timeout = new Promise((resolve) => {
      const needsTerminal = localChoices.includes('TORVALDS') ||
        remotePlayers.some((player) => player.hand.some((card) => card.type === 'TORVALDS'));
      timeoutId = setTimeout(() => resolve(null), needsTerminal ? 20000 : 3500);
    });
    const winner = await Promise.race([localWinner, remoteWinner, timeout]);
    clearTimeout(timeoutId);

    requests.forEach(({ player, reqId }) => {
      if (reqId === winner?.reqId) return;
      runtime._pendingReqs.delete(reqId);
      if (state.torvaldsTypingPlayerId === player.id) setTorvaldsTyping(null);
      G.online.sendRequestToGuest(player.peerId, { reqId, kind: 'nope-cancel' });
    });
    if (canPromptLocal && winner?.player.id !== local.id) G.resolveActiveNope(null);
    return winner;
  }

  async function resolveDrawnCardForPlayer(player, drawn) {
    const state = runtime.state;
    if (drawn.type !== 'KERNEL_PANIC') {
      player.hand.push(drawn);
      renderAll();
      await delay(350);
      return;
    }

    player.panicPending = true;
    triggerPlayerFx(player.id, 'panic', null);
    G.cardFx('KERNEL_PANIC', { actorId: player.id }).catch(() => {});
    await delay(450);

    const defuseCard = player.hand.find((c) => c.type === 'DEFUSE');
    const torvaldsCard = player.hand.find((c) => c.type === 'TORVALDS');
    let defuseType = null;
    if (player.isBot) {
      if (defuseCard) {
        defuseType = 'DEFUSE';
      } else if (torvaldsCard) {
        setTorvaldsTyping(player.id);
        await delay(700);
        if (state.torvaldsTypingPlayerId === player.id) setTorvaldsTyping(null);
        defuseType = 'TORVALDS';
      }
    }

    if (!player.isBot) {
      if (isOnline() && isHost() && player.id !== localPlayerId()) {
        const r = await requestRemoteDefuse(player);
        defuseType = r.cardType;
        player._remoteInsertIdx = Math.max(0, Math.min(runtime.state.deck.length, Number(r.insertIdx || 0)));
      } else if (isOnline() && !isHost() && player.id === localPlayerId()) {
        defuseType = null;
      } else {
        defuseType = await G.askHumanDefuse(Boolean(defuseCard), Boolean(torvaldsCard));
      }
    }

    const protectionCard = defuseType === 'DEFUSE' ? defuseCard : defuseType === 'TORVALDS' ? torvaldsCard : null;
    if (!protectionCard) {
      player.panicPending = false;
      player.alive = false;
      player.forkLocked = false;
      state.discard.push(drawn);
      G.clearPlayerFx(player.id);
      renderAll();

      if (player.id === localPlayerId()) {
        showEliminationModal();
      }
      return;
    }

    removeCardFromHand(player.id, protectionCard.uid);
    renderAll();
    await G.animateCardPlay([protectionCard.type], player.id);
    state.discard.push(protectionCard);
    player.panicPending = false;
    triggerPlayerFx(player.id, 'defuse', 1500);
    renderAll();
    G.cardFx('DEFUSE', { actorId: player.id }).catch(() => {});

    let insertIdx;
    if (!player.isBot) {
      if (isOnline() && isHost() && player.id !== localPlayerId()) {
        insertIdx = Math.max(0, Math.min(state.deck.length, Number(player._remoteInsertIdx || 0)));
        delete player._remoteInsertIdx;
      } else {
        insertIdx = await showDefuseModal(state.deck.length);
      }
    } else {
      await delay(500);
      insertIdx = Math.floor(Math.random() * (state.deck.length + 1));
    }

    state.deck.splice(insertIdx, 0, drawn);
    clearKnownTops();
    await delay(350);
  }

  async function triggerMemoryLeakWave() {
    const state = runtime.state;
    const alivePlayers = state.players.filter((p) => p.alive);
    for (const p of alivePlayers) {
      if (!p.alive || state.deck.length === 0 || checkGameOver()) break;
      triggerPlayerFx(p.id, 'attack', 1000);
      const drawn = state.deck.shift();
      clearKnownTops();
      if (G.animateCardDraw) await G.animateCardDraw(drawn.type, p.id);
      await resolveDrawnCardForPlayer(p, drawn);
      if (checkGameOver()) return;
    }
  }

  function applyPrioritySchedulingOrder() {
    const state = runtime.state;
    const alivePlayers = state.players.filter((p) => p.alive);
    if (alivePlayers.length <= 1) return;

    const bonusId = state.env?.priorityBonusPlayerId ?? null;
    if (state.env) state.env.priorityBonusPlayerId = null;

    alivePlayers.sort((a, b) => {
      if (bonusId !== null) {
        if (a.id === bonusId) return -1;
        if (b.id === bonusId) return 1;
      }
      return a.hand.length - b.hand.length || a.id - b.id;
    });

    const nextLeader = alivePlayers[0];
    const nextIdx = state.players.findIndex((p) => p.id === nextLeader.id);
    if (nextIdx !== -1) {
      state.currentPlayerIdx = nextIdx;
      triggerPlayerFx(nextLeader.id, 'favor', 1100);
    }
  }

  async function stepEnvironmentTurn(fullTurnEnded) {
    const state = runtime.state;
    if (!state || !state.env || state.gameOver) return;

    if (!fullTurnEnded) return;

    if (state.env.prioritySchedulePending) {
      state.env.prioritySchedulePending = false;
      applyPrioritySchedulingOrder();
    }

    const aliveCount = state.players.filter((p) => p.alive).length;
    if (aliveCount <= 1) return;

    state.env.roundTurnsCompleted = (state.env.roundTurnsCompleted || 0) + 1;
    if (state.env.roundTurnsCompleted >= aliveCount) {
      state.env.roundTurnsCompleted = 0;

      if (state.env.id === 'MEMORY_LEAK') {
        await triggerMemoryLeakWave();
        if (checkGameOver()) return;
        if (!state.players[state.currentPlayerIdx]?.alive) {
          state.turnsRemaining = 1;
          advanceToNextAlivePlayer();
        }
      }

      if (state.env.id === 'PRIORITY') {
        applyPrioritySchedulingOrder();
      }
    }

    state.env.turnsLeft -= 1;
    if (state.env.turnsLeft <= 0) {
      const nextEnvId = state.env.id === 'NORMAL' ? pickRandomEnv() : 'NORMAL';
      state.env = {
        id: nextEnvId,
        turnsLeft: nextEnvId === 'NORMAL' ? NORMAL_CYCLE_TURNS : ENV_CYCLE_TURNS,
        roundTurnsCompleted: 0,
        priorityBonusPlayerId: null,
      };
      G.Audio?.playEffect('ENV_SHIFT');
      if (nextEnvId === 'PRIORITY') {
        applyPrioritySchedulingOrder();
      }
    }
  }

  async function reviveZombieCardFromDiscard(player) {
    const state = runtime.state;
    if (!player?.alive || getActiveEnvId() !== 'ZOMBIE') return;
    const candidates = state.discard
      .map((card, index) => ({ card, index }))
      .filter(({ card }) => card && card.type !== 'KERNEL_PANIC');
    if (!candidates.length) return;

    const picked = candidates[Math.floor(Math.random() * candidates.length)];
    const [revived] = state.discard.splice(picked.index, 1);
    if (!revived) return;

    triggerPlayerFx(player.id, 'defuse', 1200);
    if (G.animateCardDraw) await G.animateCardDraw(revived.type, player.id);
    player.hand.push(revived);
    renderAll();
    await delay(250);
  }

  async function drawCardForPlayer(playerId) {
    const state = runtime.state;
    const player = getPlayerById(playerId);

    if (state.deck.length === 0) {
      await reviveZombieCardFromDiscard(player);
      await endSingleTurn();
      return;
    }

    const drawn = state.deck.shift();
    clearKnownTops();
    if (G.animateCardDraw) await G.animateCardDraw(drawn.type, player.id);

    const wasAlive = player.alive;
    await resolveDrawnCardForPlayer(player, drawn);

    if (wasAlive && !player.alive) {
      if (checkGameOver()) return;
      state.turnsRemaining = 1;
      advanceToNextAlivePlayer();
      await stepEnvironmentTurn(true);
      if (checkGameOver()) return;
      state.busy = false;
      renderAll();
      if (state.players[state.currentPlayerIdx].isBot && (!isOnline() || isHost())) {
        await delay(1000);
        await runBotTurnStep();
      }
      return;
    }

    await reviveZombieCardFromDiscard(player);
    await endSingleTurn();
  }

  async function endSingleTurn() {
    const state = runtime.state;
    if (checkGameOver()) return;

    const currentPlayer = state.players[state.currentPlayerIdx];
    state.turnsRemaining -= 1;
    let fullTurnEnded = false;
    if (state.turnsRemaining <= 0) {
      if (currentPlayer) currentPlayer.forkLocked = false;
      state.turnsRemaining = 1;
      advanceToNextAlivePlayer();
      fullTurnEnded = true;
    }

    await stepEnvironmentTurn(fullTurnEnded);
    if (checkGameOver()) return;

    state.busy = false;
    renderAll();

    if (!state.gameOver && state.players[state.currentPlayerIdx].isBot && (!isOnline() || isHost())) {
      await delay(950);
      await runBotTurnStep();
    }
  }

  function advanceToNextAlivePlayer() {
    const state = runtime.state;
    const total = state.players.length;
    for (let i = 1; i <= total; i++) {
      const nextIdx = (state.currentPlayerIdx + i) % total;
      if (state.players[nextIdx].alive) {
        state.currentPlayerIdx = nextIdx;
        return;
      }
    }
  }

  function showSpectatorBar() {
    const bar = $('spectator-bar');
    if (bar) bar.classList.remove('hidden');
  }
  function hideSpectatorBar() {
    const bar = $('spectator-bar');
    if (bar) bar.classList.add('hidden');
  }

  let eliminationModalTimer = null;
  function clearEliminationModal() {
    if (eliminationModalTimer !== null) {
      clearTimeout(eliminationModalTimer);
      eliminationModalTimer = null;
    }
    $('modal-eliminated')?.classList.add('hidden');
  }

  function showEliminationModal() {
    if (!runtime.state || runtime.state.gameOver) return;
    clearEliminationModal();
    hideSpectatorBar();
    $('modal-eliminated')?.classList.remove('hidden');
    const token = runtime.gameToken;
    eliminationModalTimer = setTimeout(() => {
      eliminationModalTimer = null;
      if (token !== runtime.gameToken || !runtime.state || runtime.state.gameOver) return;
      $('modal-eliminated')?.classList.add('hidden');
      showSpectatorBar();
    }, 3000);
  }

  function checkGameOver() {
    const state = runtime.state;
    if (!state) return false;
    if (state.gameOver) return true;
    const alive = state.players.filter((p) => p.alive);

    if (alive.length > 1) return false;

    clearEliminationModal();
    clearRrTimer();
    const winner = alive[0] || null;
    state.gameOver = true;
    state.winnerId = winner ? winner.id : null;
    state.busy = false;
    hideSpectatorBar();
    renderAll();

    showGameOverModal();
    return true;
  }

  function showGameOverModal() {
    const state = runtime.state;
    if (!state) return;
    const winner = state.players.find((p) => p.id === state.winnerId) || state.players.find((p) => p.alive) || null;
    const human = state.players.find((p) => p.id === localPlayerId()) || state.players[0];
    const win = !!(winner && human && winner.id === human.id);
    G.Audio?.playEffect(win ? 'WIN' : 'LOSE');
    $('gameover-title').textContent = win ? 'Kamu Menang!' : 'Game Selesai';
    $('gameover-desc').textContent = win
      ? 'Semua lawan terkena Kernel Panic. Sistem berhasil diamankan.'
      : (winner
        ? `${winner.name} bertahan sampai akhir. Kamu bisa main lagi.`
        : 'Semua proses tumbang.');

    const img = $('gameover-img');
    img.classList.add('hidden');
    img.onload = () => img.classList.remove('hidden');
    img.onerror = () => img.classList.add('hidden');
    img.src = assetUrl(win ? ASSETS.ui.win : ASSETS.ui.lose);

    $('modal-gameover').classList.remove('hidden');
  }

  function findComboPair(hand, fifoUid = null) {
    const map = {};
    const ordered = [...hand].sort((a, b) => a.uid - b.uid);
    for (const c of ordered) {
      if (!G.isComboType(c.type)) continue;
      (map[c.type] = map[c.type] || []).push(c);
      if (map[c.type].length === 2) {
        if (fifoUid !== null && map[c.type][0].uid !== fifoUid) continue;
        return map[c.type];
      }
    }
    return null;
  }

  async function runBotTurnStep() {
    const state = runtime.state;
    if (!state || state.gameOver || state.busy) return;
    if (isOnline() && !isHost()) return;
    const bot = state.players[state.currentPlayerIdx];
    if (!bot || !bot.isBot || !bot.alive) return;

    const gameToken = runtime.gameToken;
    state.busy = true;
    renderAll();
    await delay(getActiveEnvId() === 'ROUND_ROBIN' ? 500 : 900);
    if (gameToken !== runtime.gameToken || runtime.state !== state || state.gameOver) return;

    const fifoUid = getActiveEnvId() === 'FIFO' ? getFifoAllowedUid(bot) : null;
    const canPlayCard = (c) =>
      (fifoUid === null || c.uid === fifoUid) &&
      !(bot.forkLocked && isForkLockedCard(c)) &&
      !isDeadlockLockedCard(c);

    if (bot.knownTop === 'KERNEL_PANIC') {
      const escapeCard =
        bot.hand.find((c) => canPlayCard(c) && c.type === 'ATTACK') ||
        bot.hand.find((c) => canPlayCard(c) && c.type === 'FORK_BOMB') ||
        bot.hand.find((c) => canPlayCard(c) && c.type === 'SKIP') ||
        bot.hand.find((c) => canPlayCard(c) && c.type === 'SHUFFLE');
      if (escapeCard) {
        await playActionCard(bot.id, escapeCard);
        return;
      }
    }

    const targets = state.players.filter((p) => p.alive && p.id !== bot.id && p.hand.length > 0);

    const specialCard =
      (targets.length > 0 && bot.hand.find((c) => canPlayCard(c) && c.type === 'SUDO')) ||
      bot.hand.find((c) => canPlayCard(c) && c.type === 'FORK_BOMB') ||
      (state.discard.some((c) => CARD_TYPES[c.type]?.category === 'action') && bot.hand.find((c) => canPlayCard(c) && c.type === 'GARBAGE'));
    if (specialCard && Math.random() < 0.45) {
      await playActionCard(bot.id, specialCard);
      return;
    }

    const peekCard = bot.hand.find((c) => canPlayCard(c) && c.type === 'PEEK');
    if (peekCard && !bot.knownTop && Math.random() < 0.4) {
      await playActionCard(bot.id, peekCard);
      return;
    }

    const turingCard = bot.hand.find((c) => canPlayCard(c) && c.type === 'TURING');
    if (turingCard && Math.random() < 0.35) {
      await playActionCard(bot.id, turingCard);
      return;
    }

    const torvaldsCard = bot.hand.find((c) => canPlayCard(c) && c.type === 'TORVALDS');
    if (torvaldsCard && Math.random() < 0.35) {
      await playActionCard(bot.id, torvaldsCard);
      return;
    }

    const pair = getActiveEnvId() === 'DEADLOCK' ? null : findComboPair(bot.hand, fifoUid);
    if (pair && targets.length > 0 && Math.random() < 0.45) {
      const target = targets[Math.floor(Math.random() * targets.length)];
      await playComboPair(bot.id, target.id, pair[0].type);
      state.busy = false;
      renderAll();
      await delay(800);
      await runBotTurnStep();
      return;
    }

    if (state.deck.length <= 12 || state.turnsRemaining > 1) {
      const tactical =
        bot.hand.find((c) => canPlayCard(c) && c.type === 'ATTACK') ||
        bot.hand.find((c) => canPlayCard(c) && c.type === 'FORK_BOMB') ||
        bot.hand.find((c) => canPlayCard(c) && c.type === 'SKIP');
      if (tactical && Math.random() < 0.55) {
        await playActionCard(bot.id, tactical);
        return;
      }
    }

    const favor = bot.hand.find((c) => canPlayCard(c) && c.type === 'FAVOR');
    if (favor && targets.length > 0 && Math.random() < 0.35) {
      await playActionCard(bot.id, favor);
      return;
    }

    await drawCardForPlayer(bot.id);
  }

  function handlePlayerCardClick(card) {
    const state = runtime.state;
    if (isReactionCard(card) && G.isNopeWindowOpen && G.isNopeWindowOpen()) {
      if (card.type === 'TORVALDS') $('btn-use-torvalds-nope')?.click();
      else G.resolveActiveNope(card.type);
      return;
    }
    const me = localPlayer();
    if (!me || state.gameOver || state.busy || state.currentPlayerIdx !== state.players.findIndex(p => p.id === me.id) || !me.alive) return;
    const meta = CARD_TYPES[card.type];

    if (meta.category === 'defuse' || meta.category === 'nope') {
      return;
    }

    if (me.forkLocked && isForkLockedCard(card)) {
      return;
    }

    if (isDeadlockLockedCard(card)) return;

    if (getActiveEnvId() === 'FIFO' && (meta.category === 'action' || meta.category === 'combo')) {
      const allowedUid = getFifoAllowedUid(me);
      if (allowedUid !== null && card.uid !== allowedUid) return;
    }

    if (meta.category === 'combo') {
      const sel = state.selectedCardUids;
      if (sel.includes(card.uid)) {
        state.selectedCardUids = sel.filter((id) => id !== card.uid);
        renderAll();
        return;
      }
      if (sel.length === 0) {
        state.selectedCardUids = [card.uid];
        renderAll();
        return;
      }
      const first = me.hand.find((c) => c.uid === sel[0]);
      if (first && first.type === card.type && sel.length < 2) {
        state.selectedCardUids = [...sel, card.uid];
        renderAll();
        run(async () => {
          if (state.busy || state.gameOver || state.players[state.currentPlayerIdx].id !== me.id) return;
          const c1 = me.hand.find((c) => c.uid === state.selectedCardUids[0]);
          const c2 = me.hand.find((c) => c.uid === state.selectedCardUids[1]);
          if (!c1 || !c2 || c1.type !== c2.type) return;
          state.busy = true;
          renderAll();
          const targetId = await chooseTargetModal(
            'Kombo 2 Kartu (Curi Kartu)',
            `Pilih target, lalu pilih 1 kartu tertutup. Pasangan: ${CARD_TYPES[c1.type].name}.`
          );
          state.selectedCardUids = [];
          if (targetId !== null) {
            if (isOnline() && !isHost()) { state.busy = false; sendGuestIntent({ kind: 'combo', cardType: c1.type, targetId }); return; }
            await playComboPair(me.id, targetId, c1.type);
          }
          state.busy = false;
          renderAll();
        });
        return;
      }
      state.selectedCardUids = [card.uid];
      renderAll();
      return;
    }

    if ((card.type === 'FAVOR' || card.type === 'SUDO') && getActiveEnvId() !== 'RACE_CONDITION') {
      state.selectedCardUids = [];
      run(async () => {
        state.busy = true; renderAll();
        const modalTitle = card.type === 'SUDO' ? 'SUDO // ROOT ACCESS' : 'PULL REQUEST / FAVOR';
        const modalDesc = card.type === 'SUDO'
          ? 'Pilih lawan untuk mengambil 1 kartu pilihannya secara paksa (Kebal Firewall).'
          : 'Pilih lawan yang akan diminta 1 kartu. (Lawan memilih kartu yang diberikan.)';
        const targetId = await chooseTargetModal(modalTitle, modalDesc);
        state.busy = false;
        if (targetId == null) { renderAll(); return; }
        if (isOnline() && !isHost()) { sendGuestIntent({ kind: 'play', cardUid: card.uid, targetId }); return; }
        await playActionCard(me.id, card, targetId);
      });
      return;
    }

    state.selectedCardUids = [];
    if (isOnline() && !isHost()) { sendGuestIntent({ kind: 'play', cardUid: card.uid }); return; }
    run(() => playActionCard(localPlayerId(), card));
  }

  async function handlePlayerDraw() {
    const state = runtime.state;
    if (!state || state.gameOver || state.busy) return;
    const me = localPlayer();
    if (!me || !me.alive || state.players[state.currentPlayerIdx].id !== me.id) return;
    if (isOnline() && !isHost()) { sendGuestIntent({ kind: 'draw' }); return; }
    clearRrTimer();
    runtime._rrTrackingKey = null;
    state.busy = true;
    state.selectedCardUids = [];
    renderAll();
    await drawCardForPlayer(me.id);
  }

  function clearDropHighlights() {
    document.querySelectorAll('.drop-target-active').forEach((el) => {
      el.classList.remove('drop-target-active');
      el.style.borderColor = '';
    });
    const pz = $('play-zone');
    if (pz) pz.classList.remove('play-zone-active');
  }

  function getDraggedCard() {
    const state = runtime.state;
    if (!state || runtime.dragCardUid == null) return null;
    const me = localPlayer();
    if (!me) return null;
    return me.hand.find((c) => c.uid === runtime.dragCardUid) || null;
  }

  function setupDragAndDrop() {
    const playZone = $('play-zone');
    if (playZone) {
      playZone.addEventListener('dragover', (e) => {
        const card = getDraggedCard();
        if (!card) return;
        e.preventDefault();
        playZone.classList.add('play-zone-active');
      });
      playZone.addEventListener('dragleave', (e) => {
        if (!playZone.contains(e.relatedTarget)) playZone.classList.remove('play-zone-active');
      });
      playZone.addEventListener('drop', (e) => {
        e.preventDefault();
        playZone.classList.remove('play-zone-active');
        const card = getDraggedCard();
        runtime.dragCardUid = null;
        if (!card) return;
        handleCardDropOnZone(card.uid);
      });
      playZone.addEventListener('click', () => {
        if (runtime.state && runtime.state.selectedCardUids.length) {
          runtime.state.selectedCardUids = [];
          renderAll();
        }
      });
    }
  }

  function handleCardDropOnZone(cardUid) {
    const state = runtime.state;
    if (!state || state.gameOver || state.busy) return;
    const me = localPlayer();
    if (!me || !me.alive) return;
    if (state.players[state.currentPlayerIdx].id !== me.id) return;
    const card = me.hand.find((c) => c.uid === cardUid);
    if (!card) return;
    const meta = CARD_TYPES[card.type];

    if (meta.category === 'defuse' || meta.category === 'nope') return;
    if (me.forkLocked && isForkLockedCard(card)) return;
    if (isDeadlockLockedCard(card)) return;
    if (getActiveEnvId() === 'FIFO' && (meta.category === 'action' || meta.category === 'combo')) {
      const allowedUid = getFifoAllowedUid(me);
      if (allowedUid !== null && card.uid !== allowedUid) return;
    }

    if (meta.category === 'combo') {
      const sel = state.selectedCardUids;
      if (sel.includes(card.uid)) state.selectedCardUids = sel.filter((id) => id !== card.uid);
      else {
        const first = me.hand.find((c) => c.uid === sel[0]);
        state.selectedCardUids = (first && first.type === card.type && sel.length < 2) ? [...sel, card.uid] : [card.uid];
      }
      renderAll();
      return;
    }

    if ((card.type === 'FAVOR' || card.type === 'SUDO') && getActiveEnvId() !== 'RACE_CONDITION') {
      state.selectedCardUids = [];
      run(async () => {
        state.busy = true; renderAll();
        const modalTitle = card.type === 'SUDO' ? 'SUDO // ROOT ACCESS' : 'PULL REQUEST / FAVOR';
        const modalDesc = card.type === 'SUDO'
          ? 'Pilih lawan untuk mengambil 1 kartu pilihannya secara paksa (Kebal Firewall).'
          : 'Pilih lawan yang akan diminta 1 kartu. (Lawan memilih kartu yang diberikan.)';
        const targetId = await chooseTargetModal(modalTitle, modalDesc);
        state.busy = false;
        if (targetId == null) { renderAll(); return; }
        if (isOnline() && !isHost()) { sendGuestIntent({ kind: 'play', cardUid: card.uid, targetId }); return; }
        await playActionCard(me.id, card, targetId);
      });
      return;
    }

    state.selectedCardUids = [];
    if (isOnline() && !isHost()) { sendGuestIntent({ kind: 'play', cardUid: card.uid }); return; }
    run(() => playActionCard(localPlayerId(), card));
  }

  function handleCardDropOnTarget(cardUid, targetId) {
    const state = runtime.state;
    if (!state || state.gameOver || state.busy) return;
    const me = localPlayer();
    if (!me || !me.alive) return;
    if (state.players[state.currentPlayerIdx].id !== me.id) return;
    const card = me.hand.find((c) => c.uid === cardUid);
    if (!card) return;
    const meta = CARD_TYPES[card.type];
    if (me.forkLocked && isForkLockedCard(card)) return;
    if (isDeadlockLockedCard(card)) return;
    if (getActiveEnvId() === 'FIFO' && (meta.category === 'action' || meta.category === 'combo')) {
      const allowedUid = getFifoAllowedUid(me);
      if (allowedUid !== null && card.uid !== allowedUid) return;
    }

    const target = getPlayerById(targetId);
    if (!target || !target.alive || target.id === me.id) return;

    if (card.type === 'FAVOR' || card.type === 'SUDO') {
      state.selectedCardUids = [];
      if (isOnline() && !isHost()) { sendGuestIntent({ kind: 'play', cardUid: card.uid, targetId }); return; }
      run(() => playActionCard(me.id, card, targetId));
      return;
    }

    if (G.isComboType(card.type)) {
      const pair = me.hand.filter((c) => c.type === card.type);
      if (pair.length >= 2 && target.hand.length > 0) {
        state.selectedCardUids = [];
        if (isOnline() && !isHost()) { sendGuestIntent({ kind: 'combo', cardType: card.type, targetId }); return; }
        run(() => playComboPair(me.id, targetId, card.type));
        return;
      }
    }

    handleCardDropOnZone(cardUid);
  }

  G.clearDropHighlights = clearDropHighlights;
  G.handleCardDropOnTarget = handleCardDropOnTarget;
  G.handleCardDropOnZone = handleCardDropOnZone;

  document.querySelectorAll('.bot-opt').forEach((btn) => {
    btn.addEventListener('click', () => {
      runtime.selectedBotCount = parseInt(btn.dataset.bots, 10);
      document.querySelectorAll('.bot-opt').forEach((b) => {
        const active = b === btn;
        b.className = active
          ? 'bot-opt py-3 px-4 rounded-xl border-2 border-cyan-400 bg-cyan-500/10 text-center transition shadow-sm'
          : 'bot-opt py-3 px-4 rounded-xl border border-slate-700 bg-slate-800/70 hover:border-cyan-400/60 text-center transition';
        const n = b.children[0];
        const sub = b.children[1];
        if (n) n.className = active ? 'text-xl font-bold text-cyan-300' : 'text-xl font-bold text-white';
        if (sub) sub.className = active ? 'text-[11px] text-cyan-200/70 font-mono' : 'text-[11px] text-slate-400 font-mono';
      });
    });
  });

  $('btn-menu-vs-ai').addEventListener('click', () => {
    if (!requirePlayerName()) return;
    saveProfileFromInputs();
    showScreen('ai');
  });
  $('btn-ai-settings-back').addEventListener('click', () => showScreen('menu'));
  $('btn-mode-online').addEventListener('click', () => {
    if (!requirePlayerName()) return;
    saveProfileFromInputs();
    if (G.online && G.online.setStatus) G.online.setStatus('Siap. Buat room atau join kode.');
    showScreen('online');
  });
  $('btn-help-lobby').addEventListener('click', () => $('modal-rules').classList.remove('hidden'));

  $('btn-start-game').addEventListener('click', () => {
    if (!requirePlayerName()) return;
    saveProfileFromInputs();
    runtime.mode = 'local';
    runtime.myPlayerId = 0;
    startNewGame();
  });
  $('btn-play-again').addEventListener('click', () => {
    if (!requirePlayerName()) return;
    saveProfileFromInputs();
    if (runtime.mode === 'online-host' && G.online && G.online.startGameHost) { G.online.startGameHost(); return; }
    if (runtime.mode === 'online-guest') { hideAllModals(); showScreen('online'); return; }
    startNewGame();
  });

  function showLeaveConfirmation() {
    $('modal-leave-confirm')?.classList.remove('hidden');
  }

  function leaveGameToMenu() {
    if (runtime.state) {
      runtime.state.gameOver = true;
      runtime.state.busy = false;
    }
    runtime.gameToken++;
    clearRrTimer();
    clearEliminationModal();
    hideAllModals();
    hideSpectatorBar();
    if (runtime.mode === 'online-host' || runtime.mode === 'online-guest') {
      if (G.online && G.online.leaveRoom) {
        G.online.leaveRoom();
        G.Audio?.play('lobby');
        return;
      }
    }
    runtime.mode = 'local';
    runtime.myPlayerId = 0;
    showScreen('menu');
    G.Audio?.play('lobby');
  }

  ['btn-back-setup', 'btn-menu-game', 'btn-spectate-exit'].forEach((id) => {
    $(id)?.addEventListener('click', showLeaveConfirmation);
  });
  $('btn-cancel-leave-game')?.addEventListener('click', () => $('modal-leave-confirm')?.classList.add('hidden'));
  $('btn-confirm-leave-game')?.addEventListener('click', leaveGameToMenu);
  $('modal-leave-confirm')?.addEventListener('click', (event) => {
    if (event.target === $('modal-leave-confirm')) $('modal-leave-confirm').classList.add('hidden');
  });

  $('btn-rules-game').addEventListener('click', () => $('modal-rules').classList.remove('hidden'));
  $('btn-close-rules').addEventListener('click', () => $('modal-rules').classList.add('hidden'));
  $('btn-close-rules-2').addEventListener('click', () => $('modal-rules').classList.add('hidden'));
  const closeNameReq = $('btn-close-name-required');
  if (closeNameReq) closeNameReq.addEventListener('click', () => { hideNameRequiredModal(); $('player-name-input')?.focus(); });
  const nameReqModal = $('modal-name-required');
  if (nameReqModal) nameReqModal.addEventListener('click', (e) => { if (e.target === nameReqModal) { hideNameRequiredModal(); $('player-name-input')?.focus(); } });

  const nameInput = $('player-name-input');
  const nameError = $('player-name-error');
  const avatarBtn = $('btn-pick-avatar');
  const avatarInput = $('player-avatar-input');
  const avatarPreviewImg = $('player-avatar-preview-img');
  const avatarFilename = $('player-avatar-filename');

  function showNameError(msg) {
    if (!nameError) return;
    nameError.textContent = msg;
    nameError.classList.remove('hidden');
    if (nameInput) nameInput.classList.add('border-rose-500');
  }
  function clearNameError() {
    if (nameError) nameError.classList.add('hidden');
    if (nameInput) nameInput.classList.remove('border-rose-500');
  }
  function getProfileName() {
    const raw = (nameInput ? nameInput.value : runtime.playerName || '');
    return window.Game.normalizePlayerName ? window.Game.normalizePlayerName(raw) : String(raw || '').trim();
  }

  function refreshLobbyProfile() {
    const nm = getProfileName() || runtime.playerName || '';
    if (avatarPreviewImg) {
      avatarPreviewImg.src = runtime.playerAvatar || assetUrl('ui/avatar-default.svg');
      avatarPreviewImg.alt = nm || 'Avatar pemain';
      avatarPreviewImg.onerror = () => { avatarPreviewImg.onerror = null; avatarPreviewImg.src = assetUrl('ui/avatar-default.svg'); };
    }
    if (avatarFilename) avatarFilename.textContent = runtime.playerAvatar ? 'Gambar profil tersimpan.' : 'Belum ada gambar dipilih.';
  }
  if (nameInput) {
    nameInput.value = runtime.playerName || '';
    nameInput.addEventListener('input', () => {
      const nm = getProfileName();
      runtime.playerName = nm;
      localStorage.setItem('ie_player_name', nm);
      if (window.Game.isValidPlayerName && window.Game.isValidPlayerName(nm)) clearNameError();
      refreshLobbyProfile();
    });
  }
  if (avatarBtn && avatarInput) {
    avatarBtn.addEventListener('click', () => avatarInput.click());
    avatarInput.addEventListener('change', () => {
      const file = avatarInput.files && avatarInput.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        runtime.playerAvatar = String(reader.result || '');
        try { localStorage.setItem('ie_player_avatar', runtime.playerAvatar); } catch (e) {}
        if (avatarFilename) avatarFilename.textContent = file.name;
        refreshLobbyProfile();
      };
      reader.readAsDataURL(file);
    });
  }
  refreshLobbyProfile();

  $('deck-draw-btn').addEventListener('click', () => run(handlePlayerDraw));
  window.addEventListener('resize', layoutHandCards);

  setupDragAndDrop();
  G.handlePlayerCardClick = handlePlayerCardClick;

  // ===== ONLINE (host-authoritative P2P) =====
  function sanitizeStateForPlayer(playerId) {
    const st = runtime.state;
    if (!st) return null;
    return {
      players: st.players.map(p => ({
        id: p.id,
        name: p.name,
        avatarUrl: p.avatarUrl || '',
        isBot: !!p.isBot,
        alive: !!p.alive,
        forkLocked: !!p.forkLocked,
        hand: p.id === playerId ? p.hand.map(c => ({ uid: c.uid, type: c.type })) : p.hand.map(() => ({ uid: -1, type: 'BACK' })),
        handCount: p.hand.length,
        panicPending: !!p.panicPending,
        knownTop: p.id === playerId ? p.knownTop : null,
        knownTop3: p.id === playerId ? (p.knownTop3 ? [...p.knownTop3] : null) : null,
      })),
      deck: st.deck.map(() => ({ uid: -1, type: 'BACK' })),
      deckCount: st.deck.length,
      kpInDeck: st.deck.filter(c => c.type === 'KERNEL_PANIC').length,
      discard: st.discard.map(c => ({ uid: c.uid, type: c.type })),
      currentPlayerIdx: st.currentPlayerIdx,
      turnsRemaining: st.turnsRemaining,
      busy: !!st.busy,
      torvaldsTypingPlayerId: st.torvaldsTypingPlayerId ?? null,
      selectedCardUids: [],
      gameOver: !!st.gameOver,
      winnerId: st.winnerId ?? null,
      env: st.env ? { id: st.env.id, turnsLeft: st.env.turnsLeft } : createInitialEnvState(),
    };
  }

  const lastBroadcastStateByPeer = new Map();
  let broadcastStateTimer = null;

  function broadcastState() {
    if (!isOnline() || !isHost() || !runtime.state) return;
    const net = G.online?.NET;
    if (!net) return;
    const activePeers = new Set();
    net.players.filter(p => !p.isHost).forEach(p => {
      const conn = net.hostConns.get(p.peerId);
      if (!conn?.open) return;
      activePeers.add(p.peerId);
      const state = sanitizeStateForPlayer(p.id);
      const serialized = JSON.stringify(state);
      if (lastBroadcastStateByPeer.get(p.peerId) === serialized) return;
      lastBroadcastStateByPeer.set(p.peerId, serialized);
      G.online.sendStateToGuest(p.peerId, state);
    });
    lastBroadcastStateByPeer.forEach((_, peerId) => {
      if (!activePeers.has(peerId)) lastBroadcastStateByPeer.delete(peerId);
    });
  }

  function scheduleBroadcastState() {
    if (broadcastStateTimer !== null) return;
    broadcastStateTimer = setTimeout(() => {
      broadcastStateTimer = null;
      broadcastState();
    }, 50);
  }

  G.afterRender = function() {
    syncRoundRobinTimer();
    if (isOnline() && isHost()) scheduleBroadcastState();
  };

  function buildOnlineDeck() {
    const types = [
      'SKIP', 'ATTACK', 'PEEK', 'SHUFFLE', 'FAVOR', 'NOPE', 'BUG', 'COOKIE', 'PHISHING', 'SPAM',
      ...NEW_SPECIAL_TYPES,
    ];
    const deck = [];
    for (const t of types) {
      const count = NEW_SPECIAL_TYPES.includes(t) ? 2 : 4;
      for (let i = 0; i < count; i++) deck.push(makeCard(t));
    }
    return shuffleArray(deck);
  }

  function startOnlineHostGame() {
    if (!G.online || !G.online.NET) return;
    const net = G.online.NET;
    const roster = net.players.slice(0, 4);
    if (roster.length < 2) return;
    runtime.mode = 'online-host';
    runtime.myPlayerId = 0;
    runtime.gameToken++;
    clearRrTimer();
    hideAllModals();
    hideSpectatorBar();
    runtime.uidCounter = 1;
    runtime.playerFx = {};
    runtime.knownHandUids = new Set();
    runtime.lastTurnPlayerId = null;
    runtime.lastEnvId = null;
    runtime.dragCardUid = null;

    saveProfileFromInputs();
    const host = roster.find(p => p.isHost) || roster[0];
    host.name = runtime.playerName || host.name || 'Host';
    host.avatarUrl = runtime.playerAvatar || host.avatarUrl || '';

    showScreen('game');

    const players = roster.map((p, idx) => ({
      id: (typeof p.id === 'number' ? p.id : idx),
      name: p.name || `Player ${idx + 1}`,
      avatarUrl: p.avatarUrl || '',
      isBot: false,
      alive: true,
      forkLocked: false,
      hand: [],
      knownTop: null,
      knownTop3: null,
      peerId: p.peerId || '',
      isHost: !!p.isHost,
    }));

    const deck = buildOnlineDeck(players.length);
    for (const p of players) {
      p.hand.push(makeCard('DEFUSE'));
      for (let i = 0; i < 7; i++) p.hand.push(deck.shift());
    }
    for (let i = 0; i < 2; i++) deck.push(makeCard('DEFUSE'));
    const kpCount = Math.max(1, players.length - 1);
    for (let i = 0; i < kpCount; i++) deck.push(makeCard('KERNEL_PANIC'));
    shuffleArray(deck);

    runtime.state = {
      players,
      deck,
      discard: [],
      currentPlayerIdx: Math.floor(Math.random() * players.length),
      turnsRemaining: 1,
      busy: false,
      selectedCardUids: [],
      gameOver: false,
      env: createInitialEnvState(),
    };
    runtime.net = { roomCode: net.roomCode, players: net.players };

    if (broadcastStateTimer !== null) {
      clearTimeout(broadcastStateTimer);
      broadcastStateTimer = null;
    }
    lastBroadcastStateByPeer.clear();
    renderAll();
    G.online.setStatus('Game dimulai.');
    maybeRunBotOrAiAfterTurnStart();
  }

  function maybeRunBotOrAiAfterTurnStart() {
    const st = runtime.state;
    if (!st || st.gameOver) return;
    const cur = st.players[st.currentPlayerIdx];
    if (cur && cur.isBot) {
      run(async () => { await delay(650); await runBotTurnStep(); });
    }
  }

  function applyGuestStart(payload) {
    runtime.mode = 'online-guest';
    runtime.myPlayerId = payload.yourPlayerId;
    runtime.gameToken++;
    clearRrTimer();
    hideAllModals();
    hideSpectatorBar();
    runtime.playerFx = {};
    runtime.knownHandUids = new Set();
    runtime.lastTurnPlayerId = null;
    runtime.lastEnvId = null;
    runtime.dragCardUid = null;
    runtime.uidCounter = 1;
    showScreen('game');
    runtime.state = {
      players: (payload.players || []).map(p => ({ id: p.id, name: p.name, avatarUrl: p.avatarUrl || '', isBot: false, alive: true, forkLocked: false, hand: [], handCount: 0, knownTop: null, knownTop3: null })),
      deck: [],
      discard: [],
      currentPlayerIdx: 0,
      turnsRemaining: 1,
      busy: false,
      selectedCardUids: [],
      gameOver: false,
      env: createInitialEnvState(),
    };
    renderAll();
  }

  function applySyncedState(st) {
    if (!st) return;
    const wasGameOver = !!runtime.state?.gameOver;
    const wasAlive = runtime.state?.players?.find(p => p.id === localPlayerId())?.alive;
    if (!runtime.state) {
      runtime.state = st;
    } else {
      const sel = runtime.state.selectedCardUids || [];
      runtime.state = st;
      runtime.state.selectedCardUids = sel.filter(uid => {
        const me = runtime.state.players.find(p => p.id === localPlayerId());
        return me && me.hand && me.hand.some(c => c.uid === uid);
      });
    }
    if (runtime.state && runtime.state.players) {
      runtime.state.players.forEach(p => {
        if (!Array.isArray(p.hand)) p.hand = [];
        if (typeof p.handCount !== 'number') p.handCount = p.hand.length;
      });
    }
    const me = runtime.state.players.find(p => p.id === localPlayerId());
    if (wasAlive && me && !me.alive && !runtime.state.gameOver) showEliminationModal();
    if (runtime.state.gameOver) {
      clearEliminationModal();
      hideSpectatorBar();
    }
    renderAll();
    if (runtime.state.gameOver && !wasGameOver) showGameOverModal();
  }

  async function handleHostIntent(peerId, intent) {
    if (!isHost() || !runtime.state) return;
    const net = G.online?.NET;
    const p = net?.players?.find(x => x.peerId === peerId);
    if (!p) return;
    const player = runtime.state.players.find(x => x.id === p.id);
    if (!player) return;
    const st = runtime.state;
    if (st.gameOver) return;
    if (st.busy || st.players[st.currentPlayerIdx].id !== player.id) {
      renderAll();
      return;
    }

    try {
      if (intent.kind === 'draw') {
        st.busy = true; renderAll();
        await drawCardForPlayer(player.id);
        return;
      }
      if (intent.kind === 'play') {
        const card = player.hand.find(c => c.uid === intent.cardUid);
        if (!card) { st.busy = false; renderAll(); return; }
        const meta = CARD_TYPES[card.type];
        if (!meta || meta.category === 'defuse' || meta.category === 'nope') { renderAll(); return; }
        const targetId = (typeof intent.targetId === 'number') ? intent.targetId : null;
        await playActionCard(player.id, card, targetId);
        return;
      }
      if (intent.kind === 'combo') {
        const targetId = intent.targetId;
        const cardType = intent.cardType;
        if (typeof targetId !== 'number' || !cardType) { renderAll(); return; }
        const played = await playComboPair(player.id, targetId, cardType);
        if (!played) renderAll();
        return;
      }
    } catch (e) {
      console.error('handleHostIntent error', e);
      if (runtime.state) { runtime.state.busy = false; renderAll(); }
    }
  }

  function requestRemoteFavorChoice(targetPlayer, requesterName) {
    return new Promise((resolve) => {
      const net = G.online?.NET;
      const peer = net?.players?.find(p => p.id === targetPlayer.id);
      if (!peer || !peer.peerId) { resolve(chooseBotFavorCardToGive(targetPlayer)); return; }
      const reqId = `req_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      runtime._pendingReqs = runtime._pendingReqs || new Map();
      runtime._pendingReqs.set(reqId, (payload) => {
        const uid = payload?.cardUid;
        const card = targetPlayer.hand.find(c => c.uid === uid) || chooseBotFavorCardToGive(targetPlayer);
        resolve(card);
      });
      G.online.sendRequestToGuest(peer.peerId, { reqId, kind: 'favor-give', requesterName, hand: targetPlayer.hand.map(c => ({ uid: c.uid, type: c.type })) });
      setTimeout(() => {
        if (runtime._pendingReqs && runtime._pendingReqs.has(reqId)) {
          runtime._pendingReqs.delete(reqId);
          resolve(chooseBotFavorCardToGive(targetPlayer));
        }
      }, 20000);
    });
  }

  function requestRemoteSudoPick(actorPlayer, targetPlayer) {
    return new Promise((resolve) => {
      const peer = G.online?.NET?.players?.find(p => p.id === actorPlayer.id);
      const fallback = () => targetPlayer.hand[0]?.uid;
      if (!peer?.peerId) { resolve(fallback()); return; }
      const reqId = `req_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      runtime._pendingReqs = runtime._pendingReqs || new Map();
      runtime._pendingReqs.set(reqId, (payload) => resolve(payload?.cardUid ?? fallback()));
      G.online.sendRequestToGuest(peer.peerId, {
        reqId,
        kind: 'sudo-pick',
        targetName: targetPlayer.name,
        hand: targetPlayer.hand.map(c => ({ uid: c.uid, type: c.type })),
      });
      setTimeout(() => {
        if (runtime._pendingReqs && runtime._pendingReqs.has(reqId)) {
          runtime._pendingReqs.delete(reqId);
          resolve(fallback());
        }
      }, 20000);
    });
  }

  function requestRemoteGarbagePick(actorPlayer, discardCards) {
    return new Promise((resolve) => {
      const peer = G.online?.NET?.players?.find(p => p.id === actorPlayer.id);
      const fallback = () => discardCards[discardCards.length - 1]?.uid;
      if (!peer?.peerId) { resolve(fallback()); return; }
      const reqId = `req_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      runtime._pendingReqs = runtime._pendingReqs || new Map();
      runtime._pendingReqs.set(reqId, (payload) => resolve(payload?.cardUid ?? fallback()));
      G.online.sendRequestToGuest(peer.peerId, {
        reqId,
        kind: 'garbage-pick',
        cards: discardCards.map(c => ({ uid: c.uid, type: c.type })),
      });
      setTimeout(() => {
        if (runtime._pendingReqs && runtime._pendingReqs.has(reqId)) {
          runtime._pendingReqs.delete(reqId);
          resolve(fallback());
        }
      }, 20000);
    });
  }

  function requestRemoteComboPick(actorPlayer, targetName, cardCount) {
    return new Promise((resolve) => {
      if (!Number.isInteger(cardCount) || cardCount < 1) { resolve(null); return; }
      const peer = G.online?.NET?.players?.find((p) => p.id === actorPlayer.id);
      const fallback = () => Math.floor(Math.random() * cardCount);
      if (!peer?.peerId) { resolve(fallback()); return; }

      const reqId = `req_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      runtime._pendingReqs = runtime._pendingReqs || new Map();
      runtime._pendingReqs.set(reqId, (payload) => {
        const index = payload?.index;
        resolve(Number.isInteger(index) && index >= 0 && index < cardCount ? index : fallback());
      });
      G.online.sendRequestToGuest(peer.peerId, {
        reqId,
        kind: 'combo-pick',
        count: cardCount,
        targetName,
      });
      setTimeout(() => {
        if (runtime._pendingReqs && runtime._pendingReqs.has(reqId)) {
          runtime._pendingReqs.delete(reqId);
          G.online.sendRequestToGuest(peer.peerId, { reqId, kind: 'combo-cancel' });
          resolve(fallback());
        }
      }, 20000);
    });
  }

  function requestRemoteComboReveal(actorPlayer, targetPlayer, pickedIndex) {
    return new Promise((resolve) => {
      const peer = G.online?.NET?.players?.find((player) => player.id === targetPlayer.id);
      const cardType = targetPlayer.hand[pickedIndex]?.type;
      if (!peer?.peerId || !CARD_TYPES[cardType]) { resolve(); return; }

      const reqId = `req_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      runtime._pendingReqs = runtime._pendingReqs || new Map();
      runtime._pendingReqs.set(reqId, () => resolve());
      G.online.sendRequestToGuest(peer.peerId, {
        reqId,
        kind: 'combo-reveal',
        count: targetPlayer.hand.length,
        selectedIndex: pickedIndex,
        cardType,
        targetName: targetPlayer.name,
        thiefName: actorPlayer.name,
      });
      setTimeout(() => {
        if (runtime._pendingReqs?.has(reqId)) {
          runtime._pendingReqs.delete(reqId);
          G.online.sendRequestToGuest(peer.peerId, { reqId, kind: 'combo-cancel' });
          resolve();
        }
      }, 20000);
    });
  }

  function handleHostResponse(peerId, data) {
    const reqId = data.reqId;
    if (!reqId || !runtime._pendingReqs) return;
    const fn = runtime._pendingReqs.get(reqId);
    if (!fn) return;
    const player = runtime.state?.players.find((candidate) => candidate.peerId === peerId);
    if (data.status === 'torvalds-typing') {
      if (player?.alive) setTorvaldsTyping(player.id);
      return;
    }
    if (data.status === 'torvalds-done') {
      if (player && runtime.state?.torvaldsTypingPlayerId === player.id) setTorvaldsTyping(null);
      return;
    }
    if (player && runtime.state?.torvaldsTypingPlayerId === player.id) setTorvaldsTyping(null);
    runtime._pendingReqs.delete(reqId);
    fn(data);
  }

  async function handleGuestRequest(data) {
    if (data.kind === 'nope-choice') {
      const choices = Array.isArray(data.choices)
        ? data.choices.filter((type) => ['NOPE', 'ROLLBACK', 'TORVALDS'].includes(type))
        : [];
      runtime.activeGuestRequestId = data.reqId;
      let reaction;
      try {
        reaction = await G.askHumanNope(data.description || 'Pemain memainkan kartu aksi.', choices);
      } finally {
        runtime.activeGuestRequestId = null;
      }
      G.online.sendResponse({ reqId: data.reqId, reaction });
      return;
    }
    if (data.kind === 'nope-cancel') {
      G.resolveActiveNope(null);
      return;
    }
    if (data.kind === 'combo-cancel') {
      G.cancelStealPicker();
      return;
    }
    if (data.kind === 'torvalds-command') {
      const mode = ['turn', 'reaction', 'patch'].includes(data.mode) ? data.mode : 'turn';
      runtime.activeGuestRequestId = data.reqId;
      let command;
      try {
        command = await G.showTorvaldsTerminal({ mode, error: data.error || '' });
      } finally {
        runtime.activeGuestRequestId = null;
      }
      G.online.sendResponse({ reqId: data.reqId, command });
      return;
    }
    if (data.kind === 'turing-environment') {
      const environmentId = await G.chooseEnvironment();
      G.online.sendResponse({ reqId: data.reqId, environmentId });
      return;
    }
    if (data.kind === 'favor-give') {
      const hand = Array.isArray(data.hand) ? data.hand : (localPlayer()?.hand || []);
      const uid = await askHumanToGiveFavorCardRemote(data.requesterName || 'Lawan', hand);
      G.online.sendResponse({ reqId: data.reqId, cardUid: uid });
      return;
    }
    if (data.kind === 'sudo-pick') {
      const hand = Array.isArray(data.hand) ? data.hand : [];
      const uid = await G.showSudoPicker({ name: data.targetName || 'Lawan', hand });
      G.online.sendResponse({ reqId: data.reqId, cardUid: uid });
      return;
    }
    if (data.kind === 'garbage-pick') {
      const cards = Array.isArray(data.cards) ? data.cards : [];
      const uid = await G.showGarbagePicker(cards);
      G.online.sendResponse({ reqId: data.reqId, cardUid: uid });
      return;
    }
    if (data.kind === 'combo-pick') {
      const count = Number.isInteger(data.count) && data.count > 0 ? Math.min(data.count, 100) : 0;
      const index = count
        ? await G.showStealPicker({ count, targetName: data.targetName || 'lawan' })
        : null;
      G.online.sendResponse({ reqId: data.reqId, index });
      return;
    }
    if (data.kind === 'combo-reveal') {
      const count = Number.isInteger(data.count) && data.count > 0 ? Math.min(data.count, 100) : 0;
      const selectedIndex = Number.isInteger(data.selectedIndex) ? data.selectedIndex : -1;
      const cardType = CARD_TYPES[data.cardType] ? data.cardType : null;
      if (count && selectedIndex >= 0 && selectedIndex < count && cardType) {
        await G.showStealPicker({
          count,
          targetName: data.targetName || 'tanganmu',
          thiefName: data.thiefName || 'Lawan',
          autoPickIndex: selectedIndex,
          autoCardType: cardType,
        });
      }
      G.online.sendResponse({ reqId: data.reqId, ok: true });
      return;
    }
    if (data.kind === 'defuse-choice') {
      runtime.activeGuestRequestId = data.reqId;
      let cardType;
      try {
        cardType = await G.askHumanDefuse(!!data.hasDefuse, !!data.hasTorvalds);
      } finally {
        runtime.activeGuestRequestId = null;
      }
      let insertIdx = 0;
      if (cardType) insertIdx = await G.showDefuseModal(data.deckSize || 0);
      G.online.sendResponse({ reqId: data.reqId, cardType, insertIdx });
      return;
    }
    if (data.kind === 'peek') {
      const cards = Array.isArray(data.cards) ? data.cards : [];
      await G.showPeekModal(cards);
      G.online.sendResponse({ reqId: data.reqId, ok: true });
      return;
    }
  }

  function askHumanToGiveFavorCardRemote(requesterName, hand) {
    return new Promise((resolve) => {
      $('give-card-title').textContent = 'PULL REQUEST diminta!';
      $('give-card-desc').textContent = `${requesterName} meminta 1 kartu darimu. Pilih kartu yang akan kamu berikan.`;
      const list = $('give-card-list');
      list.innerHTML = '';
      hand.forEach((card) => {
        const meta = CARD_TYPES[card.type] || { name: card.type, desc: '' };
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'rounded-xl border border-slate-200 hover:border-teal-500 bg-slate-50 hover:bg-teal-50/40 p-1.5 transition text-left';
        btn.title = `${meta.name} — ${meta.desc || ''}`;
        const img = document.createElement('img');
        img.src = assetUrl(ASSETS.cards[card.type]);
        img.onerror = () => {
          img.onerror = null;
          img.src = assetUrl(ASSETS.cardBack);
        };
        img.alt = meta.name;
        img.className = 'block w-full object-contain';
        img.style.aspectRatio = '5 / 7';
        img.draggable = false;
        btn.appendChild(img);
        const label = document.createElement('div');
        label.className = 'mt-1.5 text-[10px] font-mono text-slate-700 font-semibold truncate text-center';
        label.textContent = meta.name;
        btn.appendChild(label);
        btn.onclick = () => { $('modal-give-card').classList.add('hidden'); resolve(card.uid); };
        list.appendChild(btn);
      });
      $('modal-give-card').classList.remove('hidden');
    });
  }

  function requestRemoteDefuse(targetPlayer) {
    return new Promise((resolve) => {
      const net = G.online?.NET;
      const peer = net?.players?.find(p => p.id === targetPlayer.id);
      const hasDefuse = targetPlayer.hand.some(c => c.type === 'DEFUSE');
      const hasTorvalds = targetPlayer.hand.some(c => c.type === 'TORVALDS');
      if (!peer || !peer.peerId) { resolve({ cardType: null, insertIdx: 0 }); return; }
      const reqId = `req_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      runtime._pendingReqs = runtime._pendingReqs || new Map();
      runtime._pendingReqs.set(reqId, (payload) => {
        const cardType = payload?.cardType;
        const valid = (cardType === 'DEFUSE' && hasDefuse) || (cardType === 'TORVALDS' && hasTorvalds);
        resolve({ cardType: valid ? cardType : null, insertIdx: Number(payload?.insertIdx || 0) });
      });
      G.online.sendRequestToGuest(peer.peerId, { reqId, kind: 'defuse-choice', hasDefuse, hasTorvalds, deckSize: runtime.state.deck.length });
      setTimeout(() => {
        if (runtime._pendingReqs && runtime._pendingReqs.has(reqId)) {
          runtime._pendingReqs.delete(reqId);
          if (runtime.state?.torvaldsTypingPlayerId === targetPlayer.id) setTorvaldsTyping(null);
          resolve({ cardType: null, insertIdx: 0 });
        }
      }, 20000);
    });
  }

  function requestRemoteTorvaldsCommand(player, mode, error = '') {
    return new Promise((resolve) => {
      const peer = G.online?.NET?.players?.find((candidate) => candidate.id === player.id);
      if (!peer?.peerId) { resolve(null); return; }
      const reqId = `req_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      runtime._pendingReqs = runtime._pendingReqs || new Map();
      runtime._pendingReqs.set(reqId, (payload) => resolve(typeof payload?.command === 'string' ? payload.command : null));
      G.online.sendRequestToGuest(peer.peerId, { reqId, kind: 'torvalds-command', mode, error });
      setTimeout(() => {
        if (runtime._pendingReqs?.has(reqId)) {
          runtime._pendingReqs.delete(reqId);
          resolve(null);
        }
      }, 20000);
    });
  }

  function requestRemoteEnvironment(player) {
    return new Promise((resolve) => {
      const peer = G.online?.NET?.players?.find((candidate) => candidate.id === player.id);
      if (!peer?.peerId) { resolve(null); return; }
      const reqId = `req_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      runtime._pendingReqs = runtime._pendingReqs || new Map();
      runtime._pendingReqs.set(reqId, (payload) => {
        resolve(typeof payload?.environmentId === 'string' && ENVIRONMENTS[payload.environmentId]
          ? payload.environmentId
          : null);
      });
      G.online.sendRequestToGuest(peer.peerId, { reqId, kind: 'turing-environment' });
      setTimeout(() => {
        if (runtime._pendingReqs?.has(reqId)) {
          runtime._pendingReqs.delete(reqId);
          resolve(null);
        }
      }, 20000);
    });
  }

  function requestRemotePeek(targetPlayer, topCards) {
    return new Promise((resolve) => {
      const net = G.online?.NET;
      const peer = net?.players?.find(p => p.id === targetPlayer.id);
      if (!peer || !peer.peerId) { resolve(); return; }
      const reqId = `req_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      runtime._pendingReqs = runtime._pendingReqs || new Map();
      runtime._pendingReqs.set(reqId, () => resolve());
      G.online.sendRequestToGuest(peer.peerId, { reqId, kind: 'peek', cards: topCards.map(c => ({ uid: c.uid, type: c.type })) });
      setTimeout(() => { if (runtime._pendingReqs && runtime._pendingReqs.has(reqId)) { runtime._pendingReqs.delete(reqId); resolve(); } }, 20000);
    });
  }

  G.online = Object.assign(G.online || {}, {
    onStartHost: () => { startOnlineHostGame(); },
    onStartGuest: (payload) => { applyGuestStart(payload); },
    onState: (state) => { applySyncedState(state); },
    onEvent: (event) => {
      if (runtime.mode !== 'online-guest' || !event || typeof event !== 'object') return;
      if (event.kind === 'card-play' && Array.isArray(event.types) &&
          event.types.every((type) => CARD_TYPES[type]) && Number.isInteger(event.actorId)) {
        run(() => G.animateCardPlay(event.types, event.actorId));
        return;
      }
      if (event.kind === 'card-draw' && Number.isInteger(event.playerId) &&
          (event.typeId == null || CARD_TYPES[event.typeId])) {
        run(() => G.animateCardDraw(event.typeId, event.playerId));
        return;
      }
      if (event.kind === 'card-transfer' && Number.isInteger(event.fromPlayerId) &&
          Number.isInteger(event.toPlayerId) && (event.typeId == null || CARD_TYPES[event.typeId])) {
        run(() => G.animateCardTransfer(event.typeId, event.fromPlayerId, event.toPlayerId));
        return;
      }
      if (event.kind === 'card-fx' && typeof event.type === 'string') {
        run(() => G.cardFx(event.type, { actorId: event.actorId, targetId: event.targetId }));
        return;
      }
      if (event.kind === 'player-fx' && Number.isInteger(event.playerId) && typeof event.type === 'string') {
        G.triggerPlayerFx(event.playerId, event.type, event.persistent ? null : (Number(event.durationMs) || 1500));
        return;
      }
      if (event.kind === 'player-fx-clear' && Number.isInteger(event.playerId)) {
        G.clearPlayerFx(event.playerId);
      }
    },
    onIntent: (peerId, intent) => { run(() => handleHostIntent(peerId, intent)); },
    onRequest: (data) => { run(() => handleGuestRequest(data)); },
    onResponse: (peerId, data) => { handleHostResponse(peerId, data); },
    onPlayerLeft: (peerId) => {
      if (!isHost() || !runtime.state) return;
      const gp = runtime.state.players.find(x => x.peerId === peerId);
      if (!gp) return;
      if (gp && gp.alive) {
        gp.alive = false;
        gp.disconnected = true;
        if (checkGameOver()) return;
        if (runtime.state.players[runtime.state.currentPlayerIdx]?.id === gp.id) {
          runtime.state.turnsRemaining = 1;
          advanceToNextAlivePlayer();
          runtime.state.busy = false;
        }
        renderAll();
      }
    },
  });

  G.Audio = (() => {
    const MUSIC_VOLUME = 0.2;
    const SFX_GAIN = 1.6;
    const tracks = {
      lobby: new Audio(assetUrl(ASSETS.audio.lobby)),
      game: new Audio(assetUrl(ASSETS.audio.game)),
    };
    Object.values(tracks).forEach((a) => { a.loop = true; a.preload = 'none'; a.volume = MUSIC_VOLUME; });
    let enabled = localStorage.getItem('kc_audio_enabled') === '1';
    let current = null;
    let desired = 'lobby';
    let audioContext = null;
    let sfxOutput = null;

    function getAudioContext() {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (!AudioContextClass) return null;
      if (!audioContext) audioContext = new AudioContextClass();
      if (audioContext.state === 'suspended') void audioContext.resume();
      return audioContext;
    }

    function getSfxOutput(ctx) {
      if (sfxOutput) return sfxOutput;
      const gain = ctx.createGain();
      const compressor = ctx.createDynamicsCompressor();
      gain.gain.value = SFX_GAIN;
      compressor.threshold.value = -12;
      compressor.knee.value = 8;
      compressor.ratio.value = 6;
      compressor.attack.value = 0.003;
      compressor.release.value = 0.16;
      gain.connect(compressor);
      compressor.connect(ctx.destination);
      sfxOutput = gain;
      return sfxOutput;
    }

    function playTone(ctx, [frequency, delay, duration, waveform, volume, endFrequency = frequency]) {
      const oscillator = ctx.createOscillator();
      const gain = ctx.createGain();
      const start = ctx.currentTime + delay;
      oscillator.type = waveform;
      oscillator.frequency.setValueAtTime(frequency, start);
      oscillator.frequency.exponentialRampToValueAtTime(Math.max(1, endFrequency), start + duration);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(volume, start + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
      oscillator.connect(gain);
      gain.connect(getSfxOutput(ctx));
      oscillator.start(start);
      oscillator.stop(start + duration + 0.01);
    }

    function playNoise(ctx, {
      delay = 0,
      duration = 0.08,
      volume = 0.05,
      filterType = 'bandpass',
      frequency = 1400,
      endFrequency = frequency,
      q = 0.8,
      attack = 0.004,
    } = {}) {
      const buffer = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * duration), ctx.sampleRate);
      const samples = buffer.getChannelData(0);
      for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
      const source = ctx.createBufferSource();
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();
      const start = ctx.currentTime + delay;
      source.buffer = buffer;
      filter.type = filterType;
      filter.Q.value = q;
      filter.frequency.setValueAtTime(frequency, start);
      filter.frequency.exponentialRampToValueAtTime(Math.max(1, endFrequency), start + duration);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(volume, start + Math.min(attack, duration / 2));
      gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
      source.connect(filter);
      filter.connect(gain);
      gain.connect(getSfxOutput(ctx));
      source.start(start);
    }

    function cardFlick(ctx, delay = 0, strength = 1) {
      playNoise(ctx, {
        delay,
        duration: 0.028,
        volume: 0.1 * strength,
        frequency: 2300,
        endFrequency: 850,
        q: 0.9,
      });
      playNoise(ctx, {
        delay: delay + 0.018,
        duration: 0.05,
        volume: 0.035 * strength,
        filterType: 'lowpass',
        frequency: 620,
        endFrequency: 260,
        q: 0.65,
      });
      playTone(ctx, [1050, delay, 0.018, 'triangle', 0.012, 260]);
    }

    function cardSlide(ctx, delay = 0, duration = 0.12, strength = 1) {
      playNoise(ctx, {
        delay,
        duration,
        volume: 0.055 * strength,
        frequency: 650,
        endFrequency: 2400,
        q: 0.55,
      });
    }

    function cardRiffle(ctx, delay = 0, strength = 1) {
      for (let i = 0; i < 12; i++) {
        const offset = delay + i * 0.043 + Math.random() * 0.018;
        const length = 0.026 + Math.random() * 0.035;
        playNoise(ctx, {
          delay: offset,
          duration: length,
          volume: (0.035 + Math.random() * 0.018) * strength,
          frequency: 1250 + Math.random() * 1500,
          endFrequency: 700 + Math.random() * 700,
          q: 0.75,
        });
      }
    }

    function playCardSound(cards) {
      if (!enabled) return;
      const ctx = getAudioContext();
      if (!ctx) return;
      const types = Array.isArray(cards) ? cards : [cards];
      if (types[0] === 'DRAW') {
        cardSlide(ctx, 0, 0.055, 0.8);
        cardFlick(ctx, 0.045, 0.85);
        return;
      }
      if (types[0] === 'TRANSFER') {
        cardSlide(ctx, 0, 0.14, 0.9);
        cardFlick(ctx, 0.12, 0.7);
        return;
      }
      types.forEach((_, index) => {
        const delay = index * 0.085;
        cardSlide(ctx, delay, 0.075, 0.8);
        cardFlick(ctx, delay + 0.06, 0.9);
      });
    }

    function playExplosion(ctx) {
      playTone(ctx, [78, 0, 0.72, 'sine', 0.16, 24]);
      playNoise(ctx, {
        duration: 0.48,
        volume: 0.16,
        filterType: 'lowpass',
        frequency: 1050,
        endFrequency: 75,
        q: 0.55,
        attack: 0.008,
      });
      playNoise(ctx, {
        delay: 0.035,
        duration: 0.58,
        volume: 0.065,
        filterType: 'lowpass',
        frequency: 420,
        endFrequency: 55,
        q: 0.7,
      });
      for (let i = 0; i < 7; i++) {
        playNoise(ctx, {
          delay: 0.055 + Math.random() * 0.34,
          duration: 0.018 + Math.random() * 0.035,
          volume: 0.035 + Math.random() * 0.02,
          filterType: 'highpass',
          frequency: 2200 + Math.random() * 2400,
          endFrequency: 900,
          q: 0.7,
        });
      }
    }

    function playEffect(name) {
      if (!enabled) return;
      const ctx = getAudioContext();
      if (!ctx) return;

      switch (name) {
        case 'ENV_SHIFT':
          playTone(ctx, [330, 0, 0.12, 'triangle', 0.07, 520]);
          playTone(ctx, [520, 0.1, 0.22, 'sine', 0.08, 780]);
          playNoise(ctx, { duration: 0.18, volume: 0.04, frequency: 1800, endFrequency: 3200 });
          break;
        case 'KERNEL_PANIC':
          playExplosion(ctx);
          break;
        case 'DEFUSE':
          playNoise(ctx, { duration: 0.32, volume: 0.045, frequency: 2400, endFrequency: 4200, q: 0.6 });
          playTone(ctx, [185, 0, 0.24, 'sine', 0.09, 520]);
          playTone(ctx, [520, 0.18, 0.3, 'triangle', 0.045, 980]);
          break;
        case 'SKIP':
          playNoise(ctx, { duration: 0.09, volume: 0.065, filterType: 'highpass', frequency: 1800, endFrequency: 500, q: 0.7 });
          playTone(ctx, [310, 0.02, 0.11, 'triangle', 0.04, 110]);
          break;
        case 'ATTACK':
        case 'FORK_BOMB':
          playTone(ctx, [125, 0, 0.24, 'sawtooth', 0.12, 42]);
          playNoise(ctx, { duration: 0.19, volume: 0.11, filterType: 'lowpass', frequency: 1700, endFrequency: 110, q: 0.6, attack: 0.003 });
          playNoise(ctx, { delay: 0.08, duration: 0.28, volume: 0.045, frequency: 350, endFrequency: 80, q: 0.65 });
          break;
        case 'PEEK':
          playNoise(ctx, { duration: 0.28, volume: 0.045, frequency: 420, endFrequency: 3200, q: 1.2 });
          playTone(ctx, [760, 0.2, 0.1, 'sine', 0.035, 1180]);
          break;
        case 'SHUFFLE':
        case 'GARBAGE':
          cardRiffle(ctx, 0, 1.15);
          break;
        case 'FAVOR':
        case 'SUDO':
          cardSlide(ctx, 0, 0.24, 1.1);
          playTone(ctx, [260, 0.12, 0.13, 'triangle', 0.045, 540]);
          break;
        case 'NOPE':
        case 'ROLLBACK':
          playNoise(ctx, { duration: 0.1, volume: 0.085, filterType: 'highpass', frequency: 2600, endFrequency: 700, q: 0.8 });
          playTone(ctx, [1150, 0, 0.09, 'square', 0.035, 240]);
          playTone(ctx, [92, 0.07, 0.16, 'sine', 0.075, 48]);
          break;
        case 'BUG':
          for (let i = 0; i < 4; i++) {
            playNoise(ctx, { delay: i * 0.055, duration: 0.024, volume: 0.07, frequency: 600 + Math.random() * 2400, endFrequency: 350, q: 1.3 });
          }
          playTone(ctx, [160, 0, 0.16, 'sawtooth', 0.045, 690]);
          break;
        case 'COOKIE':
          playTone(ctx, [740, 0, 0.12, 'sine', 0.045, 950]);
          playTone(ctx, [1120, 0.1, 0.17, 'sine', 0.035, 820]);
          playNoise(ctx, { delay: 0.08, duration: 0.08, volume: 0.025, frequency: 2800, endFrequency: 1500 });
          break;
        case 'PHISHING':
          playNoise(ctx, { duration: 0.34, volume: 0.07, frequency: 3400, endFrequency: 260, q: 0.8 });
          playTone(ctx, [390, 0, 0.34, 'sawtooth', 0.035, 82]);
          break;
        case 'SPAM':
          for (let i = 0; i < 4; i++) {
            playNoise(ctx, { delay: i * 0.075, duration: 0.035, volume: 0.075, frequency: 1700, endFrequency: 800, q: 0.8 });
            playTone(ctx, [145, i * 0.075, 0.045, 'square', 0.035, 90]);
          }
          break;
        case 'COMBO':
          playTone(ctx, [95, 0, 0.28, 'sine', 0.12, 38]);
          cardSlide(ctx, 0.02, 0.2, 1.2);
          playNoise(ctx, { delay: 0.08, duration: 0.22, volume: 0.08, filterType: 'lowpass', frequency: 1400, endFrequency: 120, q: 0.7 });
          break;
        case 'WIN':
          playTone(ctx, [523, 0, 0.16, 'triangle', 0.07]);
          playTone(ctx, [659, 0.13, 0.16, 'triangle', 0.07]);
          playTone(ctx, [784, 0.26, 0.16, 'triangle', 0.075]);
          playTone(ctx, [1047, 0.4, 0.32, 'sine', 0.075]);
          break;
        case 'LOSE':
          playTone(ctx, [440, 0, 0.18, 'triangle', 0.065, 370]);
          playTone(ctx, [370, 0.17, 0.2, 'triangle', 0.06, 294]);
          playTone(ctx, [294, 0.35, 0.35, 'sawtooth', 0.045, 185]);
          break;
        case 'UI_HOVER':
          playTone(ctx, [1180, 0, 0.035, 'sine', 0.018, 920]);
          break;
        case 'UI_SELECT':
          playNoise(ctx, { duration: 0.025, volume: 0.035, filterType: 'highpass', frequency: 2400, endFrequency: 1300 });
          playTone(ctx, [560, 0, 0.055, 'triangle', 0.035, 390]);
          break;
        case 'UI_CONFIRM':
          playNoise(ctx, { duration: 0.035, volume: 0.045, filterType: 'highpass', frequency: 2600, endFrequency: 1100 });
          playTone(ctx, [480, 0, 0.07, 'triangle', 0.045, 680]);
          playTone(ctx, [680, 0.045, 0.075, 'sine', 0.035, 850]);
          break;
        case 'UI_BACK':
          playTone(ctx, [670, 0, 0.07, 'triangle', 0.035, 390]);
          break;
        case 'UI_TOGGLE':
          playTone(ctx, [enabled ? 620 : 420, 0, 0.06, 'sine', 0.03, enabled ? 880 : 260]);
          break;
        default:
          break;
      }
    }

    function syncButtons() {
      const on = enabled;
      const src = assetUrl(on ? ASSETS.ui.audioOn : ASSETS.ui.audioOff);
      const alt = on ? 'Audio aktif' : 'Audio mati';
      ['audio-toggle-icon', 'audio-toggle-icon-lobby'].forEach((id) => {
        const img = $(id);
        if (img) { img.src = src; img.alt = alt; }
      });
      ['btn-audio-toggle', 'btn-audio-toggle-lobby'].forEach((id) => {
        const btn = $(id);
        if (btn) btn.setAttribute('aria-pressed', on ? 'true' : 'false');
      });
    }

    async function play(name) {
      desired = name;
      const next = tracks[name];
      if (!next) return;
      if (current && current !== next) current.pause();
      current = next;
      if (!enabled) return;
      try { await next.play(); } catch (_) {}
    }

    function stop() {
      if (current) { current.pause(); current.currentTime = 0; }
      current = null;
    }

    async function setEnabled(v) {
      enabled = !!v;
      localStorage.setItem('kc_audio_enabled', enabled ? '1' : '0');
      syncButtons();
      if (enabled) {
        getAudioContext();
        await play(desired);
      }
      else { Object.values(tracks).forEach((a) => a.pause()); }
    }

    async function toggle() { await setEnabled(!enabled); }
    async function unlockAndPlay(name) { desired = name; if (enabled) await play(name); syncButtons(); }

    Object.entries(tracks).forEach(([name, a]) => {
      a.addEventListener('error', () => {});
    });

    syncButtons();
    return { play, stop, toggle, setEnabled, unlockAndPlay, syncButtons, playCardSound, playEffect, get enabled() { return enabled; } };
  })();

  const audioBtn = $('btn-audio-toggle');
  const audioBtnLobby = $('btn-audio-toggle-lobby');
  if (audioBtn) audioBtn.addEventListener('click', () => G.Audio.toggle());
  if (audioBtnLobby) audioBtnLobby.addEventListener('click', () => G.Audio.toggle());
  document.addEventListener('click', (event) => {
    const button = event.target.closest('#lobby-screen button, #ai-settings-screen button, #online-screen button');
    if (!button || button.disabled) return;
    if (button.id.includes('audio-toggle')) {
      G.Audio.playEffect('UI_TOGGLE');
    } else if (button.id.includes('back') || button.id.includes('leave') || button.id.includes('close') || button.id.includes('cancel')) {
      G.Audio.playEffect('UI_BACK');
    } else if (button.matches('.lobby-menu-option, #btn-start-game, #btn-online-create, #btn-online-join')) {
      G.Audio.playEffect('UI_CONFIRM');
    } else {
      G.Audio.playEffect('UI_SELECT');
    }
  });
  document.addEventListener('pointerover', (event) => {
    const option = event.target.closest('#lobby-screen .lobby-menu-option, #ai-settings-screen .bot-opt');
    if (!option || (event.relatedTarget instanceof Node && option.contains(event.relatedTarget))) return;
    G.Audio.playEffect('UI_HOVER');
  });
  document.addEventListener('pointerdown', () => {
    if (G.Audio && G.Audio.enabled) {
      G.Audio.unlockAndPlay($('game-screen').classList.contains('hidden') ? 'lobby' : 'game');
    }
  }, { passive: true });

  const _startNewGame = startNewGame;
  startNewGame = function() {
    hideSpectatorBar();
    _startNewGame();
    G.Audio && G.Audio.play('game');
  };

  const lobbyCardImgs = [...document.querySelectorAll('[data-lobby-random-card]')];
  const lobbyCardTypes = Object.keys(ASSETS.cards).filter((type) => type !== 'KERNEL_PANIC');
  shuffleArray(lobbyCardTypes);
  lobbyCardImgs.forEach((img, index) => {
    img.onerror = () => {
      img.onerror = null;
      img.src = assetUrl(ASSETS.cardBack);
    };
    img.src = assetUrl(ASSETS.cards[lobbyCardTypes[index % lobbyCardTypes.length]]);
  });
  setupDeckArt();
})();