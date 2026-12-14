# ABSENSI IME POLICE - Duty Tracker

Compact monochrome web application for browsing, searching, sorting, and exporting **IME Police** duty attendance logs. Built with Vanilla JavaScript, CSS, and PHP, it queries the public Looker Studio report directly via `batchedDataV2` with zero build step and zero runtime dependencies.

Live deployment: https://duty.xpp.wtf/

## Features

- **Direct Looker Studio Querying**: Fetches all attendance rows from `https://datastudio.google.com/batchedDataV2` without a browser extension or Google authentication, with automatic pagination beyond 2,000 rows.
- **Date-Range Presets and Custom Picker**: Includes `All`, `Today`, `Yesterday`, `7d`, `14d`, `30d`, `This Wk`, `Last Wk`, `This Mo`, `Last Mo`, and custom start/end date ranges with client-side caching.
- **Instant Search and Sorting**: Multi-term real-time filtering across `Citizen ID` and `Player Name` with match highlighting, plus clickable ascending/descending sorting on every column (`#`, `Citizen ID`, `Player Name`, `Shifts`, `Avg / Shift`, `Duty Duration`).
- **Top Donators Ribbon**: Compact server-proxied BagiBagi supporter bar at the top of the page via `api/donators.php` with 2-minute atomic caching and stale-cache fallback (keeps the BagiBagi `streamkey` server-side).
- **Deputies Only Filter & Roster Manager**: Optional toggle backed by `deputies.json` that filters the roster to Sheriff's Department deputies (with resilient name matching for spacing, punctuation, reordered names, initials, and minor typos), displays sortable `Badge`, `Rank`, and `Station` columns, adds conditional `Station` and `Rank` dropdown filters, updates KPIs against the roster count, and includes deputy fields in CSV/JSON exports. Includes an admin password-protected **Manage Deputies** modal and quick inline table row actions (`Edit` / `+ Deputy`) to add, edit, or remove deputy badges, ranks, and stations directly in `deputies.json`.
- **Merge by Citizen ID**: Optional toggle that combines duplicate `Citizen ID` entries from officers who changed character names, summing their shifts and duty duration while displaying alternate names as `aka` tags.
- **Monochrome Compact UI**: Dark-first monochrome interface with a light theme toggle, single-viewport scrollable table, click-to-copy Citizen IDs, and URL query-parameter sync for shareable views.
- **Exports**: Client-side CSV (Excel-compatible UTF-8 BOM) and JSON export of the current filtered and sorted rows, plus direct server-side CSV export via `?format=csv`.
- **Hostinger-Ready Caching**: 2-minute atomic file-based JSON cache in `cache/` (with `sys_get_temp_dir()` fallback) and automatic `filemtime()` asset versioning (`?v=...`) in `index.php` to prevent stale CDN/browser caches on deploy.

## Project Structure

```text
.
|-- index.php          # Entrypoint with automatic CSS/JS/JSON filemtime cache-busting
|-- config.php         # Looker Studio IDs, timezone, cache TTL, and CORS settings
|-- deputies.json      # Deputy roster (badge, name, rank, station) for Deputies Only filter
|-- .htaccess          # Apache/LiteSpeed rules, security headers, DirectoryIndex
|-- api/
|   |-- duty.php       # Direct Looker Studio proxy API (PHP 7.4+ / 8.x)
|   |-- deputies.php   # Admin-protected deputies.json read/add/update/delete API
|   `-- donators.php   # Server-side BagiBagi top donators proxy API with caching
|-- assets/
|   |-- styles.css     # Compact monochrome dark/light theme styles
|   `-- app.js         # Zero-dependency ES module frontend
|-- cache/
|   `-- .htaccess      # Blocks direct HTTP access to cached JSON files
|-- dev-server.mjs     # Zero-dependency Node.js dev server mirroring api/duty.php & api/deputies.php
|-- package.json       # Local scripts (pnpm dev / pnpm start)
`-- LICENSE            # CC0 1.0 Universal
```

## Local Development

### Option 1: Node.js (no PHP required)

Requires Node.js 18+ and `pnpm`:

```bash
pnpm dev
```

Open http://127.0.0.1:8080. `dev-server.mjs` renders `index.php` with cache-busted asset timestamps and mirrors `/api/duty.php` and `/api/deputies.php` locally. On localhost, if no admin password is configured in `DUTYPOLICE_ADMIN_PASSWORD`, `config.local.php`, or `config.php`, `dev-server.mjs` uses the local-only default password `admin` (printed in the terminal on startup).

### Option 2: Built-in PHP Server

Requires PHP 7.4+ or PHP 8.x:

```bash
php -S 127.0.0.1:8080
```

Open http://127.0.0.1:8080.

## Deployment (Hostinger)

### PHP Shared Hosting (Recommended)

1. Connect this repository in Hostinger hPanel (**Git**) or upload these files to `public_html/` (or a subdirectory):
   - `index.php`
   - `config.php`
   - `deputies.json`
   - `.htaccess`
   - `api/duty.php`
   - `api/deputies.php`
   - `api/donators.php`
   - `assets/styles.css`
   - `assets/app.js`
   - `cache/.htaccess`
