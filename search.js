const { loadCachedDownloads } = require('./sources');

/**
 * Parses size strings (e.g. "2.4 GB", "850 MB") into raw bytes for comparison/sorting
 */
function parseSizeToBytes(sizeStr) {
  if (!sizeStr || sizeStr === 'N/A') return 0;
  try {
    // Handle ranges like "1.2/1.4 GB" by using the larger size
    let cleanStr = sizeStr.split('/')[1] || sizeStr.split('/')[0];
    cleanStr = cleanStr.replace(/,/g, '').trim().toUpperCase();
    
    const match = cleanStr.match(/^([\d.]+)\s*([KMGT]?B|[B])?/);
    if (!match) return 0;
    
    const value = parseFloat(match[1]);
    const unit = match[2] || 'B';
    
    const multipliers = {
      'B': 1,
      'KB': 1024,
      'MB': 1024 * 1024,
      'GB': 1024 * 1024 * 1024,
      'TB': 1024 * 1024 * 1024 * 1024
    };
    
    return value * (multipliers[unit] || 1);
  } catch (e) {
    return 0;
  }
}

/**
 * Custom simple relevance scoring for ranking search results
 */
function getRelevanceScore(title, query) {
  const t = title.toLowerCase();
  const q = query.toLowerCase();
  
  if (t === q) return 100; // Exact match
  if (t.startsWith(q)) return 80; // Starts with query
  
  // Check word intersections
  const titleWords = t.split(/[^a-z0-9]+/);
  const queryWords = q.split(/[^a-z0-9]+/);
  
  let matchCount = 0;
  queryWords.forEach(qw => {
    if (qw && titleWords.includes(qw)) {
      matchCount++;
    }
  });
  
  if (matchCount > 0) {
    return 50 + (matchCount * 5);
  }
  
  if (t.includes(q)) return 30; // Substring match
  
  return 0;
}

/**
 * Searches across all cached download sources
 * @param {string} query The search string
 * @param {Object} options Sorting & filtering options
 */
function searchGames(query, options = {}) {
  const allDownloads = loadCachedDownloads();
  if (!query || query.trim() === '') {
    return allDownloads; // Return all if no query
  }
  
  const searchTerms = query.toLowerCase().trim();
  
  // Filter matches
  let matches = allDownloads.filter(item => {
    // Basic search: title includes the search string
    return item.title.toLowerCase().includes(searchTerms);
  });
  
  // Map relevance score
  matches = matches.map(item => ({
    ...item,
    _score: getRelevanceScore(item.title, searchTerms),
    _bytes: parseSizeToBytes(item.fileSize)
  }));
  
  // Remove 0-relevance items if they somehow passed (they shouldn't since we filtered with .includes)
  matches = matches.filter(item => item._score > 0);
  
  // Filter by provider if specified
  if (options.sourceId) {
    matches = matches.filter(item => item.sourceId === options.sourceId);
  }
  
  // Sort results
  const sortBy = options.sortBy || 'relevance';
  const sortOrder = options.sortOrder || 'desc';
  
  matches.sort((a, b) => {
    let comparison = 0;
    
    if (sortBy === 'relevance') {
      comparison = a._score - b._score;
    } else if (sortBy === 'size') {
      comparison = a._bytes - b._bytes;
    } else if (sortBy === 'date') {
      const dateA = a.uploadDate ? new Date(a.uploadDate).getTime() : 0;
      const dateB = b.uploadDate ? new Date(b.uploadDate).getTime() : 0;
      comparison = dateA - dateB;
    } else if (sortBy === 'title') {
      comparison = b.title.localeCompare(a.title); // Note: reverse this so ascending is easy
    }
    
    return sortOrder === 'desc' ? comparison * -1 : comparison;
  });
  
  // Clean private keys
  return matches.map(item => {
    const { _score, _bytes, ...rest } = item;
    return rest;
  });
}

module.exports = {
  searchGames,
  parseSizeToBytes
};
