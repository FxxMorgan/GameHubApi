const fs = require('fs');
const path = require('path');
const { program } = require('commander');
const prompts = require('prompts');
const pc = require('picocolors');
const { 
  printBanner, 
  printTable, 
  copyToClipboard, 
  openUrl, 
  Spinner 
} = require('./utils');
const { 
  loadSources, 
  addSource, 
  removeSource, 
  syncAllSources, 
  loadCachedDownloads 
} = require('./sources');
const { searchGames } = require('./search');

// Prevent interactive prompts from canceling process immediately on Ctrl+C
prompts.override({
  onCancel: () => {
    console.log('\n' + pc.yellow('👋 Operation cancelled. Back to menu!'));
    return true;
  }
});

/**
 * Ensures database is populated, otherwise triggers prompt to update
 */
async function checkDatabaseEmpty() {
  const cached = loadCachedDownloads();
  if (cached.length === 0) {
    console.log(pc.yellow('⚠️  Your local game database is currently empty!'));
    const response = await prompts({
      type: 'confirm',
      name: 'syncNow',
      message: 'Would you like to sync sources from hydralinks.cloud now?',
      initial: true
    });
    
    if (response.syncNow) {
      console.log();
      await syncAllSources(false);
      console.log();
      return true;
    }
    return false;
  }
  return true;
}

/**
 * Handle game download selection (display link, copy, or open)
 */
async function handleGameSelection(game) {
  while (true) {
    console.clear();
    printBanner();
    
    console.log(pc.bold(pc.magenta('📄 GAME DETAILS')));
    console.log(pc.dim('─'.repeat(40)));
    console.log(`${pc.bold('Title:')}       ${pc.cyan(game.title)}`);
    console.log(`${pc.bold('Source:')}      ${pc.yellow(game.source)}`);
    console.log(`${pc.bold('Size:')}        ${game.fileSize}`);
    console.log(`${pc.bold('Date:')}        ${game.uploadDate ? new Date(game.uploadDate).toLocaleDateString() : pc.dim('N/A')}`);
    console.log(`${pc.bold('Type:')}        ${game.downloadType === 'Torrent/Magnet' ? pc.cyan('🧲 Torrent/Magnet') : pc.green('📥 Direct Download')}`);
    console.log(pc.dim('─'.repeat(40)));
    console.log();
    
    if (!game.uris || game.uris.length === 0) {
      console.log(pc.red('✖ No download links available for this game.'));
      await prompts({
        type: 'text',
        name: 'pressAnyKey',
        message: 'Press Enter to return...'
      });
      break;
    }
    
    // Create list of links
    const linkChoices = game.uris.map((uri, idx) => {
      let displayName = uri;
      if (uri.startsWith('magnet:')) {
        // Extractdn from magnet link to make it shorter/cleaner
        const match = uri.match(/dn=([^&]+)/);
        displayName = match ? `Magnet: ${decodeURIComponent(match[1])}` : `Magnet Link [${idx + 1}]`;
      }
      return {
        title: pc.white(displayName.length > 60 ? displayName.substring(0, 57) + '...' : displayName),
        value: uri
      };
    });
    
    linkChoices.push({ title: pc.bold(pc.yellow('🔙 Back to search results')), value: 'back' });
    
    const choiceResponse = await prompts({
      type: 'select',
      name: 'selectedUri',
      message: 'Select a download link:',
      choices: linkChoices
    });
    
    const uri = choiceResponse.selectedUri;
    if (!uri || uri === 'back') {
      break;
    }
    
    // Selected a URI - choose action
    const actionResponse = await prompts({
      type: 'select',
      name: 'action',
      message: 'What would you like to do with this link?',
      choices: [
        { title: '📋 Copy link to clipboard', value: 'copy' },
        { title: '🌐 Open in web browser', value: 'open' },
        { title: '🔙 Back to details', value: 'back' }
      ]
    });
    
    if (actionResponse.action === 'copy') {
      const ok = copyToClipboard(uri);
      if (ok) {
        console.log(pc.green('\n✔ Link copied to clipboard successfully!'));
      } else {
        console.log(pc.red('\n✖ Failed to copy link to clipboard automatically.'));
        console.log(`${pc.dim('Link:')} ${pc.white(uri)}`);
      }
      await new Promise(r => setTimeout(r, 1500));
    } else if (actionResponse.action === 'open') {
      openUrl(uri);
      console.log(pc.green('\n🌐 Opening link in browser...'));
      await new Promise(r => setTimeout(r, 1500));
    }
  }
}

/**
 * Interactive search routine
 */
