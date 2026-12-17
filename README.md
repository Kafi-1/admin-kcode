# KCode IPTV Admin Panel

A static HTML/CSS/ES-module admin panel for the KCode Android IPTV player. It is
**locked behind an admin sign-in** (Firebase Auth) and reads users' data from
**Firebase Firestore**.

## Model
Users add and manage channels **in the KCode app**. The app syncs them to
Firestore (`users/{uid}/playlists/{id}/channels`). This panel is the **read-only
admin side**: it lists accounts, shows the synced channels, and lets an admin
**approve / suspend** users. Once approved, the user can back up and restore
their data in the app.

## Features
- **Admin sign-in gate** — nothing is visible until an allow-listed admin signs in
- **Dashboard** — users, approved, pending and total cloud channels
- **Users** — list accounts, change tier (approve/suspend), inspect a user's
  playlists & tests
- **Cloud library** — read-only, searchable list of every channel users synced

## Run / host
Serve over HTTP(S) (ES modules don't run from `file://`). Hosted on GitHub Pages
(see below). URL: `https://ad.kafi-tv.xyz.ci/` (also `kafi-1.github.io/admin-kcode/`).

## Data model (Firestore)
| Path | Holds | Write |
|------|-------|-------|
| `accounts/{uid}` | user tier + metadata | admin (tier) / owner (create low tier) |
| `users/{uid}/playlists/{id}` | playlist header synced from the app | owner |
| `users/{uid}/playlists/{id}/channels/{n}` | synced channel (no secrets) | owner |
| `users/{uid}/tests/{id}` | test history | owner |

## Setup
1. `firebase-config.js` — Web `firebaseConfig` (project `k-code-a715f`) + `ADMIN_EMAILS`.
2. Add your admin email to `ADMIN_EMAILS` **and** to `isAdminEmail()` in
   `firestore.rules`. The JS list only hides the UI; **rules are the real gate**.
3. Firebase Console → **Authentication** → enable **Email/Password**, create the admin user.
4. **Firestore → Rules** → paste `firestore.rules` → Publish.
5. Authentication → Settings → **Authorized domains** → add `ad.kafi-tv.xyz.ci`.
6. App Check enforcement off, or register this Web app (reCAPTCHA).

## Hosting (GitHub Pages)
Repo → **Settings → Pages → Source: Deploy from a branch → `main` / `/` (root)**.
