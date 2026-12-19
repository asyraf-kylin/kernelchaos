# Firebase Realtime Database setup

Multiplayer lobby uses Firebase Authentication (anonymous sign-in) and Realtime Database. It does not use Cloud Functions, a Node server, or a billing account. Keep the project on the **Spark** plan.

## Create the Firebase project

1. Open [Firebase Console](https://console.firebase.google.com/) and create a project.
2. In **Project settings → General → Your apps**, add a Web app and copy its Firebase config.
3. Open **Authentication → Sign-in method** and enable **Anonymous**. In **Settings → Authorized domains**, add `kernelchaos.vercel.app` (and any preview domain you plan to use).
4. Open **Build → Realtime Database**, create a database, and choose a location. Do not enable billing/Blaze.
5. In the Realtime Database **Rules** tab, replace the rules with the contents of [`firebase-database.rules.json`](firebase-database.rules.json), then click **Publish**.
6. Copy the web app config values into [`js/firebase-config.js`](js/firebase-config.js): `apiKey`, `authDomain`, `databaseURL`, `projectId`, and `appId`.
7. Commit and push the changes. Vercel will redeploy the frontend automatically.

The Firebase web config is public by design. The database rules and anonymous sign-in protect access; do not change the rules to unrestricted public read/write.

## Limits and scope

The Spark Realtime Database allowance includes up to 100 simultaneous connections, 1 GB stored, and 10 GB/month downloaded. If a Spark quota is exceeded, Firebase turns off that product until the next billing cycle instead of charging the project. Multiplayer currently covers lobby creation, joining, player list, and leaving. Card gameplay is not synchronized yet.

The legacy `server/` directory is not used by the Firebase lobby.
