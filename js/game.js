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

  function startNewGame() {
    runtime.gameToken++;
    hideAllModals();
    runtime.uidCounter = 1;
    runtime.playerFx = {};
    runtime.knownHandUids = new Set();
    runtime.lastTurnPlayerId = null;
    runtime.dragCardUid = null;

    // ambil profil pemain dari lobby
    const nameInput = $('player-name-input');
    const pickedName = (nameInput ? nameInput.value : runtime.playerName || '').trim();
    runtime.playerName = pickedName || 'Kamu';
    localStorage.setItem('ie_player_name', runtime.playerName);

    document.body.classList.add('in-game');
    $('main-header').classList.add('hidden');
    $('lobby-screen').classList.add('hidden');
    $('ai-settings-screen').classList.add('hidden');
    $('game-screen').classList.remove('hidden');

    const players = [{ id: 0, name: runtime.playerName, avatarUrl: runtime.playerAvatar || '', isBot: false, alive: true, hand: [], knownTop: null, knownTop3: null }];
    for (let i = 0; i < runtime.selectedBotCount; i++) {
      const profile = (window.Game.BOT_PROFILES && window.Game.BOT_PROFILES[i]) || { name: `Bot-${i+1}`, avatar: '' };
      const avatarUrl = profile.avatar ? (profile.avatar.startsWith('data:') || profile.avatar.startsWith('http') ? profile.avatar : (window.Game.ASSET_BASE + profile.avatar)) : '';
      players.push({ id: i + 1, name: profile.name || `Bot-${i+1}`, avatarUrl, isBot: true, alive: true, hand: [], knownTop: null, knownTop3: null });
    }

    const deck = buildActionDeck();
    for (const p of players) {
      p.hand.push(makeCard('DEFUSE'));
      for (let i = 0; i < 7; i++) p.hand.push(deck.shift());
    }

    // Rulebook: deal one Defuse to each player, then shuffle up to two extras back in.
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

  function removeCardFromHand(playerIdx, uid) {
    const p = runtime.state.players[playerIdx];
    const idx = p.hand.findIndex((c) => c.uid === uid);
    if (idx === -1) return null;
    return p.hand.splice(idx, 1)[0];
  }

  async function stealRandomCard(actorId, targetId) {
    const target = getPlayerById(targetId);
    const actor = getPlayerById(actorId);
    if (!target || !target.alive || target.hand.length === 0) return;

    const [stolen] = target.hand.splice(Math.floor(Math.random() * target.hand.length), 1);
    if (G.animateCardTransfer) await G.animateCardTransfer(stolen.type, targetId, actorId);
    actor.hand.push(stolen);
    triggerPlayerFx(actorId, 'favor', 1400);
    triggerPlayerFx(targetId, 'favor', 1400);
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
      DEFUSE: 100,
      NOPE: 80,
      ATTACK: 70,
      SKIP: 60,
      SHUFFLE: 50,
      PEEK: 40,
      FAVOR: 35,
      BUG: 10,
      COOKIE: 10,
      PHISHING: 10,
      SPAM: 10,
      KERNEL_PANIC: 0,
    };
    let best = bot.hand[0];
    for (const c of bot.hand) {
      if ((priority[c.type] ?? 20) < (priority[best.type] ?? 20)) best = c;
    }
    const low = bot.hand.filter((c) => (priority[c.type] ?? 20) <= (priority[best.type] ?? 20) + 10);
    return low[Math.floor(Math.random() * low.length)] || best;
  }

  async function playActionCard(playerIdx, card) {
    const state = runtime.state;
    const player = state.players[playerIdx];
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
      if (!player.isBot) {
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

    removeCardFromHand(playerIdx, card.uid);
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

    if (card.type === 'SKIP') {
      await endSingleTurn();
      return;
    }

    if (card.type === 'ATTACK') {
      state.turnsRemaining = state.turnsRemaining > 1 ? state.turnsRemaining + 2 : 2;
      advanceToNextAlivePlayer();
      const victim = state.players[state.currentPlayerIdx];
      triggerPlayerFx(victim.id, 'attack', 1500);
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
        await showPeekModal(top3);
      } else {
        player.knownTop = top3.length > 0 ? top3[0].type : null;
      }
    }

    if (card.type === 'FAVOR') {
      const target = getPlayerById(targetId);
      if (target && target.alive && target.hand.length > 0) {
        triggerPlayerFx(player.id, 'favor', 1400);
        triggerPlayerFx(target.id, 'favor', 1400);
        if (target.isBot) {
          const chosen = chooseBotFavorCardToGive(target);
          if (G.animateCardTransfer) await G.animateCardTransfer(chosen.type, target.id, player.id);
          giveCardTo(target.id, player.id, chosen.uid);
        } else {
          const chosenUid = await askHumanToGiveFavorCard(player.name);
          const chosen = target.hand.find((c) => c.uid === chosenUid);
          if (chosen && G.animateCardTransfer) await G.animateCardTransfer(chosen.type, target.id, player.id);
          giveCardTo(target.id, player.id, chosenUid);
        }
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

      const human = state.players[0];
      const humanNope = human.hand.find((c) => c.type === 'NOPE');
      if (human.alive && lastActorId !== human.id && humanNope) {
        const useIt = await askHumanNope(`${getPlayerById(lastActorId).name} memainkan ${actionLabel}.`);
        if (useIt) {
          removeCardFromHand(0, humanNope.uid);
          state.discard.push(humanNope);
          isCancelled = !isCancelled;
          lastActorId = 0;
          someoneNoped = true;
          triggerPlayerFx(0, 'nope', 1200);
          renderAll();
          await delay(500);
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
          state.discard.push(nopeCard);
          isCancelled = !isCancelled;
          lastActorId = bot.id;
          someoneNoped = true;
          triggerPlayerFx(bot.id, 'nope', 1200);
          renderAll();
          await delay(600);
          break;
        }
      }

      if (!someoneNoped) break;
    }

    return isCancelled;
  }

  async function drawCardForPlayer(playerIdx) {
    const state = runtime.state;
    const player = state.players[playerIdx];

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

    // Kena KERNEL PANIC -> animasi merah pada ikon pemain
    triggerPlayerFx(player.id, 'panic', 1900);
    await delay(450);

    const defuseCard = player.hand.find((c) => c.type === 'DEFUSE');
    let shouldDefuse = Boolean(defuseCard);

    if (!player.isBot) {
      shouldDefuse = await G.askHumanDefuse(Boolean(defuseCard));
    }

    if (!shouldDefuse || !defuseCard) {
      player.alive = false;
      state.discard.push(drawn);
      renderAll();

      if (checkGameOver()) return;

      state.turnsRemaining = 1;
      advanceToNextAlivePlayer();
      state.busy = false;
      renderAll();
      if (state.players[state.currentPlayerIdx].isBot) {
        await delay(1000);
        await runBotTurnStep();
      }
      return;
    }

    removeCardFromHand(playerIdx, defuseCard.uid);
    state.discard.push(defuseCard);
    triggerPlayerFx(player.id, 'defuse', 1500);
    renderAll();

    let insertIdx;
    if (!player.isBot) {
      insertIdx = await showDefuseModal(state.deck.length);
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

    if (!state.gameOver && state.players[state.currentPlayerIdx].isBot) {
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

  function checkGameOver() {
    const state = runtime.state;
    const human = state.players[0];
    const alive = state.players.filter((p) => p.alive);
    if (human.alive && alive.length > 1) return false;

    state.gameOver = true;
    state.busy = false;
    renderAll();

    const win = human.alive;
    $('gameover-title').textContent = win ? 'Kamu Menang!' : 'Kamu Kalah!';
    $('gameover-desc').textContent = win
      ? 'Semua AI terkena Kernel Panic. Sistem berhasil diamankan.'
      : 'Kamu terkena Kernel Panic tanpa PATCH.';

    const img = $('gameover-img');
    img.classList.add('hidden');
    img.onload = () => img.classList.remove('hidden');
    img.onerror = () => img.classList.add('hidden');
    img.src = assetUrl(win ? ASSETS.ui.win : ASSETS.ui.lose);

    $('modal-gameover').classList.remove('hidden');
    return true;
  }

  function findComboPair(hand) {
    const map = {};
    for (const c of hand) {
      if (c.type === 'KERNEL_PANIC') continue;
      (map[c.type] = map[c.type] || []).push(c);
      if (map[c.type].length === 2) return map[c.type];
    }
    return null;
  }

  async function runBotTurnStep() {
    const state = runtime.state;
    if (state.gameOver) return;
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
        await playActionCard(state.currentPlayerIdx, escapeCard);
        return;
      }
    }

    const peekCard = bot.hand.find((c) => c.type === 'PEEK');
    if (peekCard && !bot.knownTop && Math.random() < 0.4) {
      await playActionCard(state.currentPlayerIdx, peekCard);
      return;
    }

    const targets = state.players.filter((p) => p.alive && p.id !== bot.id && p.hand.length > 0);

    const pair = findComboPair(bot.hand);
    if (pair && targets.length > 0 && Math.random() < 0.45) {
      const target = targets[Math.floor(Math.random() * targets.length)];
      bot.hand = bot.hand.filter((c) => c.uid !== pair[0].uid && c.uid !== pair[1].uid);
      state.discard.push(pair[0], pair[1]);
      triggerPlayerFx(bot.id, 'favor', 1500);
      triggerPlayerFx(target.id, 'favor', 1500);
      renderAll();
      const cancelled = await resolveNopeChain(bot.id, `pasangan ${CARD_TYPES[pair[0].type].name}`, 'COMBO');
      if (!cancelled) await stealRandomCard(bot.id, target.id);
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
        await playActionCard(state.currentPlayerIdx, tactical);
        return;
      }
    }

    const favor = bot.hand.find((c) => c.type === 'FAVOR');
    if (favor && targets.length > 0 && Math.random() < 0.35) {
      await playActionCard(state.currentPlayerIdx, favor);
      return;
    }

    await drawCardForPlayer(state.currentPlayerIdx);
  }

  function handlePlayerCardClick(card) {
    const state = runtime.state;
    if (state.gameOver || state.busy || state.currentPlayerIdx !== 0 || !state.players[0].alive) return;
    const meta = CARD_TYPES[card.type];

    if (meta.category === 'defuse' || meta.category === 'nope') {
      // info hanya via help; jangan spam teks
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
      const first = state.players[0].hand.find((c) => c.uid === sel[0]);
      if (first && first.type === card.type && sel.length < 2) {
        state.selectedCardUids = [...sel, card.uid];
        renderAll();
        // Pair lengkap: langsung minta target (tanpa tombol)
        run(async () => {
          if (state.busy || state.gameOver || state.currentPlayerIdx !== 0) return;
          const player = state.players[0];
          const c1 = player.hand.find((c) => c.uid === state.selectedCardUids[0]);
          const c2 = player.hand.find((c) => c.uid === state.selectedCardUids[1]);
          if (!c1 || !c2 || c1.type !== c2.type) return;
          state.busy = true;
          renderAll();
          const targetId = await chooseTargetModal(
            'Kombo 2 Kartu (Curi Buta)',
            `Pilih target. Kamu akan mencuri 1 kartu secara acak dari tangan target (tanpa melihat kartunya). Pasangan: ${CARD_TYPES[c1.type].name}.`
          );
          if (targetId === null) {
            state.busy = false;
            state.selectedCardUids = [];
            renderAll();
            return;
          }
          state.selectedCardUids = [];
          player.hand = player.hand.filter((c) => c.uid !== c1.uid && c.uid !== c2.uid);
          state.discard.push(c1, c2);
          triggerPlayerFx(player.id, 'favor', 1500);
          triggerPlayerFx(targetId, 'favor', 1500);
          renderAll();
          const cancelled = await resolveNopeChain(0, `pasangan ${CARD_TYPES[c1.type].name}`, 'COMBO');
          if (!cancelled) await stealRandomCard(0, targetId);
          state.busy = false;
          renderAll();
        });
        return;
      }
      // beda jenis -> ganti seleksi
      state.selectedCardUids = [card.uid];
      renderAll();
      return;
    }

    state.selectedCardUids = [];
    run(() => playActionCard(0, card));
  }

  async function handlePlayerDraw() {
    const state = runtime.state;
    if (state.gameOver || state.busy || state.currentPlayerIdx !== 0 || !state.players[0].alive) return;
    state.busy = true;
    state.selectedCardUids = [];
    renderAll();
    await drawCardForPlayer(0);
  }

  // ---------- DRAG & DROP ----------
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
    return state.players[0].hand.find((c) => c.uid === runtime.dragCardUid) || null;
  }

  async function playPairOnTarget(targetId, cardType) {
    const state = runtime.state;
    const player = state.players[0];
    const pair = player.hand.filter((c) => c.type === cardType).slice(0, 2);
    if (pair.length !== 2) return;
    state.busy = true;
    state.selectedCardUids = [];
    player.hand = player.hand.filter((c) => c.uid !== pair[0].uid && c.uid !== pair[1].uid);
    state.discard.push(pair[0], pair[1]);
    triggerPlayerFx(player.id, 'favor', 1500);
    triggerPlayerFx(targetId, 'favor', 1500);
    renderAll();

    const cancelled = await resolveNopeChain(0, `pasangan ${CARD_TYPES[pair[0].type].name}`, 'COMBO');
    if (!cancelled) await stealRandomCard(0, targetId);

    state.busy = false;
    renderAll();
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
      // allow click on discard/play area to deselect (no button needed)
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
    if (!state || state.gameOver || state.busy || state.currentPlayerIdx !== 0 || !state.players[0].alive) return;
    const card = state.players[0].hand.find((c) => c.uid === cardUid);
    if (!card) return;
    const meta = CARD_TYPES[card.type];

    if (meta.category === 'defuse' || meta.category === 'nope') return;

    if (meta.category === 'combo') {
      // toggle selection
      const sel = state.selectedCardUids;
      if (sel.includes(card.uid)) state.selectedCardUids = sel.filter((id) => id !== card.uid);
      else {
        const first = state.players[0].hand.find((c) => c.uid === sel[0]);
        state.selectedCardUids = (first && first.type === card.type && sel.length < 2) ? [...sel, card.uid] : [card.uid];
      }
      renderAll();
      return;
    }

    state.selectedCardUids = [];
    run(() => playActionCard(0, card));
  }

  function handleCardDropOnBot(cardUid, botId) {
    const state = runtime.state;
    if (!state || state.gameOver || state.busy || state.currentPlayerIdx !== 0 || !state.players[0].alive) return;
    const card = state.players[0].hand.find((c) => c.uid === cardUid);
    if (!card) return;
    const target = getPlayerById(botId);
    if (!target || !target.alive) return;
    const meta = CARD_TYPES[card.type];

    if (card.type === 'FAVOR') {
      state.selectedCardUids = [];
      run(() => playActionCardWithTarget(0, card, botId));
      return;
    }

    // The current rulebook lets any two cards with the same title form a combo.
    // Dragging a matching card onto a bot chooses the combo; clicking it still plays its normal action.
    if (card.type !== 'KERNEL_PANIC') {
      const pair = state.players[0].hand.filter((c) => c.type === card.type);
      if (pair.length >= 2) {
        state.selectedCardUids = [];
        run(() => playPairOnTarget(botId, card.type));
        return;
      }
    }
    if (meta.category === 'combo') {
      handleCardDropOnZone(cardUid);
      return;
    }

    handleCardDropOnZone(cardUid);
  }

  async function playActionCardWithTarget(playerIdx, card, forcedTargetId) {
    const state = runtime.state;
    const player = state.players[playerIdx];
    const meta = CARD_TYPES[card.type];
    let targetId = forcedTargetId;
    state.busy = true;

    if (card.type === 'FAVOR') {
      const target = getPlayerById(targetId);
      if (!target || !target.alive || target.hand.length === 0) {
        state.busy = false; renderAll(); return;
      }
      triggerPlayerFx(player.id, 'favor', 1600);
      triggerPlayerFx(targetId, 'favor', 1600);
    }

    removeCardFromHand(playerIdx, card.uid);
    state.discard.push(card);
    renderAll();

    const cancelled = await resolveNopeChain(player.id, meta.name, card.type);
    if (cancelled) { state.busy = false; renderAll(); return; }

    if (card.type === 'FAVOR') {
      const target = getPlayerById(targetId);
      if (target && target.alive && target.hand.length > 0) {
        triggerPlayerFx(player.id, 'favor', 1400);
        triggerPlayerFx(target.id, 'favor', 1400);
        if (target.isBot) {
          const chosen = chooseBotFavorCardToGive(target);
          if (G.animateCardTransfer) await G.animateCardTransfer(chosen.type, target.id, player.id);
          giveCardTo(target.id, player.id, chosen.uid);
        } else {
          const chosenUid = await askHumanToGiveFavorCard(player.name);
          const chosen = target.hand.find((c) => c.uid === chosenUid);
          if (chosen && G.animateCardTransfer) await G.animateCardTransfer(chosen.type, target.id, player.id);
          giveCardTo(target.id, player.id, chosenUid);
        }
      }
    }

    state.busy = false;
    renderAll();
  }

  // Expose for UI
  G.clearDropHighlights = clearDropHighlights;
  G.handleCardDropOnBot = handleCardDropOnBot;
  G.handleCardDropOnZone = handleCardDropOnZone;

  // ---------- EVENT LISTENERS ----------
  document.querySelectorAll('.bot-opt').forEach((btn) => {
    btn.addEventListener('click', () => {
      runtime.selectedBotCount = parseInt(btn.dataset.bots, 10);
      document.querySelectorAll('.bot-opt').forEach((b) => {
        const active = b === btn;
        b.className = active
          ? 'bot-opt py-3 px-4 rounded-xl border-2 border-cyan-400 bg-cyan-500/10 text-center transition shadow-sm'
          : 'bot-opt py-3 px-4 rounded-xl border border-slate-700 bg-slate-800/70 hover:border-cyan-400/60 text-center transition';
        b.children[0].className = active ? 'text-xl font-bold text-cyan-300' : 'text-xl font-bold text-white';
        b.children[1].className = active ? 'text-[11px] text-cyan-200/70 font-mono' : 'text-[11px] text-slate-400 font-mono';
      });
    });
  });

  $('btn-menu-vs-ai').addEventListener('click', () => {
    $('lobby-screen').classList.add('hidden');
    $('ai-settings-screen').classList.remove('hidden');
  });
  $('btn-ai-settings-back').addEventListener('click', () => {
    $('ai-settings-screen').classList.add('hidden');
    $('lobby-screen').classList.remove('hidden');
  });
  $('btn-help-lobby').addEventListener('click', () => $('modal-rules').classList.remove('hidden'));

  $('btn-start-game').addEventListener('click', startNewGame);
  $('btn-play-again').addEventListener('click', startNewGame);
  $('btn-back-setup').addEventListener('click', () => {
    runtime.gameToken++;
    hideAllModals();
    document.body.classList.remove('in-game');
    $('main-header').classList.remove('hidden');
    $('game-screen').classList.add('hidden');
    $('ai-settings-screen').classList.add('hidden');
    $('lobby-screen').classList.remove('hidden');
  });

  $('btn-rules-game').addEventListener('click', () => $('modal-rules').classList.remove('hidden'));
  $('btn-close-rules').addEventListener('click', () => $('modal-rules').classList.add('hidden'));
  $('btn-close-rules-2').addEventListener('click', () => $('modal-rules').classList.add('hidden'));
  const restartBtn = $('btn-restart-game');
  if (restartBtn) restartBtn.addEventListener('click', () => { $('modal-rules').classList.add('hidden'); startNewGame(); });

  // Online mode (coming soon)
  const onlineBtn = $('btn-mode-online');
  const comingSoon = $('modal-coming-soon');
  const closeComingSoon = $('btn-close-coming-soon');
  if (onlineBtn && comingSoon) {
    onlineBtn.addEventListener('click', () => comingSoon.classList.remove('hidden'));
  }
  if (closeComingSoon && comingSoon) {
    closeComingSoon.addEventListener('click', () => comingSoon.classList.add('hidden'));
    comingSoon.addEventListener('click', (e) => { if (e.target === comingSoon) comingSoon.classList.add('hidden'); });
  }

  // Lobby profile: nama + foto dari penyimpanan device
  const nameInput = $('player-name-input');
  const avatarBtn = $('btn-pick-avatar');
  const avatarInput = $('player-avatar-input');
  const avatarPreview = $('player-avatar-preview');
  const avatarFilename = $('player-avatar-filename');
  function refreshLobbyProfile() {
    if (nameInput && !nameInput.value) nameInput.value = runtime.playerName || '';
    if (avatarPreview) {
      const nm = (nameInput && nameInput.value.trim()) || runtime.playerName || 'Kamu';
      const initials = nm.replace(/[^A-Za-z0-9]/g,'').slice(0,2).toUpperCase() || 'KM';
      avatarPreview.innerHTML = '';
      if (runtime.playerAvatar) {
        const img = document.createElement('img');
        img.src = runtime.playerAvatar;
        img.alt = nm;
        img.className = 'w-full h-full object-cover block';
        img.onerror = () => { avatarPreview.textContent = initials; };
        avatarPreview.appendChild(img);
        if (avatarFilename) avatarFilename.textContent = 'Gambar profil tersimpan.';
      } else {
        avatarPreview.textContent = initials;
        if (avatarFilename) avatarFilename.textContent = 'Belum ada gambar dipilih.';
      }
    }
  }
  if (nameInput) {
    nameInput.value = runtime.playerName || '';
    nameInput.addEventListener('input', () => {
      runtime.playerName = nameInput.value.trim().slice(0,18) || 'Kamu';
      localStorage.setItem('ie_player_name', runtime.playerName);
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
        try { localStorage.setItem('ie_player_avatar', runtime.playerAvatar); } catch (e) { /* storage penuh, tetap pakai untuk sesi ini */ }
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

  // ---------- INIT ----------
  const lobbyCardImgs = [...document.querySelectorAll('[data-lobby-random-card]')];
  const lobbyCardTypes = Object.keys(ASSETS.cards).filter((type) => type !== 'KERNEL_PANIC');
  shuffleArray(lobbyCardTypes);
  lobbyCardImgs.forEach((img, index) => { img.src = assetUrl(ASSETS.cards[lobbyCardTypes[index % lobbyCardTypes.length]]); });
  setupDeckArt();
})();
