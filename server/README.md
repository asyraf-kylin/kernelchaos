# Kernel Chaos Multiplayer Server

Server lobby multiplayer (buat/join room) dengan Socket.IO.

## Lokal
```bash
cd server
npm install
npm start
```
Server: `http://localhost:3000`

## Deploy gratis ke Render
1. Push project ini ke GitHub.
2. Buka https://render.com -> New + -> Web Service.
3. Pilih repo GitHub ini.
4. Isi:
   - **Name**: kernel-chaos-server (bebas)
   - **Root Directory**: `server`
   - **Runtime**: Node
   - **Build Command**: `npm install`
   - **Start Command**: `npm start`
   - **Instance Type**: Free
5. Deploy. Setelah live, copy URL mis. `https://kernel-chaos-server.onrender.com`.
6. Buka `js/constants.js` di frontend dan isi:
   ```js
   G.MULTIPLAYER_SERVER = 'https://kernel-chaos-server.onrender.com';
   ```
7. Push lagi frontend (Vercel akan auto deploy kalau sudah connect repo).

## Catatan
- Render free bisa sleep saat idle (30-60 detik cold start).
- Server ini untuk lobby room (buat kode/join kode). Gameplay online sinkron bisa tahap berikutnya.
