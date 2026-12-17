# KCode IPTV Admin Panel

A lightweight static HTML/CSS/Vanilla JavaScript playlist manager designed to complement the KCode Android IPTV player.

## Features
- Add, edit, hide/show and delete channels
- Search and filter by category / visibility
- Import M3U, M3U8, TXT (M3U content) and JSON playlists
- Export visible channels as M3U
- Export the complete library as JSON
- Dashboard statistics and category overview
- Responsive layout for mobile and desktop
- Browser localStorage persistence; no server or build step required

## Run
Open `index.html` in a modern browser, or deploy this folder to GitHub Pages / any static host.

## Important integration note
This panel is standalone. The current KCode Android app stores playlist/channel data in its on-device Room database and does not expose a remote admin API. Changes made here are saved in this browser only. Export an M3U/JSON playlist and import it into the Android app. Direct remote synchronization requires adding an authenticated backend/API and corresponding sync support to the Android app; this package does not pretend to provide that integration.

## Data and privacy
Playlist data is stored in the browser's localStorage. Do not use a shared/public device for private playlist credentials. Imported Xtream URLs may contain credentials; treat exported files as sensitive.

## Accounts view (Firebase)
The **Accounts** tab manages Kafi IPTV user accounts against Firebase:
sign in with an allow-listed admin email, then list every `accounts/{uid}` doc,
change a user's **tier** (`GUEST` / `PENDING` / `APPROVED` / `SUSPENDED`) to
approve or suspend them, and open a per-user drawer to inspect
`users/{uid}/playlists` and `users/{uid}/tests`.

Setup:
1. `firebase-config.js` holds the Web `firebaseConfig` and the `ADMIN_EMAILS`
   allowlist. The config is already filled in (project `k-code-a715f`).
2. Add your admin email to `ADMIN_EMAILS`, and to the `isAdminEmail()` allowlist
   in `firebase/firestore.rules` in the app repo. The JS list only hides the UI;
   **Firestore Security Rules are the real gate**.
3. Firebase Console → **Authentication** → enable **Email/Password** and create
   the admin user.
4. Deploy the Firestore rules from the app repo (`firebase deploy --only
   firestore:rules`, or paste into Console → Firestore → Rules).
5. Add the host domain (e.g. `kafi-1.github.io` and `localhost`) to
   Authentication → Settings → **Authorized domains**.
6. If **App Check** enforcement is on, either register this Web app
   (reCAPTCHA) or keep enforcement off — the panel sends no App Check token.

> Note: the playlist library (channels/categories) is still local-only. The
> Accounts view is the part that talks to the Firebase backend.
