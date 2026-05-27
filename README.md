<div align="center">

# Game Search Hub

**A self-hosted aggregator for Hydra Launcher JSON sources.**  
Search, sync, and manage game download catalogs — from your terminal or a clean web dashboard.

[![Node.js](https://img.shields.io/badge/Node.js-18%2B-339933?style=flat-square&logo=node.js&logoColor=white)](https://nodejs.org)
[![License](https://img.shields.io/badge/License-MIT-0f172a?style=flat-square)](LICENSE)
[![PRs Welcome](https://img.shields.io/badge/PRs-welcome-0f766e?style=flat-square)](CONTRIBUTING.md)
[![By FxxMorgan](https://img.shields.io/badge/by-FxxMorgan-475569?style=flat-square)](#)

</div>

---

## Overview

Game Search Hub is a lightweight, Node.js-powered tool that aggregates game download catalogs from any [Hydra Launcher](https://github.com/hydralauncher/hydra)-compatible JSON source. It caches catalogs locally for fast offline searches and exposes them through:

- A **rich, interactive CLI** for terminal power users.
- A **REST API** for programmatic access and integrations.
- A **clean web dashboard** for a visual browsing experience.

Designed to work with sources such as [hydralinks.cloud](https://hydralinks.cloud), FitGirl Repacks, DODI, SteamRip, GOG, and any custom JSON feed you provide.

---

## Features

| Feature | CLI | Web API | Dashboard |
|---|:---:|:---:|:---:|
| Full-text game search | ✓ | ✓ | ✓ |
| Filter by source | ✓ | ✓ | ✓ |
| Sort by relevance / size / date / title | ✓ | ✓ | ✓ |
| Add source by URL (auto-fetch & cache) | ✓ | ✓ | ✓ |
| Background catalog sync | ✓ | ✓ | ✓ |
| Copy download links to clipboard | ✓ | — | ✓ |
| Open links in browser | ✓ | — | — |
| Real-time search-as-you-type | — | — | ✓ |

---

## Requirements

- [Node.js](https://nodejs.org) **v16 or higher**
- npm (ships with Node.js)

---

## Installation

```bash
# 1. Clone the repository
git clone https://github.com/FxxMorgan/game-search-hub.git
cd game-search-hub

# 2. Install dependencies
npm install

# 3. Fetch and cache all default catalogs
node cli.js update
```

That's it. No database, no Docker, no environment variables required.

---

## Quick Start

### Interactive CLI

The recommended way to explore catalogs interactively:

```bash
npm start
```

A keyboard-driven menu guides you through searching, viewing details, copying download links, managing sources, and triggering syncs.

### Web Dashboard & REST API

Spin up the Express server to access the visual dashboard and the full API:

```bash
npm run server
```

Open **http://localhost:3000** in your browser.

### Direct CLI Commands

Script-friendly single commands for automation:

```bash
# Search across all catalogs
node cli.js search "Subnautica"

# Search with options
node cli.js search "Crusader Kings" --source dodi --sort size --order desc --limit 10

# Sync all sources
node cli.js update

# List sources and cache status
node cli.js sources

# Add a source by URL (fetches & caches immediately)
node cli.js add-source "My Feed" "https://hydralinks.cloud/sources/dodi.json"

# Remove a source
node cli.js remove-source "my-feed"
```

---

## REST API Reference

All endpoints are served from `http://localhost:3000` when running `npm run server`.

### `GET /api/search`

Search the local game catalog.

| Parameter | Type | Default | Description |
|---|---|---|---|
| `q` | string | `""` | Search query |
| `source` | string | — | Filter by source ID |
| `sortBy` | string | `relevance` | `relevance` \| `size` \| `date` \| `title` |
| `sortOrder` | string | `desc` | `asc` \| `desc` |
| `limit` | number | `40` | Max results to return |

**Example:**
```
GET /api/search?q=subnautica&sortBy=size&sortOrder=desc&limit=20
```

**Response:**
```json
{
  "success": true,
  "query": "subnautica",
  "totalMatches": 4,
  "limit": 20,
  "results": [
    {
      "title": "Subnautica Below Zero",
      "fileSize": "3.2 GB",
      "uploadDate": "2024-01-15",
      "source": "FitGirl Repacks",
      "sourceId": "fitgirl",
      "downloadType": "Torrent/Magnet",
      "uris": ["magnet:?xt=urn:btih:..."]
    }
  ]
}
```

---

### `GET /api/sources`

Returns all configured sources with their cache status and item counts.

```
GET /api/sources
```

---

### `POST /api/sync`

Triggers a background sync of all registered sources.

```
POST /api/sync
```

Poll `GET /api/sync/status` to track progress.

---

### `GET /api/sync/status`

Returns the current state of a background sync operation.

```json
{
  "success": true,
  "isSyncing": false,
  "lastSyncTime": "2024-05-27T02:00:00.000Z",
  "results": [
    { "name": "SteamRip", "count": 3481, "success": true }
  ]
}
```

---

### `POST /api/add-source`

Adds a new Hydra-compatible JSON feed by URL. The feed is fetched, validated, and cached immediately — no file copying needed.

```
POST /api/add-source
Content-Type: application/json
```

**Body:**
```json
{
  "url": "https://hydralinks.cloud/sources/dodi.json",
  "name": "DODI Repacks"
}
```

> `name` is optional — it will be auto-detected from the feed's metadata if omitted.

**Response (201 Created):**
```json
{
  "success": true,
  "message": "Source \"DODI Repacks\" added and cached successfully.",
  "source": {
    "id": "dodi-repacks",
    "name": "DODI Repacks",
    "url": "https://hydralinks.cloud/sources/dodi.json",
    "itemCount": 2814
  }
}
```

---

## Adding Custom Sources

Any Hydra-compatible JSON feed can be registered as a source. Two formats are supported:

**Standard Hydra format** (object with `downloads` array):
```json
{
  "name": "My Source",
  "downloads": [
    {
      "title": "Game Title",
      "fileSize": "4 GB",
      "uploadDate": "2024-01-01",
      "uris": ["https://example.com/download.torrent"]
    }
  ]
}
```

**Raw array format** (vladmandic-style — auto-normalized):
```json
[
  { "name": "Game Title", "packed": "3.2 GB", "magnet": "magnet:?xt=..." }
]
```

### Via the web dashboard

Click **"Add Source by URL"**, paste the feed URL, and hit **Add Source**. The feed is fetched and cached server-side in seconds.

### Via the CLI

```bash
node cli.js add-source "Source Name" "https://example.com/feed.json"
```

### Via the REST API

```bash
curl -X POST http://localhost:3000/api/add-source \
  -H "Content-Type: application/json" \
  -d '{"url": "https://hydralinks.cloud/sources/dodi.json"}'
```

### Via manual drop-in

Place any `.json` file in the `cache/` directory. It will be picked up automatically on the next search — no restart needed.

---

## Default Sources

The following catalogs are pre-configured:

| Source | Type | ID |
|---|---|---|
| SteamRip | Direct Download | `steamrip` |
| FitGirl Repacks | Torrent / Magnet | `fitgirl` |
| DODI Repacks | Torrent / Magnet | `dodi` |
| GOG Games | Direct Download | `gog` |
| Atop Games | Direct Download | `atop-games` |
| Empress | Torrent / Magnet | `empress` |
| KaOsKrew | Torrent / Magnet | `kaoskrew` |
| Online-Fix | Direct Download | `onlinefix` |
| Repack Games | Direct Download | `repack-games` |
| TinyRepacks | Torrent / Magnet | `tinyrepacks` |
| Xatab | Torrent / Magnet | `xatab` |

---

## Project Structure

```
game-search-hub/
├── cli.js          # Interactive CLI & direct command parser
├── server.js       # Express REST API & static file server
├── sources.js      # Source registry, cache management, sync logic
├── search.js       # In-memory full-text search engine
├── utils.js        # CLI formatting, spinners, clipboard, browser utils
├── sources.json    # Persisted source registry (auto-generated)
├── public/
│   ├── index.html  # Web dashboard markup
│   ├── index.css   # Corporate light-mode design system
│   └── index.js    # Dashboard client-side logic
└── cache/          # Locally cached JSON feeds (gitignored)
```

---

## Scripts

| Command | Description |
|---|---|
| `npm start` | Launch the interactive CLI shell |
| `npm run server` | Start the web server on port 3000 |

---

## Troubleshooting

**A source returns HTTP 403 / Cloudflare error**  
Some sources (e.g., hydralinks.cloud) block automated requests intermittently. Try using a GitHub mirror URL instead, or download the JSON manually and place it in `cache/`.

**Search returns no results**  
Run `node cli.js update` to populate the local cache. Results are served from cached files only.

**Port 3000 is already in use**  
Set the `PORT` environment variable before starting:
```bash
PORT=4000 npm run server
```

---

## Contributing

Contributions are welcome. To propose a change:

1. Fork the repository and create a feature branch.
2. Make your changes with clear, focused commits.
3. Open a pull request describing what you changed and why.

Please keep pull requests small and scoped to a single concern.

---

## Acknowledgments

- [Hydra Launcher](https://github.com/hydralauncher/hydra) — the JSON source format this tool is built around.
- [hydralinks.cloud](https://hydralinks.cloud) — community-maintained catalog index.
- [vladmandic](https://github.com/vladmandic) — FitGirl repacks mirror used as a fallback source.

---

<div align="center">
  <sub>Designed & developed by <strong>FxxMorgan</strong> & <strong>Antigravity</strong></sub>
</div>
