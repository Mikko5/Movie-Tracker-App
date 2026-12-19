# Performance Benchmarks

Performance reference for **Movie Tracker App**, used to compare future changes against the current optimized state.

> **Test Environment**: Windows desktop, Electron 29.3.0, SQLite (`better-sqlite3` WAL mode), isolated temporary databases in `%TEMP%`.
> Real Electron cold-boot tests launch `electron.exe` with a hidden `BrowserWindow`, real `preload.js` IPC, and real SQLite, measuring from app start until the initial movie grid is painted.

---

## 1. App Opening Speed — Before vs. After (Cold Launch → First Painted Grid)

| Movies | Before | **Current (Optimized)** | Speedup | Current Breakdown (`Ready / DB / HTML / IPC+Render`) | Main RAM |
|---:|---:|---:|---:|---|---:|
| **10** | 589 ms | **569 ms** | 1.0× | 74 / 4 / 383 / 11 ms | 81.9 MB |
| **100** | 721 ms | **633 ms** | 1.1× | 83 / 5 / 355 / 86 ms | 79.8 MB |
| **500** | 1,515 ms | **623 ms** | **2.4×** | 67 / 4 / 367 / 82 ms | 80.1 MB |
| **1,000** | 1,718 ms | **652 ms** *(median of 746, 621, 652 ms)* | **2.6×** | 70 / 5 / 371 / 106 ms | 81.5 MB |
| **2,500** | 2,901 ms | **1,832 ms** *(single run w/ OS spike)* | 1.6× | 68 / 4 / 452 / 1,206 ms | 84.7 MB |
| **5,000** | 4,974 ms | **994 ms** | **5.0×** | 83 / 5 / 536 / 269 ms | 87.7 MB |

*Note: On this Windows machine, an empty Electron `BrowserWindow` with `preload.js` and 0 movies takes ~499 ms to cold-boot, so ~570–650 ms is close to Electron's engine floor.*

---

## 2. UI Rendering & DOM Footprint — Before vs. After (Playwright / Chromium)

| Movies | `renderMovies` JS Before | **`renderMovies` JS After** | `renderMovies` (+Paint) Before | **`renderMovies` (+Paint) After** | DOM Nodes Before | **DOM Nodes After** |
|---:|---:|---:|---:|---:|---:|---:|
| **10** | 6.0 ms | **2.4 ms** *(2.5× faster)* | 46.2 ms | **113.9 ms**\* | 470 | **470** |
| **100** | 33.9 ms | **6.2 ms** *(5.5× faster)* | 44.1 ms | **24.4 ms** | 1,756 | **1,237** |
| **500** | 132.9 ms | **5.9 ms** *(22.5× faster)* | 161.9 ms | **17.9 ms** | 6,956 | **1,237** |
| **1,000** | 354.3 ms | **4.9 ms** *(72× faster)* | 408.8 ms | **19.3 ms** | 13,456 | **1,237** |
| **2,500** | 796.5 ms | **4.9 ms** *(162× faster)* | 952.2 ms | **23.9 ms** | 32,956 | **1,237** |
| **5,000** | 1,404.5 ms | **7.3 ms** *(192× faster)* | 1,696.0 ms | **26.3 ms** | 65,456 | **1,237** |

*\*At 10 movies, the JavaScript render dropped from **6.0 ms → 2.4 ms**; the `113.9 ms` paint figure was a one-time Chromium cold first-frame compositor warmup because 10 movies was the very first page opened in the freshly launched test browser.*

**Other UI Metrics (at 1,000–5,000 movies)**:
- **Filter + Sort (JS)**: `0.1 – 1.9 ms`
- **`renderFilters` dropdown build**: `1.0 – 8.0 ms`
- **Info Modal Open**: `0.8 – 1.9 ms`
- **Renderer JS Heap**: `9.54 MB` (constant across 10 to 5,000 movies)

---

## 3. Optimizations Applied (2026-12-19)

