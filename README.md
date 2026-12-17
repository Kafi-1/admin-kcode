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
