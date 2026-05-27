const fs = require('fs');
const path = require('path');
const axios = require('axios');
const { Spinner } = require('./utils');

// Default sources list from hydralinks.cloud
const DEFAULT_SOURCES = [
  { id: 'steamrip', name: 'SteamRip', url: 'https://hydralinks.cloud/sources/steamrip.json' },
  { id: 'fitgirl', name: 'FitGirl Repacks', url: 'https://raw.githubusercontent.com/vladmandic/fitgirl/main/fitgirl.json' },
  { id: 'dodi', name: 'DODI Repacks', url: 'https://hydralinks.cloud/sources/dodi.json' },
  { id: 'gog', name: 'GOG Games', url: 'https://hydralinks.cloud/sources/gog.json' },
  { id: 'atop-games', name: 'Atop Games', url: 'https://hydralinks.cloud/sources/atop-games.json' },
  { id: 'empress', name: 'Empress', url: 'https://hydralinks.cloud/sources/empress.json' },
  { id: 'kaoskrew', name: 'KaOsKrew', url: 'https://hydralinks.cloud/sources/kaoskrew.json' },
  { id: 'onlinefix', name: 'Online-Fix', url: 'https://hydralinks.cloud/sources/onlinefix.json' },
  { id: 'repack-games', name: 'Repack Games', url: 'https://hydralinks.cloud/sources/repack-games.json' },
  { id: 'tinyrepacks', name: 'TinyRepacks', url: 'https://hydralinks.cloud/sources/tinyrepacks.json' },
  { id: 'xatab', name: 'Xatab', url: 'https://hydralinks.cloud/sources/xatab.json' }
];

const CACHE_DIR = path.join(__dirname, 'cache');
const CONFIG_FILE = path.join(__dirname, 'sources.json');

/**
 * Initializes workspace directories and files
 */
function init() {
  if (!fs.existsSync(CACHE_DIR)) {
    fs.mkdirSync(CACHE_DIR, { recursive: true });
  }
  if (!fs.existsSync(CONFIG_FILE)) {
    fs.writeFileSync(CONFIG_FILE, JSON.stringify(DEFAULT_SOURCES, null, 2), 'utf-8');
  }
}

/**
 * Loads the list of sources from configuration
 */
function loadSources() {
  init();
  try {
    const data = fs.readFileSync(CONFIG_FILE, 'utf-8');
    return JSON.parse(data);
  } catch (err) {
    return DEFAULT_SOURCES;
  }
}

/**
 * Saves the list of sources to configuration
 */
function saveSources(sources) {
  init();
  fs.writeFileSync(CONFIG_FILE, JSON.stringify(sources, null, 2), 'utf-8');
}

/**
 * Adds a new custom source
 */
function addSource(name, url) {
  const sources = loadSources();
  const id = name.toLowerCase().replace(/[^a-z0-9]/g, '-');
  
  if (sources.some(s => s.id === id || s.url === url)) {
    throw new Error('A source with this name or URL already exists.');
  }
  
  sources.push({ id, name, url });
  saveSources(sources);
  return id;
}

/**
 * Removes an existing source
 */
function removeSource(id) {
  let sources = loadSources();
  const originalLength = sources.length;
  sources = sources.filter(s => s.id !== id);
  
  if (sources.length === originalLength) {
    throw new Error('Source not found.');
  }
  
  saveSources(sources);
  
  // Clean up cache file if it exists
  const cachePath = path.join(CACHE_DIR, `${id}.json`);
  if (fs.existsSync(cachePath)) {
    fs.unlinkSync(cachePath);
  }
}

/**
 * Fetches and updates cache for a single source
 */
async function syncSource(source) {
  const cachePath = path.join(CACHE_DIR, `${source.id}.json`);
  const response = await axios.get(source.url, {
    timeout: 15000,
    headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' }
  });
  
  // Basic validation that it's a Hydra-like structure or a raw array of repacks
  let data = response.data;
  if (!data || typeof data !== 'object') {
    throw new Error('Invalid response structure');
  }
  
  // Auto-normalize vladmandic's raw array of repacks to standard Hydra format!
  if (Array.isArray(data)) {
    data = {
      source: source.url,
      name: source.name,
      downloads: data.map(item => ({
        title: item.name,
        fileSize: item.packed || item.original || 'N/A',
        uploadDate: item.date || '',
        uris: item.magnet ? [item.magnet] : (item.link ? [item.link] : [])
      }))
    };
  }
  
  // Write normalized JSON to cache
  fs.writeFileSync(cachePath, JSON.stringify(data, null, 2), 'utf-8');
  return data.downloads ? data.downloads.length : 0;
}

/**
 * Syncs/Updates all sources in background or with a spinner
 */
async function syncAllSources(silent = false) {
  init();
  const sources = loadSources();
  const results = [];
  
  for (const src of sources) {
    let spinner = null;
    if (!silent) {
      spinner = new Spinner(`Syncing ${src.name}...`);
      spinner.start();
    }
    
    try {
      const count = await syncSource(src);
      results.push({ name: src.name, count, success: true });
      if (spinner) {
        spinner.stop(true, `Synced ${src.name} successfully (${count} entries)`);
      }
    } catch (err) {
      results.push({ name: src.name, error: err.message, success: false });
      if (spinner) {
        spinner.stop(false, `Failed to sync ${src.name}: ${err.message}`);
      }
    }
  }
  
  return results;
}

/**
 * Loads all cached items into memory for fast searching
 */
function loadCachedDownloads() {
  init();
  const allDownloads = [];
  
  if (!fs.existsSync(CACHE_DIR)) return allDownloads;
  
  const files = fs.readdirSync(CACHE_DIR);
  const sources = loadSources();
  
  for (const file of files) {
    if (!file.endsWith('.json')) continue;
    if (file === 'sources.json') continue; // Skip configuration file if it gets copied
    
    const id = path.basename(file, '.json');
    const cachePath = path.join(CACHE_DIR, file);
    
    // Find matching source name from config, fallback to capitalized filename
    const src = sources.find(s => s.id === id);
    const sourceName = src ? src.name : id.replace(/-/g, ' ').toUpperCase();
    
    try {
      const raw = fs.readFileSync(cachePath, 'utf-8');
      const data = JSON.parse(raw);
      
      if (data.downloads && Array.isArray(data.downloads)) {
        data.downloads.forEach(dl => {
          // Determine if download type is Torrent/Magnet or Direct Download
          let downloadType = 'Direct';
          if (dl.uris && dl.uris.length > 0) {
            const firstUri = dl.uris[0];
            if (firstUri.startsWith('magnet:') || firstUri.toLowerCase().includes('.torrent')) {
              downloadType = 'Torrent/Magnet';
            }
          }
          
          allDownloads.push({
            title: dl.title,
            fileSize: dl.fileSize || 'N/A',
            uploadDate: dl.uploadDate || '',
            uris: dl.uris || [],
            source: sourceName,
            sourceId: id,
            downloadType
          });
        });
      }
    } catch (err) {
      // Silently skip corrupted cache files
    }
  }
  
  return allDownloads;
}

module.exports = {
  loadSources,
  addSource,
  removeSource,
  syncAllSources,
  loadCachedDownloads,
  CACHE_DIR
};