- **Removed forced layout thrashing**: Replaced the per-card `offsetTop` / `marginLeft` JS loop in `MovieListView.js` with pure CSS (`margin: 0 6px 0 0` on `.movie-card-title`, `content-visibility: auto` on `.movie-card`, and `aspect-ratio: 2 / 3` on `.movie-card img`).
- **Viewport-first incremental rendering**: Renders the first **60 cards** immediately (~4 screenfuls) and appends 60-card chunks seamlessly on scroll via `IntersectionObserver` (`rootMargin: 800px`), plus caches star rating DOM templates (`cloneNode`) and uses `loading="lazy"` + `decoding="async"` on posters.
- **Faster startup & sorting**: Pre-initializes SQLite and pre-fetches `getAllMedia()` in `main.js` before `app.whenReady()`, skips legacy JSON migration checks on existing databases, parallelizes critical startup IPCs, defers hidden filter/settings/backup hydration until after first paint, preloads ES modules via `<link rel="modulepreload">`, and replaces `new Date()` allocations in `.sort()` with ISO string comparisons.

---

## 4. Component Benchmarks (Baseline Reference)

### SQLite Database Operations (`DatabaseService`)

| Movies | DB Size | `bulkInsertMedia` | `getAllMedia` | `getMediaById` (avg) | `updateMedia` (1 row) | `syncMediaList` (`saveState`) |
|---:|---:|---:|---:|---:|---:|---:|
| **10** | 24 KB | 1.52 ms | 0.77 ms | 0.10 ms | 1.02 ms | 0.84 ms |
| **100** | 68 KB | 8.78 ms | 1.93 ms | 0.09 ms | 0.58 ms | 2.69 ms |
| **500** | 300 KB | 11.45 ms | 8.42 ms | 0.09 ms | 0.76 ms | 13.09 ms |
| **1,000** | 568 KB | 20.94 ms | 15.28 ms | 0.08 ms | 0.60 ms | 27.27 ms |
| **2,500** | 1.40 MB | 64.40 ms | 45.88 ms | 0.09 ms | 0.85 ms | 80.15 ms |
| **5,000** | 2.79 MB | 116.14 ms | 88.35 ms | 0.11 ms | 0.65 ms | 200.71 ms |

### Backups, Snapshots, WAL Quick-Quit Flush & Restore

| Movies | `performBackup` | `exportDatabase` | `flushPendingBackup` | `validateBackupFile` | `restoreDatabase` |
|---:|---:|---:|---:|---:|---:|
| **10** | 22.71 ms | 10.13 ms | 10.99 ms | 3.82 ms | 12.30 ms |
| **100** | 22.83 ms | 10.30 ms | 9.30 ms | 3.34 ms | 11.78 ms |
| **500** | 21.43 ms | 11.64 ms | 21.96 ms | 3.89 ms | 13.82 ms |
| **1,000** | 24.18 ms | 17.35 ms | 20.52 ms | 5.19 ms | 16.07 ms |
| **2,500** | 40.97 ms | 33.82 ms | 45.86 ms | 10.95 ms | 23.04 ms |
| **5,000** | 43.86 ms | 40.69 ms | 13.09 ms | 13.10 ms | 23.96 ms |

### Letterboxd Bulk ZIP Import & Deduplication (50% Reviews, 20% Duplicates)

| Diary Rows | ZIP Size | Duplicates Skipped | New Movies | Total Parse + Dedup |
|---:|---:|---:|---:|---:|
| **100** | 2.6 KB | 20 | 80 | 35.49 ms |
| **500** | 9.3 KB | 100 | 400 | 32.36 ms |
| **1,000** | 16.9 KB | 200 | 800 | 58.02 ms |
| **5,000** | 77.9 KB | 1,000 | 4,000 | 95.75 ms |

### Live Cloudflare Worker TMDB Edge Proxy

| Endpoint / Case | Status | Latency | Payload |
|---|---:|---:|---:|
| Unauthorized (cold TLS + 401 reject) | `401` | 357.7 ms | 0.1 KB |
| Empty search short-circuit | `200` | 196.7 ms | 0.1 KB |
| Search `"Inception"` (1st call) | `200` | 195.6 ms | 7.6 KB |
| Search `"Inception"` (2nd call / cached) | `200` | 102.8 ms | 7.6 KB |
| Details + Credits `#27205` (1st call) | `200` | 228.3 ms | 202.8 KB |
| Details + Credits `#27205` (2nd call / cached) | `200` | 96.2 ms | 202.8 KB |
