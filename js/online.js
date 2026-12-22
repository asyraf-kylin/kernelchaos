(() => {
  const G = window.Game;
  const { $, runtime } = G;
  const CONNECTION_TIMEOUT_MS = 20000;

  const NET = {
    peer: null,
    conn: null, // guest -> host
    hostConns: new Map(), // host: peerId -> conn
    isHost: false,
    roomCode: '',
    myPeerId: '',
    myPlayerId: null,
    players: [], // {id,name,avatarUrl,peerId,isHost}
    started: false,
    mode: 'local', // local | online
    pending: new Map(), // reqId -> resolve
    reqSeq: 1,
  };

  G.NET = NET;

  function setStatus(msg, isErr) {
    const el = $('online-status');
    if (!el) return;
    el.textContent = msg;
    el.classList.toggle('text-rose-300', !!isErr);
    el.classList.toggle('text-slate-400', !isErr);
  }

  function shortCode() {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let out = '';
    for (let i = 0; i < 6; i++) out += chars[Math.floor(Math.random() * chars.length)];
    return out;
  }

  function roomPeerId(code) { return `kc-v1-${String(code || '').trim().toLowerCase()}`; }
  function displayCode(code) { return String(code || '').trim().toUpperCase(); }
  function myProfile() {
    return {
      name: G.normalizePlayerName(runtime.playerName || $('player-name-input')?.value || '') || 'Player',
      avatarUrl: runtime.playerAvatar || '',
    };
  }

  function escapeHtml(s) {
    return String(s ?? '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;');
  }

  function renderLobby() {
    const empty = $('online-room-empty');
    const panel = $('online-room-panel');
    const list = $('online-player-list');
    const badge = $('online-room-badge');
    const codeEl = $('online-room-code-display');
    const startBtn = $('btn-online-start');
    const note = $('online-room-note');
    const inRoom = !!NET.roomCode;
    if (empty) empty.classList.toggle('hidden', inRoom);
    if (panel) panel.classList.toggle('hidden', !inRoom);
    if (badge) {
      badge.classList.toggle('hidden', !inRoom);
      badge.textContent = NET.isHost ? 'HOST' : 'GUEST';
    }
    if (codeEl) codeEl.textContent = NET.roomCode ? displayCode(NET.roomCode) : '-';
    if (list) {
      list.innerHTML = '';
      NET.players.forEach((p, idx) => {
        const row = document.createElement('div');
        row.className = 'flex items-center gap-2 px-3 py-2 rounded-lg bg-slate-950/50 border border-slate-800';
        const avatar = p.avatarUrl
          ? `<img src="${escapeHtml(p.avatarUrl)}" alt="" class="w-7 h-7 rounded-md object-cover border border-slate-700 bg-slate-800" />`
          : `<div class="w-7 h-7 rounded-md bg-slate-800 border border-slate-700 flex items-center justify-center text-[10px] font-bold text-slate-200">${escapeHtml((p.name||'?').slice(0,2).toUpperCase())}</div>`;
        row.innerHTML = `${avatar}
          <div class="min-w-0 flex-1">
            <div class="text-xs font-semibold text-slate-100 truncate">${escapeHtml(p.name || 'Player')}</div>
            <div class="text-[10px] font-mono text-slate-500">${p.isHost ? 'Host' : 'Player'}${p.peerId === NET.myPeerId ? ' • Kamu' : ''}</div>
          </div>
          <div class="text-[10px] font-mono text-slate-500">#${idx + 1}</div>`;
        list.appendChild(row);
      });
    }
    if (startBtn) {
      const canStart = NET.isHost && NET.players.length >= 2 && NET.players.length <= 4 && !NET.started;
      startBtn.disabled = !canStart;
      startBtn.textContent = NET.started ? 'Sedang jalan...' : 'Mulai Game';
    }
    if (note) {
      if (!NET.isHost) note.textContent = 'Menunggu host memulai game.';
      else note.textContent = NET.players.length < 2 ? 'Butuh minimal 2 pemain untuk mulai.' : 'Siap mulai. Maksimal 4 pemain.';
    }
  }

  function resetRoomState() {
    NET.started = false;
    NET.mode = 'local';
    NET.hostConns.forEach((c) => { try { c.close(); } catch (_) {} });
    NET.hostConns.clear();
    if (NET.conn) { try { NET.conn.close(); } catch (_) {} }
    NET.conn = null;
    if (NET.peer) { try { NET.peer.destroy(); } catch (_) {} }
    NET.peer = null;
    NET.isHost = false;
    NET.roomCode = '';
    NET.myPeerId = '';
    NET.myPlayerId = null;
    NET.players = [];
    NET.pending.forEach((p) => p.reject(new Error('Koneksi room ditutup.')));
    NET.pending.clear();
    renderLobby();
  }

  function ensurePeerJs() {
    if (typeof window.Peer === 'undefined') {
      throw new Error('PeerJS belum termuat. Cek koneksi internet/CDN.');
    }
  }

  function send(conn, msg) {
    if (!conn || !conn.open) return false;
    try {
      conn.send(msg);
      return true;
    } catch (e) {
      console.error('send failed', e);
      return false;
    }
  }
  function sendHost(msg) { return send(NET.conn, msg); }
  function broadcast(msg) { NET.hostConns.forEach((c) => send(c, msg)); }
  function sendToPeer(peerId, msg) {
    const c = NET.hostConns.get(peerId);
    if (c) send(c, msg);
  }

  function normalizeRoomCode(v) {
    return String(v || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12);
  }

  function hostPlayerList() {
    return NET.players.map((p) => ({ id: p.id, name: p.name, avatarUrl: p.avatarUrl, isHost: !!p.isHost }));
  }

  function broadcastLobby() {
    const payload = { type: 'lobby:update', roomCode: NET.roomCode, players: hostPlayerList() };
    broadcast(payload);
    renderLobby();
  }

  function addHostConn(conn) {
    NET.hostConns.set(conn.peer, conn);
    conn.on('data', (data) => handleHostMessage(conn, data));
    conn.on('close', () => {
      NET.hostConns.delete(conn.peer);
      const idx = NET.players.findIndex((p) => p.peerId === conn.peer);
      if (idx !== -1) {
        NET.players.splice(idx, 1);
        // reassign ids to keep compact? no, keep stable but ensure host is 0
        setStatus(`Pemain keluar. (${NET.players.length}/4)`);
        if (NET.started && G.online && G.online.onPlayerLeft) G.online.onPlayerLeft(conn.peer);
        broadcastLobby();
      }
      renderLobby();
    });
    conn.on('error', () => {});
  }

  function nextPlayerId() {
    let max = -1;
    NET.players.forEach(p => { if (typeof p.id === 'number' && p.id > max) max = p.id; });
    return max + 1;
  }

  function handleHostMessage(conn, data) {
    if (!data || typeof data !== 'object') return;
    if (data.type === 'lobby:join') {
      if (NET.started) { send(conn, { type: 'lobby:error', message: 'Game sudah dimulai.' }); try{conn.close();}catch(_){} return; }
      if (NET.players.length >= 4) { send(conn, { type: 'lobby:error', message: 'Room penuh (maks 4 pemain).' }); try{conn.close();}catch(_){} return; }
      const name = G.normalizePlayerName(data.name) || `Player${NET.players.length + 1}`;
      const avatarUrl = typeof data.avatarUrl === 'string' ? data.avatarUrl.slice(0, 300000) : '';
      const existing = NET.players.find((p) => p.peerId === conn.peer);
      if (existing) { existing.name = name; existing.avatarUrl = avatarUrl; }
      else {
        const id = nextPlayerId();
        NET.players.push({ id, peerId: conn.peer, name, avatarUrl, isHost: false });
      }
      const me = NET.players.find(p => p.peerId === conn.peer);
      send(conn, { type: 'lobby:joined', roomCode: NET.roomCode, yourPeerId: conn.peer, yourPlayerId: me ? me.id : null, players: hostPlayerList() });
      setStatus(`Pemain bergabung: ${name} (${NET.players.length}/4)`);
      broadcastLobby();
      return;
    }

    if (data.type === 'game:intent') {
      if (G.online && G.online.onIntent) G.online.onIntent(conn.peer, data.intent || {});
      return;
    }

    if (data.type === 'game:response') {
      if (G.online && G.online.onResponse) G.online.onResponse(conn.peer, data);
      return;
    }
  }

  function handleGuestMessage(data) {
    if (!data || typeof data !== 'object') return;
    if (data.type === 'lobby:error') { setStatus(data.message || 'Gagal join room.', true); return; }
    if (data.type === 'lobby:joined' || data.type === 'lobby:update') {
      NET.roomCode = displayCode(data.roomCode || NET.roomCode);
      const list = Array.isArray(data.players) ? data.players : [];
      NET.players = list.map((p) => ({ ...p, peerId: p.peerId || '' }));
      // my id by name fallback not reliable; host sends joined only to me
      if (data.type === 'lobby:joined') {
        const me = NET.players.find((p) => !p.isHost && p.name === myProfile().name) || NET.players[NET.players.length - 1];
        NET.myPlayerId = me ? me.id : null;
        setStatus(`Berhasil join room ${NET.roomCode}.`);
      } else {
        if (NET.myPlayerId == null) {
          const me = NET.players.find((p) => p.name === myProfile().name && !p.isHost);
          if (me) NET.myPlayerId = me.id;
        }
        setStatus(`Lobby update (${NET.players.length}/4).`);
      }
      renderLobby();
      return;
    }
    if (data.type === 'game:start') {
      NET.started = true;
      NET.mode = 'online';
      NET.myPlayerId = data.yourPlayerId;
      if (G.online && G.online.onStartGuest) G.online.onStartGuest(data);
      renderLobby();
      return;
    }
    if (data.type === 'game:state') {
      if (G.online && G.online.onState) G.online.onState(data.state);
      return;
    }
    if (data.type === 'game:request') {
      if (G.online && G.online.onRequest) G.online.onRequest(data);
      return;
    }
    if (data.type === 'game:event') {
      if (G.online && G.online.onEvent) G.online.onEvent(data.event);
      return;
    }
    if (data.type === 'game:over') {
      if (G.online && G.online.onOver) G.online.onOver(data);
      return;
    }
  }

  async function createRoom() {
    ensurePeerJs();
    resetRoomState();
    const code = shortCode();
    const peerId = roomPeerId(code);
    setStatus('Membuat room...');
    NET.isHost = true;
    NET.roomCode = displayCode(code);
    NET.mode = 'online';

    await new Promise((resolve, reject) => {
      const peer = new window.Peer(peerId, { debug: 0 });
      NET.peer = peer;
      peer.on('open', (id) => {
        NET.myPeerId = id;
        const me = myProfile();
        NET.myPlayerId = 0;
        NET.players = [{ id: 0, peerId: id, name: me.name, avatarUrl: me.avatarUrl, isHost: true }];
        setStatus(`Room dibuat. Kode: ${NET.roomCode}`);
        renderLobby();
        resolve();
      });
      peer.on('connection', addHostConn);
      peer.on('error', (err) => {
        console.error(err);
        const msg = (err && err.type === 'unavailable-id') ? 'Kode bentrok, coba lagi.' : 'Gagal membuat room. Coba lagi.';
        setStatus(msg, true);
        resetRoomState();
        reject(err);
      });
      peer.on('disconnected', () => { try { peer.reconnect(); } catch (_) {} });
    });
  }

  async function joinRoom(rawCode) {
    ensurePeerJs();
    const code = normalizeRoomCode(rawCode);
    if (!code) { setStatus('Kode room tidak valid.', true); return; }
    resetRoomState();
    NET.isHost = false;
    NET.mode = 'online';
    NET.roomCode = displayCode(code);
    setStatus(`Menghubungkan ke room ${NET.roomCode}...`);
    renderLobby();

    await new Promise((resolve, reject) => {
      const peer = new window.Peer(undefined, { debug: 0 });
      NET.peer = peer;
      let opened = false;
      let settled = false;
      let connectionTimeout = null;
      const failJoin = (message) => {
        if (settled) return;
        settled = true;
        if (connectionTimeout) clearTimeout(connectionTimeout);
        resetRoomState();
        setStatus(message, true);
        G.showScreen && G.showScreen('online');
        reject(new Error(message));
      };
      peer.on('open', (id) => {
        NET.myPeerId = id;
        const conn = peer.connect(roomPeerId(code), { reliable: true });
        NET.conn = conn;
        conn.on('open', () => {
          if (connectionTimeout) clearTimeout(connectionTimeout);
          opened = true;
          const me = myProfile();
          send(conn, { type: 'lobby:join', name: me.name, avatarUrl: me.avatarUrl });
          setStatus('Terhubung. Mengirim data pemain...');
          settled = true;
          resolve();
        });
        conn.on('data', handleGuestMessage);
        conn.on('close', () => {
          if (connectionTimeout) clearTimeout(connectionTimeout);
          if (NET.mode !== 'online') return;
          if (!opened) {
            failJoin('Koneksi ke host tidak terbentuk. Jaringan mungkin memblokir WebRTC; coba jaringan lain atau koneksi TURN.');
            return;
          }
          NET.mode = 'local';
          setStatus('Koneksi ke host terputus. Kamu dikembalikan ke lobby.', true);
          if (G.runtime) {
            G.runtime.gameToken++;
            G.runtime.mode = 'local';
            G.runtime.myPlayerId = 0;
            G.runtime.state = null;
          }
          G.hideAllModals && G.hideAllModals();
          resetRoomState();
          G.showScreen && G.showScreen('online');
        });
        conn.on('error', (err) => {
          console.error(err);
          if (!opened) failJoin(err?.type === 'peer-unavailable'
            ? 'Room tidak ditemukan atau host sedang offline.'
            : 'Koneksi WebRTC ke host gagal. Coba jaringan lain atau koneksi TURN.');
        });
        connectionTimeout = setTimeout(() => {
          if (!opened) {
            failJoin('Koneksi ke host timeout. Jaringan mungkin memblokir WebRTC; coba jaringan lain atau koneksi TURN.');
          }
        }, CONNECTION_TIMEOUT_MS);
      });
      peer.on('error', (err) => {
        console.error(err);
        if (!opened) {
          failJoin(err?.type === 'peer-unavailable'
            ? 'Room tidak ditemukan atau host sedang offline.'
            : 'Koneksi signaling gagal. Periksa jaringan dan coba lagi.');
        }
      });
      peer.on('disconnected', () => { try { peer.reconnect(); } catch (_) {} });
    });
  }

  function leaveRoom() {
    const wasOnline = NET.mode === 'online' || NET.roomCode;
    resetRoomState();
    if (G.runtime) { G.runtime.mode = 'local'; G.runtime.myPlayerId = 0; }
    if (wasOnline) setStatus('Keluar dari room.');
    G.showScreen && G.showScreen('menu');
  }

  function copyCode() {
    if (!NET.roomCode) return;
    navigator.clipboard?.writeText(displayCode(NET.roomCode)).then(() => setStatus(`Kode ${displayCode(NET.roomCode)} disalin.`)).catch(() => {
      setStatus(`Kode room: ${displayCode(NET.roomCode)}`);
    });
  }

  function canStart() { return NET.isHost && NET.players.length >= 2 && NET.players.length <= 4; }

  function startGameHost() {
    if (!NET.isHost) return;
    if (!(NET.players.length >= 2 && NET.players.length <= 4)) { setStatus('Butuh 2-4 pemain untuk mulai.', true); return; }
    NET.started = true;
    NET.mode = 'online';
    renderLobby();
    const payloadPlayers = hostPlayerList();
    NET.players.filter(p => !p.isHost).forEach((p) => {
      sendToPeer(p.peerId, { type: 'game:start', roomCode: NET.roomCode, yourPlayerId: p.id, players: payloadPlayers });
    });
    if (G.online && G.online.onStartHost) G.online.onStartHost();
  }

  // host -> guest state
  function sendStateToGuest(peerId, state) { sendToPeer(peerId, { type: 'game:state', state }); }
  function sendRequestToGuest(peerId, req) { sendToPeer(peerId, { type: 'game:request', ...req }); }
  function sendEventToGuest(peerId, event) { sendToPeer(peerId, { type: 'game:event', event }); }
  function sendOverToGuest(peerId, payload) { sendToPeer(peerId, { type: 'game:over', ...payload }); }

  function sendIntent(intent) { return sendHost({ type: 'game:intent', intent }); }
  function sendResponse(payload) { sendHost({ type: 'game:response', ...payload }); }

  // UI wiring
  function bindUI() {
    const createBtn = $('btn-online-create');
    const joinBtn = $('btn-online-join');
    const backBtn = $('btn-online-back');
    const copyBtn = $('btn-online-copy-code');
    const leaveBtn = $('btn-online-leave');
    const startBtn = $('btn-online-start');
    const codeInput = $('online-room-code-input');

    if (createBtn) createBtn.addEventListener('click', () => {
      if (!G.requirePlayerName || !G.requirePlayerName()) return;
      G.saveProfileFromInputs && G.saveProfileFromInputs();
      createRoom().catch(() => {});
    });
    if (joinBtn) joinBtn.addEventListener('click', () => {
      if (!G.requirePlayerName || !G.requirePlayerName()) return;
      G.saveProfileFromInputs && G.saveProfileFromInputs();
      joinRoom(codeInput ? codeInput.value : '').catch(() => {});
    });
    if (codeInput) codeInput.addEventListener('input', () => { codeInput.value = normalizeRoomCode(codeInput.value); });
    if (backBtn) backBtn.addEventListener('click', () => { leaveRoom(); });
    if (leaveBtn) leaveBtn.addEventListener('click', () => { leaveRoom(); });
    if (copyBtn) copyBtn.addEventListener('click', copyCode);
    if (startBtn) startBtn.addEventListener('click', startGameHost);
  }

  G.online = {
    NET,
    bindUI,
    createRoom,
    joinRoom,
    leaveRoom,
    startGameHost,
    sendStateToGuest,
    sendRequestToGuest,
    sendEventToGuest,
    sendOverToGuest,
    sendIntent,
    sendResponse,
    broadcast,
    hostPlayerList,
    renderLobby,
    setStatus,
    _reset: resetRoomState,
  };

  // bind after DOM ready
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bindUI);
  else bindUI();
})();
