const express = require('express');
const http = require('http');
const cors = require('cors');
const { Server } = require('socket.io');

const PORT = process.env.PORT || 3000;
const ALLOWED_ORIGINS = [
  'http://localhost:3000',
  'http://localhost:5173',
  'http://localhost:5500',
  'http://127.0.0.1:5500',
  'http://127.0.0.1:3000',
  'https://kernelpanic.vercel.app',
];

const app = express();
app.use(cors({ origin: ALLOWED_ORIGINS, methods: ['GET', 'POST'] }));
app.get('/', (_req, res) => {
  res.json({ ok: true, service: 'kernel-chaos-multiplayer', rooms: rooms.size });
});
app.get('/health', (_req, res) => res.status(200).send('ok'));

const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: ALLOWED_ORIGINS, methods: ['GET', 'POST'] },
});

const rooms = new Map(); // code -> room

function makeCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  for (let i = 0; i < 5; i++) out += chars[Math.floor(Math.random() * chars.length)];
  return out;
}
function uniqueCode() {
  let code = makeCode();
  while (rooms.has(code)) code = makeCode();
  return code;
}
function normalizeName(name) {
  return String(name || '').trim().replace(/\s+/g, ' ').slice(0, 18);
}
function isBlockedName(name) {
  const compact = normalizeName(name).toLowerCase().replace(/\s+/g, '');
  return !compact || compact === 'kamu';
}
function publicRoom(room) {
  return {
    code: room.code,
    hostId: room.hostId,
    status: room.status,
    createdAt: room.createdAt,
    players: room.players.map((p) => ({
      id: p.id,
      name: p.name,
      avatar: p.avatar || '',
      isHost: p.id === room.hostId,
      connected: !!p.connected,
    })),
  };
}
function emitRoom(code) {
  const room = rooms.get(code);
  if (!room) return;
  io.to(code).emit('room:update', publicRoom(room));
}
function leaveCurrentRoom(socket) {
  const code = socket.data.roomCode;
  if (!code) return;
  const room = rooms.get(code);
  if (!room) { socket.data.roomCode = null; return; }
  room.players = room.players.filter((p) => p.socketId !== socket.id);
  socket.leave(code);
  socket.data.roomCode = null;
  if (room.players.length === 0) {
    rooms.delete(code);
    return;
  }
  if (room.hostId === socket.data.playerId) {
    room.hostId = room.players[0].id;
  }
  emitRoom(code);
}

io.on('connection', (socket) => {
  socket.data.playerId = socket.handshake.auth?.playerId || ('p_' + Math.random().toString(36).slice(2, 10));

  socket.on('room:create', (payload = {}, cb = () => {}) => {
    try {
      const name = normalizeName(payload.name);
      const avatar = typeof payload.avatar === 'string' ? payload.avatar.slice(0, 300000) : '';
      if (isBlockedName(name)) return cb({ ok: false, error: 'Nama harus diisi dan tidak boleh "Kamu".' });
      leaveCurrentRoom(socket);
      const code = uniqueCode();
      const room = {
        code,
        hostId: socket.data.playerId,
        status: 'lobby',
        createdAt: Date.now(),
        players: [{ id: socket.data.playerId, socketId: socket.id, name, avatar, connected: true }],
      };
      rooms.set(code, room);
      socket.join(code);
      socket.data.roomCode = code;
      cb({ ok: true, room: publicRoom(room), playerId: socket.data.playerId });
      emitRoom(code);
    } catch (_e) {
      cb({ ok: false, error: 'Gagal membuat lobby.' });
    }
  });

  socket.on('room:join', (payload = {}, cb = () => {}) => {
    try {
      const name = normalizeName(payload.name);
      const avatar = typeof payload.avatar === 'string' ? payload.avatar.slice(0, 300000) : '';
      const code = String(payload.code || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
      if (isBlockedName(name)) return cb({ ok: false, error: 'Nama harus diisi dan tidak boleh "Kamu".' });
      if (!code) return cb({ ok: false, error: 'Kode room harus diisi.' });
      const room = rooms.get(code);
      if (!room) return cb({ ok: false, error: 'Room tidak ditemukan.' });
      if (room.status !== 'lobby') return cb({ ok: false, error: 'Game sudah berjalan.' });

      leaveCurrentRoom(socket);
      const existing = room.players.find((p) => p.id === socket.data.playerId);
      if (existing) {
        existing.socketId = socket.id;
        existing.name = name;
        existing.avatar = avatar;
        existing.connected = true;
      } else {
        if (room.players.length >= 4) return cb({ ok: false, error: 'Room penuh (maks 4 pemain).' });
        room.players.push({ id: socket.data.playerId, socketId: socket.id, name, avatar, connected: true });
      }

      socket.join(code);
      socket.data.roomCode = code;
      cb({ ok: true, room: publicRoom(room), playerId: socket.data.playerId });
      emitRoom(code);
    } catch (_e) {
      cb({ ok: false, error: 'Gagal masuk room.' });
    }
  });

  socket.on('room:leave', (_payload = {}, cb = () => {}) => {
    leaveCurrentRoom(socket);
    cb({ ok: true });
  });

  socket.on('disconnect', () => {
    leaveCurrentRoom(socket);
  });
});

server.listen(PORT, () => {
  console.log(`Kernel Chaos server listening on :${PORT}`);
});
