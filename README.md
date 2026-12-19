# Movie Tracker App

Electron-based desktop application for tracking watched movies with embedded SQLite storage (WAL mode), automatic folder backups, zero-config TMDB search via Cloudflare Worker proxy, and Letterboxd sync.

## Letterboxd Sync & Bulk Import
- **RSS Sync**: Save your Letterboxd username in Settings to sync your **most recent diary entries** directly into your local tracker (currently capped by Letterboxd at the **last 10 items**).
- **Bulk ZIP Import**: Drop your official Letterboxd export `.zip` in Settings to import your entire watch history and written reviews with automatic deduplication and background TMDB poster enrichment.

## Documentation
See full documentation in the [docs/](./docs/) folder, or refer to [Electron-movie/README.md](./Electron-movie/README.md) for a quick overview.
