document.addEventListener('DOMContentLoaded', () => {
  
  // --- UI Elements ---
  const searchInput = document.getElementById('search-input');
  const btnClear = document.getElementById('btn-clear');
  const filterSource = document.getElementById('filter-source');
  const sortBy = document.getElementById('sort-by');
  const sortOrder = document.getElementById('sort-order');
  
  const resultsGrid = document.getElementById('results-grid');
  const resultsCountLabel = document.getElementById('results-count-label');
  const dbCountLabel = document.getElementById('db-count-label');
  const dbCachedSourcesList = document.getElementById('db-cached-sources-list');
  
  const btnSync = document.getElementById('btn-sync');
  const indicator = btnSync.previousElementSibling.querySelector('.status-indicator');
  
  const detailsModal = document.getElementById('details-modal');
  const modalClose = document.getElementById('modal-close');
  const modalGameTitle = document.getElementById('modal-game-title');
  const modalGameSource = document.getElementById('modal-game-source');
  const modalGameType = document.getElementById('modal-game-type');
  const modalGameSize = document.getElementById('modal-game-size');
  const modalGameDate = document.getElementById('modal-game-date');
  const modalLinksList = document.getElementById('modal-links-list');
  
  const toast = document.getElementById('toast');

  // --- App State ---
  let state = {
    query: '',
    source: '',
    sortBy: 'relevance',
    sortOrder: 'desc'
  };

  let searchTimeout = null;
  let syncInterval = null;

  // --- Debounced Search ---
  function triggerSearch(immediate = false) {
    if (searchTimeout) clearTimeout(searchTimeout);
    
    if (immediate) {
      fetchResults();
    } else {
      searchTimeout = setTimeout(fetchResults, 250);
    }
  }

  // --- Fetch Search Results ---
  async function fetchResults() {
    resultsGrid.innerHTML = `
      <div class="loading-state">
        <div class="spinner"></div>
        <p>Searching game databases...</p>
      </div>
    `;

    try {
      const url = new URL('/api/search', window.location.origin);
      url.searchParams.append('q', state.query);
      if (state.source) url.searchParams.append('source', state.source);
      url.searchParams.append('sortBy', state.sortBy);
      url.searchParams.append('sortOrder', state.sortOrder);
      url.searchParams.append('limit', '80');

      const response = await fetch(url);
      const data = await response.json();

      if (!data.success) throw new Error(data.error);

      renderResults(data.results, data.totalMatches);
    } catch (err) {
      resultsGrid.innerHTML = `
        <div class="error-state">
          <span class="icon">✖</span>
          <h3>Failed to Fetch Results</h3>
          <p>${err.message}</p>
        </div>
      `;
    }
  }

  // --- Render Results to Grid ---
  function renderResults(results, totalMatches) {
    if (results.length === 0) {
      resultsCountLabel.textContent = `No matches found`;
      resultsGrid.innerHTML = `
        <div class="empty-state">
          <h3>No Results Found</h3>
          <p>We couldn't find any games matching "${state.query}". Try another title!</p>
        </div>
      `;
      return;
    }

    resultsCountLabel.textContent = `${totalMatches} Game${totalMatches === 1 ? '' : 's'} Found`;
    resultsGrid.innerHTML = '';

    results.forEach(game => {
      const card = document.createElement('div');
      card.className = 'game-card card-glass';
      
      // Select size color based on size value
      let sizeClass = 'small';
      const sizeUpper = game.fileSize.toUpperCase();
      if (sizeUpper.includes('GB')) {
        const val = parseFloat(sizeUpper);
        if (val > 20) sizeClass = 'large';
        else if (val > 5) sizeClass = 'medium';
      }

      // Check download type
      const isMagnet = game.downloadType === 'Torrent/Magnet';
      const badgeTypeClass = isMagnet ? 'magnet' : 'direct';
      const badgeTypeText = isMagnet ? 'Torrent' : 'Direct';

      const formattedDate = game.uploadDate 
        ? new Date(game.uploadDate).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' })
        : 'N/A';

      card.innerHTML = `
        <div class="card-top">
          <div class="card-source-row">
            <span class="badge-source">${game.source}</span>
            <span class="badge-type ${badgeTypeClass}">${badgeTypeText}</span>
          </div>
          <h3>${escapeHtml(game.title)}</h3>
        </div>
        <div class="card-bottom">
          <span class="card-size ${sizeClass}">${game.fileSize}</span>
          <span class="card-date">${formattedDate}</span>
        </div>
      `;

      card.addEventListener('click', () => showDetails(game));
      resultsGrid.appendChild(card);
    });
  }

  // --- Show Details Modal ---
  function showDetails(game) {
    modalGameTitle.textContent = game.title;
    modalGameSource.textContent = `Aggregated from ${game.source}`;
    
    const isMagnet = game.downloadType === 'Torrent/Magnet';
    modalGameType.className = `badge ${isMagnet ? 'magnet' : 'direct'}`;
    modalGameType.textContent = isMagnet ? 'Torrent' : 'Direct';
    
    modalGameSize.textContent = game.fileSize;
    modalGameDate.textContent = game.uploadDate 
      ? new Date(game.uploadDate).toLocaleString(undefined, { year: 'numeric', month: 'long', day: 'numeric' })
      : 'N/A';

    modalLinksList.innerHTML = '';
    
    if (!game.uris || game.uris.length === 0) {
      modalLinksList.innerHTML = `<p class="subtext">No links available.</p>`;
    } else {
      game.uris.forEach((uri, idx) => {
        let displayName = uri;
        if (uri.startsWith('magnet:')) {
          const match = uri.match(/dn=([^&]+)/);
          displayName = match ? `Magnet: ${decodeURIComponent(match[1])}` : `Magnet Link [${idx + 1}]`;
        }

        const item = document.createElement('div');
        item.className = 'link-item';
        item.innerHTML = `
          <span class="link-url">${escapeHtml(displayName)}</span>
          <div class="link-actions">
            <button class="btn-mini btn-copy">Copy</button>
            <button class="btn-mini btn-open">Open</button>
          </div>
        `;

        item.querySelector('.btn-copy').addEventListener('click', () => {
          navigator.clipboard.writeText(uri);
          showToast('Link copied to clipboard!');
        });

        item.querySelector('.btn-open').addEventListener('click', () => {
          window.open(uri, '_blank');
        });

        modalLinksList.appendChild(item);
      });
    }

    detailsModal.style.display = 'flex';
  }

  // --- Close Modal ---
  modalClose.addEventListener('click', () => {
    detailsModal.style.display = 'none';
  });

  detailsModal.addEventListener('click', (e) => {
    if (e.target === detailsModal) {
      detailsModal.style.display = 'none';
    }
  });

  // --- Fetch Catalog Sources & Stats ---
  async function fetchSources() {
    try {
      const response = await fetch('/api/sources');
      const data = await response.json();

      if (!data.success) throw new Error(data.error);

      // Populate filter selector
      const originalSourceFilter = filterSource.value;
      filterSource.innerHTML = '<option value="">All Sources</option>';
      
      let totalCachedItems = 0;
      let loadedNames = [];

      data.sources.forEach(src => {
        const option = document.createElement('option');
        option.value = src.id;
        option.textContent = `${src.name} (${src.itemCount})`;
        filterSource.appendChild(option);

        totalCachedItems += src.itemCount;
        if (src.itemCount > 0) {
          loadedNames.push(src.name);
        }
      });

      // Restore filter
      filterSource.value = originalSourceFilter;

      // Update count widgets
      dbCountLabel.textContent = `${totalCachedItems.toLocaleString()} items cached`;
      dbCachedSourcesList.textContent = loadedNames.length > 0 
        ? `Loaded catalogs: ${loadedNames.join(', ')}` 
        : 'Your database cache is empty. Click sync to load game repacks!';

    } catch (err) {
      dbCountLabel.textContent = 'Error loading stats';
      console.error('Error fetching sources:', err);
    }
  }

  // --- Trigger Database Sync ---
  async function triggerSync() {
    btnSync.disabled = true;
    indicator.className = 'status-indicator syncing';
    dbCountLabel.textContent = 'Syncing...';

    try {
      const response = await fetch('/api/sync', { method: 'POST' });
      const data = await response.json();

      if (!data.success) throw new Error(data.message);

      showToast('Sync started in background.');
      pollSyncStatus();
    } catch (err) {
      showToast(`Sync failed: ${err.message}`);
      btnSync.disabled = false;
      indicator.className = 'status-indicator online';
      fetchSources();
    }
  }

  // --- Poll Background Sync Status ---
  function pollSyncStatus() {
    if (syncInterval) clearInterval(syncInterval);

    syncInterval = setInterval(async () => {
      try {
        const response = await fetch('/api/sync/status');
        const data = await response.json();

        if (data.isSyncing) {
          dbCountLabel.textContent = 'Downloading database updates...';
        } else {
          // Finished syncing!
          clearInterval(syncInterval);
          syncInterval = null;
          
          btnSync.disabled = false;
          indicator.className = 'status-indicator online';
          showToast('Catalogs synced successfully!');
          
          await fetchSources();
          fetchResults();
        }
      } catch (err) {
        clearInterval(syncInterval);
        syncInterval = null;
        btnSync.disabled = false;
        indicator.className = 'status-indicator online';
        fetchSources();
      }
    }, 2000);
  }

  // --- Helper: Escape HTML ---
  function escapeHtml(str) {
    if (!str) return '';
    return str
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }

  // --- Helper: Show Toast ---
  function showToast(message) {
    toast.textContent = message;
    toast.style.display = 'block';
    
    setTimeout(() => {
      toast.style.animation = 'none';
      setTimeout(() => {
        toast.style.display = 'none';
      }, 50);
    }, 2000);
  }

  // --- Event Listeners ---
  searchInput.addEventListener('input', (e) => {
    state.query = e.target.value;
    btnClear.style.display = state.query ? 'block' : 'none';
    triggerSearch();
  });

  btnClear.addEventListener('click', () => {
    searchInput.value = '';
    state.query = '';
    btnClear.style.display = 'none';
    searchInput.focus();
    triggerSearch(true);
  });

  filterSource.addEventListener('change', (e) => {
    state.source = e.target.value;
    triggerSearch(true);
  });

  sortBy.addEventListener('change', (e) => {
    state.sortBy = e.target.value;
    triggerSearch(true);
  });

  sortOrder.addEventListener('change', (e) => {
    state.sortOrder = e.target.value;
    triggerSearch(true);
  });

  btnSync.addEventListener('click', triggerSync);

  // --- Add Source Panel Toggle ---
  const addSourcePanel = document.getElementById('add-source-panel');
  const addSourceToggle = document.getElementById('add-source-toggle');
  const addSourceForm = document.getElementById('add-source-form');

  function toggleAddSourcePanel() {
    const expanded = addSourcePanel.classList.toggle('expanded');
    addSourceToggle.setAttribute('aria-expanded', String(expanded));
    addSourceForm.style.display = expanded ? 'block' : 'none';
    if (expanded) {
      document.getElementById('add-source-url').focus();
    }
  }

  addSourceToggle.addEventListener('click', toggleAddSourcePanel);
  addSourceToggle.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      toggleAddSourcePanel();
    }
  });

  // --- Add Source Submit ---
  const btnAddSource = document.getElementById('btn-add-source');
  const addSourceUrl = document.getElementById('add-source-url');
  const addSourceName = document.getElementById('add-source-name');
  const addSourceFeedback = document.getElementById('add-source-feedback');

  function showAddSourceFeedback(html, type) {
    addSourceFeedback.innerHTML = html;
    addSourceFeedback.className = `add-source-feedback ${type}`;
    addSourceFeedback.style.display = 'block';
  }

  async function submitAddSource() {
    const url = addSourceUrl.value.trim();
    const name = addSourceName.value.trim() || undefined;

    if (!url) {
      showAddSourceFeedback('Please enter a valid URL.', 'error');
      addSourceUrl.focus();
      return;
    }

    btnAddSource.disabled = true;
    btnAddSource.textContent = 'Adding...';
    addSourceFeedback.style.display = 'none';

    try {
      const response = await fetch('/api/add-source', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url, name })
      });

      const data = await response.json();

      if (data.success) {
        showAddSourceFeedback(
          `Source "${data.source.name}" added &mdash; ${data.source.itemCount.toLocaleString()} entries cached.`,
          'success'
        );
        addSourceUrl.value = '';
        addSourceName.value = '';
        // Refresh source filter dropdown
        fetchSources().then(() => triggerSearch(true));
      } else if (data.errorType === 'cloudflare') {
        const escapedUrl = encodeURI(url);
        showAddSourceFeedback(
          `<strong>Bot protection blocked the fetch (HTTP 403).</strong><br>
          Hydra sources at <code>hydralinks.cloud</code> block automated requests.<br><br>
          <strong>Fix:</strong> <a href="${escapedUrl}" target="_blank" rel="noopener">Open the JSON in your browser ↗</a>, save it as a file, and drop it into the <code>cache/</code> folder. It will be picked up automatically.
          ${data.hint ? `<br><span style="opacity:0.7">${data.hint}</span>` : ''}`,
          'error'
        );
      } else {
        showAddSourceFeedback(data.error || 'Failed to add source.', 'error');
      }
    } catch (err) {
      showAddSourceFeedback('Network error — is the server running?', 'error');
    } finally {
      btnAddSource.disabled = false;
      btnAddSource.textContent = 'Add Source';
    }
  }

  btnAddSource.addEventListener('click', submitAddSource);

  addSourceUrl.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') submitAddSource();
  });

  addSourceName.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') submitAddSource();
  });

  // --- Initialise Application ---
  fetchSources().then(() => {
    fetchResults();
  });
});

