# KCode IPTV Admin Panel

A static HTML/CSS/ES-module admin panel for the KCode Android IPTV player. The
whole panel is **locked behind an admin sign-in** (Firebase Auth), and both the
channel library and user accounts are stored in **Firebase Firestore**.

## Features
- **Admin sign-in gate** — nothing is visible until an allow-listed admin signs in
- **Channel library in Firestore** — add, edit, hide/show, delete channels
- Import M3U, M3U8, TXT (M3U content) and JSON playlists to the cloud library
- Export visible channels as M3U / full library as JSON
- Dashboard statistics and category overview
- **User accounts** — approve / suspend users and inspect their playlists & tests
- Responsive layout for mobile and desktop

## Run
Open `index.html` via any static host (see hosting below). It must be served over
HTTP(S) — ES modules do not work from a `file://` path.

## Data model (Firestore)
| Path | Holds | Write |
|------|-------|-------|
| `channels/{id}` | channel library (name, url, category, logo, visible) | admin |
| `meta/categories` | `{ list: [category names] }` | admin |
| `accounts/{uid}` | user tier + metadata | admin (tier) / owner (create as low tier) |
| `users/{uid}/playlists`, `users/{uid}/tests` | per-user data (read-only here) | owner |

## Setup
1. `firebase-config.js` holds the Web `firebaseConfig` (project `k-code-a715f`)
   and the `ADMIN_EMAILS` allowlist.
2. Add your admin email to `ADMIN_EMAILS` **and** to `isAdminEmail()` in
   `firestore.rules`. The JS list only hides the UI; **the Firestore rules are
   the real gate**.
3. Firebase Console → **Authentication** → enable **Email/Password**, create the
   admin user.
4. Deploy `firestore.rules` (Console → Firestore → Rules → paste → Publish, or
   `firebase deploy --only firestore:rules`).
5. Add the host domain (`kafi-1.github.io`, `localhost`) to Authentication →
   Settings → **Authorized domains**.
6. If **App Check** enforcement is on, register this Web app (reCAPTCHA) or keep
   enforcement off — the panel sends no App Check token.

## Hosting (GitHub Pages)
Repo → **Settings → Pages → Source: Deploy from a branch → `main` / `/` (root)**.
Panel URL: `https://kafi-1.github.io/admin-kcode/`.

## Data and privacy
Channel/user data lives in Firestore, not the browser. Imported Xtream URLs may
contain credentials; treat them as sensitive. Access is gated by Auth + rules.
