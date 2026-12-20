(() => {
  const G = window.Game;
  const {
    $,
    ASSETS,
    CARD_TYPES,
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

  function buildActionDeck() {
    const types = ['SKIP', 'ATTACK', 'PEEK', 'SHUFFLE', 'FAVOR', 'NOPE', 'BUG', 'COOKIE', 'PHISHING', 'SPAM'];
    const deck = [];
    for (const t of types) {
      for (let i = 0; i < 4; i++) deck.push(makeCard(t));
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
  function localPlayerId() { return (typeof runtime.myPlayerId === 'number') ? runtime.myPlayerId : 0; }
  function localPlayer() { return runtime.state?.players?.find(p => p.id === localPlayerId()) || runtime.state?.players?.[0]; }
  function isLocalTurn() {
    const st = runtime.state; if (!st) return false;
    const p = st.players[st.currentPlayerIdx];
    return !!p && p.id === localPlayerId() && !!p.alive;
  }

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
    if (name !== 'game') hideSpectatorBar();
    if (G.Audio) G.Audio.play(name === 'game' ? 'game' : 'lobby');
  }

  function startNewGame() {
    runtime.mode = 'local';
    runtime.myPlayerId = 0;
    runtime.gameToken++;
    hideAllModals();
    hideSpectatorBar();
    runtime.uidCounter = 1;
    runtime.playerFx = {};
    runtime.knownHandUids = new Set();
    runtime.lastTurnPlayerId = null;
    runtime.dragCardUid = null;

    const nameInput = $('player-name-input');
    const pickedName = (window.Game.normalizePlayerName ? window.Game.normalizePlayerName(nameInput ? nameInput.value : runtime.playerName || '') : (nameInput ? nameInput.value : runtime.playerName || '').trim());
    runtime.playerName = (window.Game.isValidPlayerName && window.Game.isValidPlayerName(pickedName)) ? pickedName : (runtime.playerName || 'Player');
    localStorage.setItem('ie_player_name', runtime.playerName);

    showScreen('game');

    const players = [{ id: 0, name: runtime.playerName, avatarUrl: runtime.playerAvatar || '', isBot: false, alive: true, hand: [], knownTop: null, knownTop3: null }];
    for (let i = 0; i < runtime.selectedBotCount; i++) {
      const profile = (window.Game.BOT_PROFILES && window.Game.BOT_PROFILES[i]) || { name: `Bot-${i + 1}`, avatar: '' };
      const avatarUrl = profile.avatar ? (profile.avatar.startsWith('data:') || profile.avatar.startsWith('http') ? profile.avatar : (window.Game.ASSET_BASE + profile.avatar)) : '';
      players.push({ id: i + 1, name: profile.name || `Bot-${i + 1}`, avatarUrl, isBot: true, alive: true, hand: [], knownTop: null, knownTop3: null });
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

  function getPlayerIndexById(id) {
    return runtime.state.players.findIndex((p) => p.id === id);
  }
  function removeCardFromHand(playerId, uid) {
    const p = getPlayerById(playerId);
    if (!p) return null;
    const idx = p.hand.findIndex((c) => c.uid === uid);
    if (idx === -1) return null;
    return p.hand.splice(idx, 1)[0];
  }

  async function playComboPair(actorId, targetId, cardType) {
    const state = runtime.state;
    const actor = getPlayerById(actorId);
    const target = getPlayerById(targetId);
    if (!actor || !target || !actor.alive || !target.alive || target.id === actor.id) return false;
    if (target.hand.length === 0 || !G.isComboType(cardType)) return false;

    const pair = actor.hand.filter((c) => c.type === cardType).slice(0, 2);
    if (pair.length < 2) return false;

    state.busy = true;
    state.selectedCardUids = [];
    actor.hand = actor.hand.filter((c) => c.uid !== pair[0].uid && c.uid !== pair[1].uid);
    renderAll();

    await G.animateCardPlay([pair[0].type, pair[1].type], actorId);
    state.discard.push(pair[0], pair[1]);
    triggerPlayerFx(actorId, 'favor', 1500);
    triggerPlayerFx(targetId, 'favor', 1500);
    renderAll();

    const cancelled = await resolveNopeChain(actorId, `pasangan ${CARD_TYPES[cardType].name}`, 'COMBO');
    if (cancelled || !target.alive || target.hand.length === 0) {
      state.busy = false;
      renderAll();
      return true;
    }

    await G.cardFx('COMBO', { actorId, targetId });
    const faces = shuffleArray(target.hand.map((c) => ({ uid: c.uid, type: c.type })));
    let pickedUid;
    const actorIsRemoteGuest = isOnline() && isHost() && !actor.isBot && actor.id !== localPlayerId();
    const targetIsRemoteGuest = isOnline() && isHost() && !target.isBot && target.id !== localPlayerId();

    if (!actor.isBot && !actorIsRemoteGuest) {
      pickedUid = await G.showStealPicker({ thiefId: actorId, targetId, cards: faces, mode: 'pick' });
    } else if (actorIsRemoteGuest) {
      pickedUid = await requestRemoteComboPick(actor, target, faces);
    } else if (!target.isBot && !targetIsRemoteGuest) {
      const chosen = faces[Math.floor(Math.random() * faces.length)];
      pickedUid = await G.showStealPicker({ thiefId: actorId, targetId, cards: faces, mode: 'victim', chosenUid: chosen.uid });
    } else {
      const chosen = faces[Math.floor(Math.random() * faces.length)];
      await G.animateCardTransfer(chosen.type, targetId, actorId);
      pickedUid = chosen.uid;
    }

    if (targetIsRemoteGuest) {
      await requestRemoteComboReveal(actor, target, faces, pickedUid);
    } else if (actorIsRemoteGuest && target.id === localPlayerId()) {
      await G.showStealPicker({ thiefId: actorId, targetId, cards: faces, mode: 'victim', chosenUid: pickedUid });
    }

    let idx = target.hand.findIndex((c) => c.uid === pickedUid);
    if (idx === -1) idx = Math.floor(Math.random() * target.hand.length);
    const [stolen] = target.hand.splice(idx, 1);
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
      DEFUSE: 100, NOPE: 80, ATTACK: 70, SKIP: 60, SHUFFLE: 50, PEEK: 40, FAVOR: 35,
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
    const playerIdx = getPlayerIndexById(playerId);
    const meta = CARD_TYPES[card.type];
    let targetId = null;

    state.busy = true;

    if (card.type === 'FAVOR') {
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
        targetId = await chooseTargetModal(
          'PULL REQUEST / FAVOR',
          'Pilih lawan yang akan diminta 1 kartu. (Sesuai aturan: lawan memilih kartu apa yang diberikan.)'
        );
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
      triggerPlayerFx(targetId, 'favor', 1600);
    }

    removeCardFromHand(player.id, card.uid);
    renderAll();
    await G.animateCardPlay([card.type], player.id);
    state.discard.push(card);
    renderAll();

    const cancelled = await resolveNopeChain(player.id, meta.name, card.type);
    if (cancelled) {
      state.busy = false;
      renderAll();
      if (player.isBot) {
        await delay(600);
        await runBotTurnStep();
      }
      return;
    }

    if (card.type !== 'ATTACK') {
      await G.cardFx(card.type, { actorId: player.id, targetId });
    }

    if (card.type === 'SKIP') {
      await endSingleTurn();
      return;
    }

    if (card.type === 'ATTACK') {
      state.turnsRemaining = state.turnsRemaining > 1 ? state.turnsRemaining + 2 : 2;
      advanceToNextAlivePlayer();
      const victim = state.players[state.currentPlayerIdx];
      triggerPlayerFx(victim.id, 'attack', 1500);
      await G.cardFx('ATTACK', { actorId: player.id, targetId: victim.id });
      state.busy = false;
      renderAll();
      if (victim.isBot) {
        await delay(900);
        await runBotTurnStep();
      }
      return;
    }

    if (card.type === 'SHUFFLE') {
      shuffleArray(state.deck);
      clearKnownTops();
    }

    if (card.type === 'PEEK') {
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

    if (card.type === 'FAVOR') {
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

    state.busy = false;
    renderAll();
    if (player.isBot && !state.gameOver) {
      await delay(850);
      await runBotTurnStep();
    }
  }

  async function resolveNopeChain(actorId, actionLabel, typeId) {
    const state = runtime.state;
    let isCancelled = false;
    let lastActorId = actorId;

    while (true) {
      let someoneNoped = false;
      const responder = await askNopeResponder(lastActorId, actionLabel);
      if (responder) {
        const nopeCard = responder.player.hand.find((c) => c.type === 'NOPE');
        if (nopeCard) {
          removeCardFromHand(responder.player.id, nopeCard.uid);
          renderAll();
          await G.animateCardPlay(['NOPE'], responder.player.id);
          state.discard.push(nopeCard);
          isCancelled = !isCancelled;
          lastActorId = responder.player.id;
          someoneNoped = true;
          triggerPlayerFx(responder.player.id, 'nope', 1200);
          renderAll();
          await G.cardFx('NOPE', { actorId: responder.player.id });
          continue;
        }
      }

      const botsWithNope = state.players.filter(
        (p) => p.isBot && p.alive && p.id !== lastActorId && p.hand.some((c) => c.type === 'NOPE')
      );
      for (const bot of botsWithNope) {
        const chance = typeId === 'ATTACK' ? 0.55 : typeId === 'FAVOR' ? 0.45 : 0.25;
        if (Math.random() < chance) {
          await delay(650);
          const nopeCard = bot.hand.find((c) => c.type === 'NOPE');
          removeCardFromHand(bot.id, nopeCard.uid);
          renderAll();
          await G.animateCardPlay(['NOPE'], bot.id);
          state.discard.push(nopeCard);
          isCancelled = !isCancelled;
          lastActorId = bot.id;
          someoneNoped = true;
          triggerPlayerFx(bot.id, 'nope', 1200);
          renderAll();
          await G.cardFx('NOPE', { actorId: bot.id });
          break;
        }
      }

      if (!someoneNoped) break;
    }

    return isCancelled;
  }

  async function askNopeResponder(lastActorId, actionLabel) {
    const state = runtime.state;
    const local = localPlayer();
    const localNope = local?.hand.find((c) => c.type === 'NOPE');
    const canPromptLocal = !!(local && local.alive && local.id !== lastActorId && localNope && (!isOnline() || isHost()));
    const net = G.online?.NET;
    const remotePlayers = isOnline() && isHost()
      ? state.players.filter((p) =>
        !p.isBot &&
        p.alive &&
        p.id !== lastActorId &&
        p.peerId &&
        p.hand.some((c) => c.type === 'NOPE') &&
        net?.hostConns?.has(p.peerId)
      )
      : [];

    if (!canPromptLocal && remotePlayers.length === 0) return null;

    const actorName = getPlayerById(lastActorId)?.name || 'Pemain';
    const description = `${actorName} memainkan ${actionLabel}.`;
    if (remotePlayers.length === 0) {
      return await askHumanNope(description) ? { player: local, reqId: null } : null;
    }

    runtime._pendingReqs = runtime._pendingReqs || new Map();
    let resolveRemoteWinner;
    const remoteWinner = new Promise((resolve) => { resolveRemoteWinner = resolve; });
    const requests = remotePlayers.map((player) => {
      const reqId = `nope_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      runtime._pendingReqs.set(reqId, (payload) => {
        const card = player.hand.find((c) => c.type === 'NOPE');
        if (payload?.used && player.alive && card) {
          resolveRemoteWinner({ player, reqId });
        }
      });
      G.online.sendRequestToGuest(player.peerId, { reqId, kind: 'nope-choice', description });
      return { player, reqId };
    });

    const localWinner = canPromptLocal
      ? askHumanNope(description).then((used) => used ? { player: local, reqId: null } : new Promise(() => {}))
      : new Promise(() => {});
    let timeoutId;
    const timeout = new Promise((resolve) => {
      timeoutId = setTimeout(() => resolve(null), 3500);
    });
    const winner = await Promise.race([localWinner, remoteWinner, timeout]);
    clearTimeout(timeoutId);

    requests.forEach(({ player, reqId }) => {
      if (reqId === winner?.reqId) return;
      runtime._pendingReqs.delete(reqId);
      G.online.sendRequestToGuest(player.peerId, { reqId, kind: 'nope-cancel' });
    });
    if (canPromptLocal && winner?.player.id !== local.id) G.resolveActiveNope(false);
    return winner;
  }

  async function drawCardForPlayer(playerId) {
    const state = runtime.state;
    const player = getPlayerById(playerId);
    const playerIdx = getPlayerIndexById(playerId);

    if (state.deck.length === 0) {
      await endSingleTurn();
      return;
    }

    const drawn = state.deck.shift();
    clearKnownTops();
    if (G.animateCardDraw) await G.animateCardDraw(drawn.type, player.id);

    if (drawn.type !== 'KERNEL_PANIC') {
      player.hand.push(drawn);
      renderAll();
      await delay(400);
      await endSingleTurn();
      return;
    }

    player.panicPending = true;
    triggerPlayerFx(player.id, 'panic', null);
    G.cardFx('KERNEL_PANIC', { actorId: player.id }).catch(() => {});
    await delay(450);

    const defuseCard = player.hand.find((c) => c.type === 'DEFUSE');
    let shouldDefuse = Boolean(defuseCard);

    if (!player.isBot) {
      if (isOnline() && isHost() && player.id !== localPlayerId()) {
        const r = await requestRemoteDefuse(player);
        shouldDefuse = !!r.used && !!defuseCard;
        player._remoteInsertIdx = Math.max(0, Math.min(runtime.state.deck.length, Number(r.insertIdx || 0)));
      } else if (isOnline() && !isHost() && player.id === localPlayerId()) {
        // guest should not be here; host decides
        shouldDefuse = false;
      } else {
        shouldDefuse = await G.askHumanDefuse(Boolean(defuseCard));
      }
    }

    if (!shouldDefuse || !defuseCard) {
      player.panicPending = false;
      player.alive = false;
      state.discard.push(drawn);
      G.clearPlayerFx(player.id);
      renderAll();

      if (player.id === localPlayerId()) {
        showSpectatorBar();
      }

      if (checkGameOver()) return;

      state.turnsRemaining = 1;
      advanceToNextAlivePlayer();
      state.busy = false;
      renderAll();
      if (state.players[state.currentPlayerIdx].isBot && (!isOnline() || isHost())) {
        await delay(1000);
        await runBotTurnStep();
      }
      return;
    }

    removeCardFromHand(player.id, defuseCard.uid);
    renderAll();
    await G.animateCardPlay(['DEFUSE'], player.id);
    state.discard.push(defuseCard);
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
    await delay(400);
    await endSingleTurn();
  }

  async function endSingleTurn() {
    const state = runtime.state;
    if (checkGameOver()) return;

    state.turnsRemaining -= 1;
    if (state.turnsRemaining <= 0) {
      state.turnsRemaining = 1;
      advanceToNextAlivePlayer();
    }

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

  function checkGameOver() {
    const state = runtime.state;
    const alive = state.players.filter((p) => p.alive);

    if (alive.length > 1) return false;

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

  function findComboPair(hand) {
    const map = {};
    for (const c of hand) {
      if (!G.isComboType(c.type)) continue;
      (map[c.type] = map[c.type] || []).push(c);
      if (map[c.type].length === 2) return map[c.type];
    }
    return null;
  }

  async function runBotTurnStep() {
    const state = runtime.state;
    if (!state || state.gameOver) return;
    if (isOnline() && !isHost()) return;
    const bot = state.players[state.currentPlayerIdx];
    if (!bot || !bot.isBot || !bot.alive) return;

    state.busy = true;
    renderAll();
    await delay(900);

    if (bot.knownTop === 'KERNEL_PANIC') {
      const escapeCard =
        bot.hand.find((c) => c.type === 'ATTACK') ||
        bot.hand.find((c) => c.type === 'SKIP') ||
        bot.hand.find((c) => c.type === 'SHUFFLE');
      if (escapeCard) {
        await playActionCard(bot.id, escapeCard);
        return;
      }
    }

    const peekCard = bot.hand.find((c) => c.type === 'PEEK');
    if (peekCard && !bot.knownTop && Math.random() < 0.4) {
      await playActionCard(bot.id, peekCard);
      return;
    }

    const targets = state.players.filter((p) => p.alive && p.id !== bot.id && p.hand.length > 0);

    const pair = findComboPair(bot.hand);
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
        bot.hand.find((c) => c.type === 'ATTACK') ||
        bot.hand.find((c) => c.type === 'SKIP');
      if (tactical && Math.random() < 0.55) {
        await playActionCard(bot.id, tactical);
        return;
      }
    }

    const favor = bot.hand.find((c) => c.type === 'FAVOR');
    if (favor && targets.length > 0 && Math.random() < 0.35) {
      await playActionCard(bot.id, favor);
      return;
    }

    await drawCardForPlayer(bot.id);
  }

  function handlePlayerCardClick(card) {
    const state = runtime.state;
    if (card.type === 'NOPE' && G.isNopeWindowOpen && G.isNopeWindowOpen()) {
      G.resolveActiveNope(true);
      return;
    }
    const me = localPlayer();
    if (!me || state.gameOver || state.busy || state.currentPlayerIdx !== state.players.findIndex(p=>p.id===me.id) || !me.alive) return;
    const meta = CARD_TYPES[card.type];

    if (meta.category === 'defuse' || meta.category === 'nope') {
      return;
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
            `Pilih target. Setelah itu tangan target muncul tertutup dan kamu memilih 1 kartunya. Pasangan: ${CARD_TYPES[c1.type].name}.`
          );
          state.selectedCardUids = [];
          if (targetId !== null) {
            if (isOnline() && !isHost()) { state.busy = false; renderAll(); G.online?.sendIntent({ kind:'combo', cardType:c1.type, targetId }); return; }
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

    if (card.type === 'FAVOR') {
      state.selectedCardUids = [];
      run(async () => {
        state.busy = true; renderAll();
        const targetId = await chooseTargetModal('PULL REQUEST / FAVOR', 'Pilih lawan yang akan diminta 1 kartu. (Lawan memilih kartu yang diberikan.)');
        state.busy = false;
        if (targetId == null) { renderAll(); return; }
        if (isOnline() && !isHost()) { G.online?.sendIntent({ kind:'play', cardUid: card.uid, targetId }); renderAll(); return; }
        await playActionCard(me.id, card, targetId);
      });
      return;
    }

    state.selectedCardUids = [];
    if (isOnline() && !isHost()) { G.online?.sendIntent({ kind:'play', cardUid: card.uid }); return; }
    run(() => playActionCard(localPlayerId(), card));
  }

  async function handlePlayerDraw() {
    const state = runtime.state;
    if (!state || state.gameOver || state.busy) return;
    const me = localPlayer();
    if (!me || !me.alive || state.players[state.currentPlayerIdx].id !== me.id) return;
    if (isOnline() && !isHost()) { G.online?.sendIntent({ kind:'draw' }); return; }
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

    if (card.type === 'FAVOR') {
      state.selectedCardUids = [];
      run(async () => {
        state.busy = true; renderAll();
        const targetId = await chooseTargetModal('PULL REQUEST / FAVOR', 'Pilih lawan yang akan diminta 1 kartu. (Lawan memilih kartu yang diberikan.)');
        state.busy = false;
        if (targetId == null) { renderAll(); return; }
        if (isOnline() && !isHost()) { G.online?.sendIntent({ kind: 'play', cardUid: card.uid, targetId }); renderAll(); return; }
        await playActionCard(me.id, card, targetId);
      });
      return;
    }

    state.selectedCardUids = [];
    if (isOnline() && !isHost()) { G.online?.sendIntent({ kind: 'play', cardUid: card.uid }); return; }
    run(() => playActionCard(me.id, card));
  }

  function handleCardDropOnTarget(cardUid, targetId) {
    const state = runtime.state;
    if (!state || state.gameOver || state.busy) return;
    const me = localPlayer();
    if (!me || !me.alive) return;
    if (state.players[state.currentPlayerIdx].id !== me.id) return;
    const card = me.hand.find((c) => c.uid === cardUid);
    if (!card) return;
    const target = getPlayerById(targetId);
    if (!target || !target.alive || target.id === me.id) return;

    if (card.type === 'FAVOR') {
      state.selectedCardUids = [];
      if (isOnline() && !isHost()) { G.online?.sendIntent({ kind: 'play', cardUid: card.uid, targetId }); return; }
      run(() => playActionCard(me.id, card, targetId));
      return;
    }

    if (G.isComboType(card.type)) {
      const pair = me.hand.filter((c) => c.type === card.type);
      if (pair.length >= 2 && target.hand.length > 0) {
        state.selectedCardUids = [];
        if (isOnline() && !isHost()) { G.online?.sendIntent({ kind: 'combo', cardType: card.type, targetId }); return; }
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
  $('btn-back-setup').addEventListener('click', () => {
    runtime.gameToken++;
    hideAllModals();
    hideSpectatorBar();
    if (runtime.mode === 'online-host' || runtime.mode === 'online-guest') {
      if (G.online && G.online.leaveRoom) { G.online.leaveRoom(); return; }
    }
    runtime.mode = 'local';
    runtime.myPlayerId = 0;
    showScreen('menu');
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
  function cloneStateForPlayer(playerId) {
    const st = runtime.state;
    if (!st) return null;
    return {
      players: st.players.map(p => ({
        id: p.id,
        name: p.name,
        avatarUrl: p.avatarUrl || '',
        isBot: !!p.isBot,
        alive: !!p.alive,
        handCount: p.hand.length,
        hand: p.id === playerId ? p.hand.map(c => ({ uid: c.uid, type: c.type })) : [],
        knownTop: p.id === playerId ? p.knownTop : null,
        knownTop3: p.id === playerId ? (p.knownTop3 ? [...p.knownTop3] : null) : null,
      })),
      deck: st.deck.map(c => ({ uid: c.uid, type: c.type })), // host keeps truth; guests won't see types except count? we'll sanitize
      deckCount: st.deck.length,
      discard: st.discard.map(c => ({ uid: c.uid, type: c.type })),
      currentPlayerIdx: st.currentPlayerIdx,
      turnsRemaining: st.turnsRemaining,
      busy: !!st.busy,
      selectedCardUids: pIdSel(st, playerId),
      gameOver: !!st.gameOver,
    };
  }
  function pIdSel(st, playerId) { return playerId === localPlayerId() ? [...st.selectedCardUids] : []; }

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
      selectedCardUids: [],
      gameOver: !!st.gameOver,
      winnerId: st.winnerId ?? null,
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
    if (isOnline() && isHost()) scheduleBroadcastState();
  };

  function buildOnlineDeck(playerCount) {
    const types = ['SKIP', 'ATTACK', 'PEEK', 'SHUFFLE', 'FAVOR', 'NOPE', 'BUG', 'COOKIE', 'PHISHING', 'SPAM'];
    const deck = [];
    for (const t of types) for (let i = 0; i < 4; i++) deck.push(makeCard(t));
    // scale a bit for 2 players to avoid too long? keep simple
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
    hideAllModals();
    hideSpectatorBar();
    runtime.uidCounter = 1;
    runtime.playerFx = {};
    runtime.knownHandUids = new Set();
    runtime.lastTurnPlayerId = null;
    runtime.dragCardUid = null;

    saveProfileFromInputs();
    const host = roster.find(p => p.isHost) || roster[0];
    host.name = runtime.playerName || host.name || 'Host';
    host.avatarUrl = runtime.playerAvatar || host.avatarUrl || '';

    showScreen('game');

    const players = roster.map((p, idx) => ({
      id: (typeof p.id === 'number' ? p.id : idx),
      name: p.name || `Player ${idx+1}`,
      avatarUrl: p.avatarUrl || '',
      isBot: false,
      alive: true,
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
    // extra defuses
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
    hideAllModals();
    hideSpectatorBar();
    runtime.playerFx = {};
    runtime.knownHandUids = new Set();
    runtime.lastTurnPlayerId = null;
    runtime.dragCardUid = null;
    runtime.uidCounter = 1;
    showScreen('game');
    // state will arrive via game:state
    runtime.state = {
      players: (payload.players || []).map(p => ({ id:p.id, name:p.name, avatarUrl:p.avatarUrl||'', isBot:false, alive:true, hand:[], handCount:0, knownTop:null, knownTop3:null })),
      deck: [],
      discard: [],
      currentPlayerIdx: 0,
      turnsRemaining: 1,
      busy: false,
      selectedCardUids: [],
      gameOver: false,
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
      // preserve local selection
      const sel = runtime.state.selectedCardUids || [];
      runtime.state = st;
      runtime.state.selectedCardUids = sel.filter(uid => {
        const me = runtime.state.players.find(p => p.id === localPlayerId());
        return me && me.hand && me.hand.some(c => c.uid === uid);
      });
    }
    // normalize
    if (runtime.state && runtime.state.players) {
      runtime.state.players.forEach(p => {
        if (!Array.isArray(p.hand)) p.hand = [];
        if (typeof p.handCount !== 'number') p.handCount = p.hand.length;
      });
    }
    const me = runtime.state.players.find(p => p.id === localPlayerId());
    if (wasAlive && me && !me.alive && !runtime.state.gameOver) showSpectatorBar();
    if (runtime.state.gameOver) hideSpectatorBar();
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
    if (st.gameOver || st.busy) return;
    if (st.players[st.currentPlayerIdx].id !== player.id) return;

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
        await playComboPair(player.id, targetId, cardType);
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
      const reqId = `req_${Date.now()}_${Math.random().toString(36).slice(2,8)}`;
      runtime._pendingReqs = runtime._pendingReqs || new Map();
      runtime._pendingReqs.set(reqId, (payload) => {
        const uid = payload?.cardUid;
        const card = targetPlayer.hand.find(c => c.uid === uid) || chooseBotFavorCardToGive(targetPlayer);
        resolve(card);
      });
      G.online.sendRequestToGuest(peer.peerId, { reqId, kind: 'favor-give', requesterName, hand: targetPlayer.hand.map(c => ({ uid:c.uid, type:c.type })) });
      // timeout fallback
      setTimeout(() => {
        if (runtime._pendingReqs && runtime._pendingReqs.has(reqId)) {
          runtime._pendingReqs.delete(reqId);
          resolve(chooseBotFavorCardToGive(targetPlayer));
        }
      }, 20000);
    });
  }

  function requestRemoteComboPick(actorPlayer, targetPlayer, cards) {
    return new Promise((resolve) => {
      const peer = G.online?.NET?.players?.find((p) => p.id === actorPlayer.id);
      const chooseRandomCard = () => cards[Math.floor(Math.random() * cards.length)]?.uid;
      if (!peer?.peerId) { resolve(chooseRandomCard()); return; }

      const reqId = `req_${Date.now()}_${Math.random().toString(36).slice(2,8)}`;
      runtime._pendingReqs = runtime._pendingReqs || new Map();
      runtime._pendingReqs.set(reqId, (payload) => {
        const selected = cards.find((card) => card.uid === payload?.cardUid);
        resolve(selected ? selected.uid : chooseRandomCard());
      });
      G.online.sendRequestToGuest(peer.peerId, {
        reqId,
        kind: 'combo-pick',
        thiefId: actorPlayer.id,
        targetId: targetPlayer.id,
        cards,
      });
      setTimeout(() => {
        if (runtime._pendingReqs && runtime._pendingReqs.has(reqId)) {
          runtime._pendingReqs.delete(reqId);
          resolve(chooseRandomCard());
        }
      }, 20000);
    });
  }

  function requestRemoteComboReveal(actorPlayer, targetPlayer, cards, chosenUid) {
    return new Promise((resolve) => {
      const peer = G.online?.NET?.players?.find((p) => p.id === targetPlayer.id);
      if (!peer?.peerId) { resolve(); return; }

      const reqId = `req_${Date.now()}_${Math.random().toString(36).slice(2,8)}`;
      runtime._pendingReqs = runtime._pendingReqs || new Map();
      runtime._pendingReqs.set(reqId, () => resolve());
      G.online.sendRequestToGuest(peer.peerId, {
        reqId,
        kind: 'combo-reveal',
        thiefId: actorPlayer.id,
        targetId: targetPlayer.id,
        cards,
        chosenUid,
      });
      setTimeout(() => {
        if (runtime._pendingReqs && runtime._pendingReqs.has(reqId)) {
          runtime._pendingReqs.delete(reqId);
          resolve();
        }
      }, 20000);
    });
  }

  function handleHostResponse(peerId, data) {
    const reqId = data.reqId;
    if (!reqId || !runtime._pendingReqs) return;
    const fn = runtime._pendingReqs.get(reqId);
    if (fn) { runtime._pendingReqs.delete(reqId); fn(data); }
  }

  async function handleGuestRequest(data) {
    // data: {reqId, kind, ...}
    if (data.kind === 'nope-choice') {
      const used = await G.askHumanNope(data.description || 'Pemain memainkan kartu aksi.');
      G.online.sendResponse({ reqId: data.reqId, used });
      return;
    }
    if (data.kind === 'nope-cancel') {
      G.resolveActiveNope(false);
      return;
    }
    if (data.kind === 'favor-give') {
      const hand = Array.isArray(data.hand) ? data.hand : (localPlayer()?.hand || []);
      // build a fake state context for modal by temporarily using local hand
      const uid = await askHumanToGiveFavorCardRemote(data.requesterName || 'Lawan', hand);
      G.online.sendResponse({ reqId: data.reqId, cardUid: uid });
      return;
    }
    if (data.kind === 'combo-pick') {
      const cards = Array.isArray(data.cards)
        ? data.cards.filter((card) => Number.isInteger(card?.uid) && CARD_TYPES[card.type])
        : [];
      if (data.thiefId !== localPlayerId() || cards.length === 0) {
        G.online.sendResponse({ reqId: data.reqId, cardUid: null });
        return;
      }
      const cardUid = await G.showStealPicker({
        thiefId: data.thiefId,
        targetId: data.targetId,
        cards,
        mode: 'pick',
      });
      G.online.sendResponse({ reqId: data.reqId, cardUid });
      return;
    }
    if (data.kind === 'combo-reveal') {
      const cards = Array.isArray(data.cards)
        ? data.cards.filter((card) => Number.isInteger(card?.uid) && CARD_TYPES[card.type])
        : [];
      if (data.targetId !== localPlayerId() || !cards.some((card) => card.uid === data.chosenUid)) {
        G.online.sendResponse({ reqId: data.reqId, ok: false });
        return;
      }
      await G.showStealPicker({
        thiefId: data.thiefId,
        targetId: data.targetId,
        cards,
        mode: 'victim',
        chosenUid: data.chosenUid,
      });
      G.online.sendResponse({ reqId: data.reqId, ok: true });
      return;
    }
    if (data.kind === 'defuse-choice') {
      const used = await G.askHumanDefuse(!!data.hasDefuse);
      let insertIdx = 0;
      if (used) insertIdx = await G.showDefuseModal(data.deckSize || 0);
      G.online.sendResponse({ reqId: data.reqId, used, insertIdx });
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
      if (!peer || !peer.peerId) { resolve({ used: false, insertIdx: 0 }); return; }
      const reqId = `req_${Date.now()}_${Math.random().toString(36).slice(2,8)}`;
      runtime._pendingReqs = runtime._pendingReqs || new Map();
      runtime._pendingReqs.set(reqId, (payload) => resolve({ used: !!payload?.used && hasDefuse, insertIdx: Number(payload?.insertIdx || 0) }));
      G.online.sendRequestToGuest(peer.peerId, { reqId, kind: 'defuse-choice', hasDefuse, deckSize: runtime.state.deck.length });
      setTimeout(() => {
        if (runtime._pendingReqs && runtime._pendingReqs.has(reqId)) { runtime._pendingReqs.delete(reqId); resolve({ used:false, insertIdx:0 }); }
      }, 20000);
    });
  }

  function requestRemotePeek(targetPlayer, topCards) {
    return new Promise((resolve) => {
      const net = G.online?.NET;
      const peer = net?.players?.find(p => p.id === targetPlayer.id);
      if (!peer || !peer.peerId) { resolve(); return; }
      const reqId = `req_${Date.now()}_${Math.random().toString(36).slice(2,8)}`;
      runtime._pendingReqs = runtime._pendingReqs || new Map();
      runtime._pendingReqs.set(reqId, () => resolve());
      G.online.sendRequestToGuest(peer.peerId, { reqId, kind: 'peek', cards: topCards.map(c=>({uid:c.uid,type:c.type})) });
      setTimeout(() => { if (runtime._pendingReqs && runtime._pendingReqs.has(reqId)) { runtime._pendingReqs.delete(reqId); resolve(); } }, 20000);
    });
  }

  // Wire callbacks for online module (merge, don't overwrite online.js API)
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
    const tracks = {
      lobby: new Audio(assetUrl(ASSETS.audio.lobby)),
      game: new Audio(assetUrl(ASSETS.audio.game)),
    };
    Object.values(tracks).forEach((a) => { a.loop = true; a.preload = 'none'; a.volume = 0.35; });
    let enabled = localStorage.getItem('kc_audio_enabled') === '1';
    let current = null;
    let desired = 'lobby';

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
      if (current && current !== next) { current.pause(); current.currentTime = 0; }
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
      if (enabled) await play(desired);
      else { Object.values(tracks).forEach((a) => a.pause()); }
    }

    async function toggle() { await setEnabled(!enabled); }
    async function unlockAndPlay(name) { desired = name; if (enabled) await play(name); syncButtons(); }

    Object.entries(tracks).forEach(([name, a]) => {
      a.addEventListener('error', () => {});
    });

    syncButtons();
    return { play, stop, toggle, setEnabled, unlockAndPlay, syncButtons, get enabled() { return enabled; } };
  })();

  const audioBtn = $('btn-audio-toggle');
  const audioBtnLobby = $('btn-audio-toggle-lobby');
  if (audioBtn) audioBtn.addEventListener('click', () => G.Audio.toggle());
  if (audioBtnLobby) audioBtnLobby.addEventListener('click', () => G.Audio.toggle());
  document.addEventListener('pointerdown', () => {
    if (G.Audio && G.Audio.enabled) {
      G.Audio.unlockAndPlay($('game-screen').classList.contains('hidden') ? 'lobby' : 'game');
    }
  }, { passive: true });

  const spectateExit = $('btn-spectate-exit');
  if (spectateExit) spectateExit.addEventListener('click', () => {
    runtime.gameToken++;
    hideAllModals();
    hideSpectatorBar();
    document.body.classList.remove('in-game');
    $('game-screen').classList.add('hidden');
    $('ai-settings-screen').classList.add('hidden');
    $('lobby-screen').classList.remove('hidden');
    G.Audio && G.Audio.play('lobby');
  });

  const _startNewGame = startNewGame;
  startNewGame = function() {
    hideSpectatorBar();
    _startNewGame();
    G.Audio && G.Audio.play('game');
  };

  const lobbyCardImgs = [...document.querySelectorAll('[data-lobby-random-card]')];
  const lobbyCardTypes = Object.keys(ASSETS.cards).filter((type) => type !== 'KERNEL_PANIC');
  shuffleArray(lobbyCardTypes);
  lobbyCardImgs.forEach((img, index) => { img.src = assetUrl(ASSETS.cards[lobbyCardTypes[index % lobbyCardTypes.length]]); });
  setupDeckArt();
})();