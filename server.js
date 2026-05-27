const express = require('express');
const cors = require('cors');
const path = require('path');
const fs = require('fs');
const axios = require('axios');
const { searchGames } = require('./search');
const { loadSources, addSource, syncAllSources, loadCachedDownloads, CACHE_DIR } = require('./sources');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json());

// Serve static frontend dashboard
app.use(express.static(path.join(__dirname, 'public')));

// Global state for background sync status
let syncState = {
  isSyncing: false,
  results: null,
  error: null,
  lastSyncTime: null
};

/**
 * Endpoint: Search games
 * GET /api/search?q=query&source=id&sortBy=field&sortOrder=asc|desc&limit=number
 */
app.get('/api/search', (req, res) => {
  try {
    const query = req.query.q || '';
    const sourceId = req.query.source || null;
    const sortBy = req.query.sortBy || 'relevance';
    const sortOrder = req.query.sortOrder || 'desc';
    const limit = parseInt(req.query.limit) || 40;

    const results = searchGames(query, {
      sourceId,
      sortBy,
      sortOrder
    });

    res.json({
      success: true,
      query,
      totalMatches: results.length,
      limit,
      results: results.slice(0, limit)
    });
  } catch (err) {
    res.status(500).json({
      success: false,
      error: err.message
    });
  }
});

/**
 * Endpoint: Get configured sources and cache statuses
 * GET /api/sources
 */
app.get('/api/sources', (req, res) => {
  try {
    const sources = loadSources();
    const result = sources.map(s => {
      const cachePath = path.join(CACHE_DIR, `${s.id}.json`);
      let status = 'Not Cached';
      let count = 0;
      let lastUpdated = null;

      if (fs.existsSync(cachePath)) {
        try {
          const stats = fs.statSync(cachePath);
          lastUpdated = stats.mtime;
          
          const raw = fs.readFileSync(cachePath, 'utf-8');
          const data = JSON.parse(raw);
          if (data.downloads && Array.isArray(data.downloads)) {
            status = 'Cached';
            count = data.downloads.length;
          }
        } catch (e) {
          status = 'Cache Corrupted';
        }
      }

      return {
        id: s.id,
        name: s.name,
        url: s.url,
        status,
        itemCount: count,
        lastUpdated
      };
    });

    res.json({
      success: true,
      totalSources: result.length,
      sources: result
    });
  } catch (err) {
    res.status(500).json({
      success: false,
      error: err.message
    });
  }
});

/**
 * Endpoint: Trigger a background sync/update of all sources
 * POST /api/sync
 */
app.post('/api/sync', (req, res) => {
  if (syncState.isSyncing) {
    return res.status(400).json({
      success: false,
      message: 'A synchronization task is already running.'
    });
  }

  syncState.isSyncing = true;
  syncState.error = null;
  syncState.results = null;

  // Run in background
  syncAllSources(true)
    .then(results => {
      syncState.isSyncing = false;
      syncState.results = results;
      syncState.lastSyncTime = new Date();
    })
    .catch(err => {
      syncState.isSyncing = false;
      syncState.error = err.message;
    });

  res.json({
    success: true,
    message: 'Synchronization started in background.'
  });
});

/**
 * Endpoint: Get background sync status
 * GET /api/sync/status
 */
app.get('/api/sync/status', (req, res) => {
  res.json({
    success: true,
    ...syncState
  });
});

/**
 * Endpoint: Add a new source by URL
 * POST /api/add-source
 * Body: { url: "https://hydralinks.cloud/sources/dodi.json", name?: "Custom Name" }
 */
app.post('/api/add-source', async (req, res) => {
  const { url, name: customName } = req.body;

  if (!url || typeof url !== 'string' || !url.startsWith('http')) {
    return res.status(400).json({
      success: false,
      error: 'A valid HTTP/HTTPS URL is required.'
    });
  }

  try {
    // Fetch with full browser-like headers to pass basic bot detection
    const response = await axios.get(url, {
      timeout: 20000,
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
        'Accept': 'application/json, text/plain, */*',
        'Accept-Language': 'en-US,en;q=0.9',
        'Accept-Encoding': 'gzip, deflate, br',
        'Cache-Control': 'no-cache',
        'Pragma': 'no-cache',
        'sec-ch-ua': '"Chromium";v="124", "Google Chrome";v="124", "Not-A.Brand";v="99"',
        'sec-ch-ua-mobile': '?0',
        'sec-ch-ua-platform': '"Windows"',
        'sec-fetch-dest': 'empty',
        'sec-fetch-mode': 'cors',
        'sec-fetch-site': 'cross-site',
        'Referer': 'https://www.google.com/'
      }
    });

    let data = response.data;
    if (!data || typeof data !== 'object') {
      return res.status(422).json({
        success: false,
        error: 'The URL did not return a valid JSON feed.'
      });
    }

    // Normalize raw array format (vladmandic-style)
    let resolvedName = customName;
    if (Array.isArray(data)) {
      if (!resolvedName) resolvedName = 'Custom Feed';
      data = {
        source: url,
        name: resolvedName,
        downloads: data.map(item => ({
          title: item.name,
          fileSize: item.packed || item.original || 'N/A',
          uploadDate: item.date || '',
          uris: item.magnet ? [item.magnet] : (item.link ? [item.link] : [])
        }))
      };
    } else {
      if (!resolvedName) resolvedName = data.name || 'Custom Feed';
    }

    const count = data.downloads ? data.downloads.length : 0;

    // Register in sources.json (throws if duplicate)
    const id = addSource(resolvedName, url);

    // Write the fetched data to cache immediately
    const cachePath = path.join(CACHE_DIR, `${id}.json`);
    fs.writeFileSync(cachePath, JSON.stringify(data, null, 2), 'utf-8');

    res.status(201).json({
      success: true,
      message: `Source "${resolvedName}" added and cached successfully.`,
      source: { id, name: resolvedName, url, itemCount: count }
    });
  } catch (err) {
    if (err.message && err.message.includes('already exists')) {
      return res.status(409).json({ success: false, error: err.message });
    }

    // Detect Cloudflare / bot-protection 403
    const status = err.response && err.response.status;
    if (status === 403 || status === 429) {
      return res.status(502).json({
        success: false,
        errorType: 'cloudflare',
        error: `The host blocked the request (HTTP ${status} — bot protection).`,
        hint: 'Download the JSON file manually from your browser and place it inside the cache/ folder. The source will be picked up automatically.'
      });
    }

    res.status(500).json({
      success: false,
      error: err.message || 'Failed to fetch or register the source.'
    });
  }
});

// Start express server
app.listen(PORT, () => {
  console.log('============================================================');
  console.log(`  GAME SEARCH HUB  —  Server running on port ${PORT}`);
  console.log(`  Dashboard : http://localhost:${PORT}`);
  console.log(`  API Base  : http://localhost:${PORT}/api`);
  console.log('  By FxxMorgan');
  console.log('============================================================');
});