async function interactiveSearch() {
  if (!await checkDatabaseEmpty()) return;
  
  while (true) {
    console.clear();
    printBanner();
    
    const queryResponse = await prompts({
      type: 'text',
      name: 'query',
      message: '🔍 Search for a game (or press Enter to return to main menu):'
    });
    
    const query = queryResponse.query;
    if (query === undefined) break; // Ctrl+C or escape
    if (query.trim() === '') break; // Empty string
    
    const results = searchGames(query);
    
    if (results.length === 0) {
      console.log(pc.red(`\n✖ No games found matching "${query}".`));
      await prompts({
        type: 'text',
        name: 'pressAnyKey',
        message: 'Press Enter to search again...'
      });
      continue;
    }
    
    // Choose result
    const searchChoices = results.slice(0, 40).map(r => ({
      title: `[${pc.yellow(r.source)}] ${r.title} - ${pc.green(r.fileSize)} (${r.downloadType === 'Torrent/Magnet' ? 'Magnet' : 'Direct'})`,
      value: r
    }));
    
    if (results.length > 40) {
      searchChoices.push({ 
        title: pc.italic(pc.dim(`... and ${results.length - 40} more matches. Refine your search!`)), 
        value: null,
        disabled: true 
      });
    }
    
    searchChoices.push({ title: pc.bold(pc.yellow('🔙 Back to search query')), value: 'back' });
    
    const selectResponse = await prompts({
      type: 'select',
      name: 'game',
      message: `Results matching "${query}" (${results.length} found):`,
      choices: searchChoices
    });
    
    const game = selectResponse.game;
    if (!game || game === 'back') {
      continue;
    }
    
    await handleGameSelection(game);
  }
}

/**
 * Interactive source management menu
 */
async function interactiveManageSources() {
  while (true) {
    console.clear();
    printBanner();
    
    console.log(pc.bold(pc.magenta('📂 DOWNLOAD SOURCES MANAGEMENT')));
    console.log(pc.dim('─'.repeat(40)));
    
    const sources = loadSources();
    sources.forEach((s, idx) => {
      console.log(`${pc.dim(`[${idx + 1}]`)} ${pc.bold(s.name)} (ID: ${pc.yellow(s.id)})`);
      console.log(`    URL: ${pc.dim(s.url)}`);
    });
    console.log(pc.dim('─'.repeat(40)));
    console.log();
    
    const actionResponse = await prompts({
      type: 'select',
      name: 'action',
      message: 'Choose an action:',
      choices: [
        { title: '➕ Add custom JSON source feed', value: 'add' },
        { title: '❌ Remove source feed', value: 'remove' },
        { title: '🔙 Back to main menu', value: 'back' }
      ]
    });
    
    const action = actionResponse.action;
    if (!action || action === 'back') break;
    
    if (action === 'add') {
      const inputs = await prompts([
        {
          type: 'text',
          name: 'name',
          message: 'Enter source name (e.g. MyGames):',
          validate: val => val.trim().length > 0 ? true : 'Name cannot be empty'
        },
        {
          type: 'text',
          name: 'url',
          message: 'Enter source JSON URL:',
          validate: val => val.startsWith('http://') || val.startsWith('https://') ? true : 'Enter a valid HTTP/HTTPS URL'
        }
      ]);
      
      if (inputs.name && inputs.url) {
        try {
          const id = addSource(inputs.name, inputs.url);
          console.log(pc.green(`\n✔ Source "${inputs.name}" added successfully with ID "${id}"!`));
          console.log(pc.yellow('⚠️  Remember to run "Sync/Update Sources" to populate this feed.'));
        } catch (e) {
          console.log(pc.red(`\n✖ Error: ${e.message}`));
        }
        await new Promise(r => setTimeout(r, 2000));
      }
    } else if (action === 'remove') {
      const removeChoices = sources.map(s => ({
        title: `${s.name} (${s.id})`,
        value: s.id
      }));
      removeChoices.push({ title: '🔙 Cancel', value: 'cancel' });
      
      const removeResponse = await prompts({
        type: 'select',
        name: 'id',
        message: 'Select source to remove:',
        choices: removeChoices
      });
      
      const id = removeResponse.id;
      if (id && id !== 'cancel') {
        try {
          removeSource(id);
          console.log(pc.green(`\n✔ Source removed successfully.`));
        } catch (e) {
          console.log(pc.red(`\n✖ Error: ${e.message}`));
        }
        await new Promise(r => setTimeout(r, 1500));
      }
    }
  }
}

/**
 * Main Interactive Menu Entry
 */
async function runInteractiveMenu() {
  while (true) {
    console.clear();
    printBanner();
    
    // Display total cached items count
    const cachedCount = loadCachedDownloads().length;
    console.log(`${pc.bold('Status:')} Database loaded with ${pc.green(cachedCount)} total items.\n`);
    
    const choice = await prompts({
      type: 'select',
      name: 'action',
      message: 'Choose an option:',
      choices: [
        { title: '🔍 Search Games Catalog', value: 'search' },
        { title: '🔄 Sync/Update Sources Cache', value: 'sync' },
        { title: '📂 Manage Download Sources', value: 'sources' },
        { title: '🚪 Exit', value: 'exit' }
      ]
    });
    
    const action = choice.action;
    if (!action || action === 'exit') {
      console.log(pc.cyan('\n👋 Thanks for using Game Search CLI. Keep gaming!'));
      process.exit(0);
    }
    
    if (action === 'search') {
      await interactiveSearch();
    } else if (action === 'sync') {
      console.clear();
      printBanner();
      console.log(pc.bold(pc.magenta('🔄 DATABASE SYNCHRONIZATION')));
      console.log(pc.dim('─'.repeat(40)));
      await syncAllSources(false);
      console.log(pc.dim('─'.repeat(40)));
      console.log(pc.green('✔ Done synching all databases!'));
      await prompts({
        type: 'text',
        name: 'pressAnyKey',
        message: 'Press Enter to continue...'
      });
    } else if (action === 'sources') {
      await interactiveManageSources();
    }
  }
}