2. Ensure PHP 7.4+ or PHP 8.x is enabled (tested on PHP 8.5 on Hostinger).
3. Ensure `cache/` and `deputies.json` are writable by PHP (default `755` / `644` works on Hostinger).
4. Configure an admin password so you can add/edit deputies from the UI without committing secrets to Git — create a gitignored `config.local.php` on the server:
   ```php
   <?php
   return [
       'admin_password' => 'your-strong-password-or-password_hash',
   ];
   ```
   (Alternatively set `admin_password` directly in `config.php` or the `DUTYPOLICE_ADMIN_PASSWORD` environment variable. Leaving `admin_password` empty keeps `deputies.json` safely read-only in production.)
5. If an older `index.html` exists in `public_html/`, remove it (`.htaccess` also prioritizes `index.php` via `DirectoryIndex`).

`.htaccess` blocks direct HTTP access to `config.php`, `config.local.php`, `cache/`, `package.json`, `dev-server.mjs`, `README.md`, and `.gitignore`.

### Node.js Web App Hosting

If deploying on a Node.js host instead of PHP:

- Start command: `pnpm start` (or `node dev-server.mjs`)
- Automatically binds to `0.0.0.0:$PORT` when `PORT` is set.

## API Reference

Endpoint: `GET /api/duty.php`

| Parameter | Format | Required | Description |
| --- | --- | --- | --- |
| `start` | `YYYY-MM-DD` | No | Inclusive start date (filters `Clock In` date). |
| `end` | `YYYY-MM-DD` | No | Inclusive end date (filters `Clock In` date). |
| `refresh` | `1` or `true` | No | Bypass server cache and fetch live data from Looker Studio. |
| `format` | `json` or `csv` | No | Output format. Defaults to `json`; `csv` returns a downloadable file. |

Example request:

```text
GET /api/duty.php?start=2026-12-01&end=2026-12-07
```

Example response (`json`):

```json
{
  "ok": true,
  "meta": {
    "reportTitle": "ABSENSI IME POLICE",
    "reportId": "12f2750f-a5f9-4515-a89c-8d1c29bf7b86",
    "sourceUrl": "https://datastudio.google.com/reporting/12f2750f-a5f9-4515-a89c-8d1c29bf7b86/page/ZXKFG",
    "startDate": "2026-12-01",
    "endDate": "2026-12-07",
    "totalRows": 217,
    "totalCount": 217,
    "uniqueCitizenIds": 214,
    "totalRecords": 3494,
    "totalSeconds": 12720680,
    "dataTimestampMs": 1796909420136,
    "fetchedAtIso": "2026-12-10T13:33:45+00:00",
    "pagesFetched": 1,
    "cached": false,
    "cacheAgeSec": 0
  },
  "rows": [
    {
      "rank": 1,
      "citizenId": "OA4X5972",
      "playerName": "Ucup Meletup",
      "recordCount": 45,
      "durationSeconds": 214118,
      "durationFormatted": "59:28:38",
      "avgShiftSeconds": 4758
    }
  ]
}
```

### Deputies Roster Endpoint

Endpoint: `GET /api/deputies.php` — returns the live `deputies.json` roster and `adminConfigured` status (`Cache-Control: no-store`).

Endpoint: `POST /api/deputies.php` (Header: `X-Admin-Password: <password>`, JSON body):

| Action | Body Fields | Description |
| --- | --- | --- |
| `auth` | `{ "action": "auth" }` | Verifies admin password. |
| `add` | `{ "action": "add", "badge", "name", "rank", "station" }` | Adds a new deputy to `deputies.json`. |
| `update` | `{ "action": "update", "originalBadge", "originalName?", "badge", "name", "rank", "station" }` | Updates an existing deputy's badge, name, rank, or station. |
| `delete` | `{ "action": "delete", "badge", "name?" }` | Removes a deputy from `deputies.json`. |

### Top Donators Endpoint

Endpoint: `GET /api/donators.php` (optional `?refresh=1` to bypass server cache) — proxies the BagiBagi top-donator API server-side (keeping `streamkey` private) and returns sorted `{ rank, name, amount, isVerified, isAnonymous }` entries.

## Configuration

Edit `config.php` (or override privately in gitignored `config.local.php`) to change:

- `app_name`: Report title returned in API metadata.
- `timezone`: PHP timezone (default: `Asia/Jakarta`).
- `looker`: Report ID, page slug/ID, component ID, datasource ID, page size, and request timeout.
- `cache_ttl_sec`: Server-side cache lifetime in seconds (default: `120`; set `0` to disable).
- `deputies_file`: Path to `deputies.json`.
- `admin_password`: Admin password (plain string or PHP `password_hash()` value) required for editing deputies via `api/deputies.php`. Defaults to `DUTYPOLICE_ADMIN_PASSWORD` env var or empty (editing disabled).
- `bagibagi`: BagiBagi top-donator `endpoint`, `streamkey` (also supports `DUTYPOLICE_BAGIBAGI_STREAMKEY` env var or `config.local.php`), `cache_ttl_sec`, `timeout_sec`, and `donate_url`.
- `allowed_origin`: Optional CORS `Access-Control-Allow-Origin` header (empty = same-origin only).

## Keyboard Shortcuts

- `/` : Focus search input.
- `Esc` : Clear search (when focused) or close the open dialog.

## License

Released under the CC0 1.0 Universal license. See `LICENSE` for details.