/**
 * Direct Command Line parsing
 */
function setupCommandLine() {
  program
    .name('game-cli')
    .description('A fast CLI search engine for Hydra Launcher game resources')
    .version('1.0.0');

  // Direct search command
  program
    .command('search <title>')
    .description('Search game in cached feeds')
    .option('-s, --source <id>', 'Filter by source ID')
    .option('--sort <relevance|size|date|title>', 'Sort by field', 'relevance')
    .option('--order <asc|desc>', 'Sort order', 'desc')
    .option('-l, --limit <number>', 'Limit result count', 15)
    .action((title, cmdObj) => {
      const results = searchGames(title, {
        sourceId: cmdObj.source,
        sortBy: cmdObj.sort,
        sortOrder: cmdObj.order
      });
      
      if (results.length === 0) {
        console.log(pc.red(`No games found matching "${title}".`));
        return;
      }
      
      const limit = parseInt(cmdObj.limit);
      const printResults = results.slice(0, limit);
      
      printBanner();
      console.log(pc.bold(pc.magenta(`Search Results for "${title}" (${printResults.length} of ${results.length} shown):`)));
      console.log();
      
      // Render as a clean, colorized terminal table
      const cols = [
        { key: 'title', title: 'Game Title', width: 45 },
        { key: 'fileSize', title: 'Size', width: 10 },
        { key: 'downloadType', title: 'Type', width: 14 },
        { key: 'source', title: 'Source', width: 15 },
        { key: 'uploadDate', title: 'Date', width: 12 }
      ];
      
      printTable(cols, printResults);
      
      if (results.length > limit) {
        console.log(pc.dim(`  ... and ${results.length - limit} more matches. Run with '--limit ${results.length}' to show all.`));
      }
    });

  // Direct update command
  program
    .command('update')
    .description('Sync and refresh local databases from hydralinks.cloud')
    .action(async () => {
      printBanner();
      console.log(pc.bold(pc.magenta('Syncing databases in background...')));
      console.log();
      await syncAllSources(false);
      console.log();
      console.log(pc.green('✔ All sources successfully updated and cached!'));
    });

  // Direct list sources command
  program
    .command('sources')
    .description('List configured download source feeds')
    .action(() => {
      printBanner();
      console.log(pc.bold(pc.magenta('Configured Download Sources:')));
      console.log();
      const sources = loadSources();
      sources.forEach(s => {
        console.log(` • ${pc.bold(s.name)} (ID: ${pc.yellow(s.id)})`);
        console.log(`   URL: ${pc.dim(s.url)}`);
        
        // check cached count
        const cachePath = path.join(__dirname, 'cache', `${s.id}.json`);
        let countStr = pc.red('Not Cached (run update)');
        if (fs.existsSync(cachePath)) {
          try {
            const raw = fs.readFileSync(cachePath, 'utf-8');
            const data = JSON.parse(raw);
            if (data.downloads && Array.isArray(data.downloads)) {
              countStr = pc.green(`${data.downloads.length} entries cached`);
            }
          } catch (e) {
            countStr = pc.red('Cache Corrupted');
          }
        }
        console.log(`   Status: ${countStr}\n`);
      });
    });

  // Direct add source command
  program
    .command('add-source <name> <url>')
    .description('Add a custom game source JSON feed')
    .action((name, url) => {
      try {
        const id = addSource(name, url);
        console.log(pc.green(`✔ Successfully added source "${name}" with ID "${id}"!`));
        console.log(pc.yellow('⚠️  Run "node cli.js update" to download and cache its entries.'));
      } catch (e) {
        console.log(pc.red(`✖ Error adding source: ${e.message}`));
      }
    });

  // Direct remove source command
  program
    .command('remove-source <id>')
    .description('Remove a game source JSON feed')
    .action((id) => {
      try {
        removeSource(id);
        console.log(pc.green(`✔ Successfully removed source "${id}" and cleaned cache.`));
      } catch (e) {
        console.log(pc.red(`✖ Error: ${e.message}`));
      }
    });

  // Parse arguments
  program.parse(process.argv);
}

// Start Main Logic
if (process.argv.length <= 2) {
  // Run interactive menu if no arguments are provided
  runInteractiveMenu().catch(err => {
    console.error(pc.red('Fatal Error in interactive mode:'), err);
  });
} else {
  // Parse command line arguments directly
  setupCommandLine();
}
