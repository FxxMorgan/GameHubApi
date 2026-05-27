const { execSync, exec } = require('child_process');
const pc = require('picocolors');

/**
 * Safe text truncation with ellipses
 */
function truncate(text, length) {
  if (!text) return '';
  return text.length > length ? text.substring(0, length - 3) + '...' : text;
}

/**
 * Formats date into a pleasant string
 */
function formatDate(dateStr) {
  if (!dateStr) return pc.dim('N/A');
  try {
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return pc.dim(dateStr);
    return pc.blue(d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' }));
  } catch (e) {
    return pc.dim(dateStr);
  }
}

/**
 * Formats size with colors based on its value
 */
function formatSize(sizeStr) {
  if (!sizeStr) return pc.dim('Unknown');
  const size = sizeStr.toUpperCase();
  if (size.includes('GB')) {
    const val = parseFloat(size);
    if (val > 20) return pc.red(sizeStr);
    if (val > 5) return pc.yellow(sizeStr);
    return pc.green(sizeStr);
  }
  return pc.green(sizeStr);
}

/**
 * Render a gorgeous title banner
 */
function printBanner() {
  console.clear();
  console.log(pc.bold(pc.cyan('====================================================')));
  console.log(pc.bold(pc.cyan('     🎮  GAME SEARCH CLI - HYDRALINKS AGGREGATOR   🎮')));
  console.log(pc.bold(pc.cyan('====================================================')));
  console.log(pc.dim('  Powered by hydralinks.cloud • Aggregated Repacks & DDLs'));
  console.log(pc.yellow('                     By FxxMorgan'));
  console.log();
}

/**
 * Draw a clean, beautifully aligned table in terminal
 * @param {Array<Object>} columns Definition of columns: { key, title, width }
 * @param {Array<Object>} rows Data rows
 */
function printTable(columns, rows) {
  // Draw header
  let headerLine = '';
  let dividerLine = '';
  
  columns.forEach(col => {
    const title = col.title.padEnd(col.width);
    headerLine += pc.bold(pc.magenta(title)) + '  ';
    dividerLine += pc.dim('─'.repeat(col.width)) + '  ';
  });
  
  console.log(headerLine);
  console.log(dividerLine);
  
  // Draw rows
  rows.forEach((row, idx) => {
    let rowLine = '';
    columns.forEach(col => {
      let cellVal = String(row[col.key] || '');
      
      // Apply coloring/truncating based on key type
      let formattedCell = cellVal;
      if (col.key === 'title') {
        const isMagnet = row.downloadType === 'Torrent/Magnet';
        const titleColor = isMagnet ? pc.cyan : pc.white;
        formattedCell = titleColor(truncate(cellVal, col.width));
      } else if (col.key === 'fileSize') {
        formattedCell = formatSize(cellVal).padEnd(col.width + getAnsiPadding(formatSize(cellVal), cellVal));
      } else if (col.key === 'source') {
        formattedCell = pc.yellow(truncate(cellVal, col.width)).padEnd(col.width + getAnsiPadding(pc.yellow(''), ''));
      } else if (col.key === 'uploadDate') {
        const formattedDate = formatDate(cellVal);
        formattedCell = formattedDate.padEnd(col.width + getAnsiPadding(formattedDate, cellVal));
      } else if (col.key === 'downloadType') {
        const isMagnet = cellVal === 'Torrent/Magnet';
        formattedCell = (isMagnet ? pc.cyan('🧲 Magnet') : pc.green('📥 Direct')).padEnd(col.width + getAnsiPadding(isMagnet ? pc.cyan('🧲 Magnet') : pc.green('📥 Direct'), isMagnet ? '🧲 Magnet' : '📥 Direct'));
      } else {
        formattedCell = truncate(cellVal, col.width).padEnd(col.width);
      }
      
      // Pad simple cells
      if (col.key === 'title') {
        const padSize = col.width - truncate(cellVal, col.width).length;
        rowLine += formattedCell + ' '.repeat(padSize) + '  ';
      } else if (col.key !== 'fileSize' && col.key !== 'source' && col.key !== 'uploadDate' && col.key !== 'downloadType') {
        rowLine += formattedCell + '  ';
      } else {
        rowLine += formattedCell + '  ';
      }
    });
    
    // Zebra striping style indexing
    const indexStr = pc.dim(`[${idx + 1}]`.padStart(5));
    console.log(`${indexStr} ${rowLine}`);
  });
  console.log();
}

/**
 * Calculate characters added by ANSI codes to compensate padding
 */
function getAnsiPadding(ansiStr, rawStr) {
  return ansiStr.length - rawStr.length;
}

/**
 * Copies a string to the OS clipboard (supports Windows, macOS, Linux)
 */
function copyToClipboard(text) {
  try {
    if (process.platform === 'win32') {
      // Use powershell to avoid issue with clipping special characters
      execSync(`powershell -NoProfile -Command "Set-Clipboard -Value '${text.replace(/'/g, "''")}'"`);
      return true;
    } else if (process.platform === 'darwin') {
      execSync(`echo '${text}' | pbcopy`);
      return true;
    } else {
      execSync(`echo '${text}' | xclip -sel clip`);
      return true;
    }
  } catch (err) {
    return false;
  }
}

/**
 * Opens a URL in the user's default browser
 */
function openUrl(url) {
  try {
    if (process.platform === 'win32') {
      exec(`start "" "${url}"`);
    } else if (process.platform === 'darwin') {
      exec(`open "${url}"`);
    } else {
      exec(`xdg-open "${url}"`);
    }
    return true;
  } catch (err) {
    return false;
  }
}

/**
 * Simple animated terminal spinner
 */
class Spinner {
  constructor(message) {
    this.message = message;
    this.frames = ['⠋', '⠙', '⠹', '⠸', '⠼', '⠴', '⠦', '⠧', '⠇', '⠏'];
    this.idx = 0;
    this.timer = null;
  }

  start() {
    if (process.stdout.isTTY) {
      process.stdout.write('\u001B[?25l'); // Hide cursor
      process.stdout.write(`${pc.cyan(this.frames[this.idx])} ${this.message}`);
    } else {
      console.log(`[Sync] ${this.message}`);
    }
    
    this.timer = setInterval(() => {
      this.idx = (this.idx + 1) % this.frames.length;
      if (process.stdout.isTTY) {
        process.stdout.clearLine(0);
        process.stdout.cursorTo(0);
        process.stdout.write(`${pc.cyan(this.frames[this.idx])} ${this.message}`);
      }
    }, 80);
  }

  stop(success = true, endMessage = '') {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
    if (process.stdout.isTTY) {
      process.stdout.clearLine(0);
      process.stdout.cursorTo(0);
      process.stdout.write('\u001B[?25h'); // Show cursor
    }
    if (success) {
      console.log(`${pc.green('✔')} ${endMessage || this.message}`);
    } else {
      console.log(`${pc.red('✖')} ${endMessage || this.message}`);
    }
  }

  update(newMessage) {
    this.message = newMessage;
  }
}

module.exports = {
  truncate,
  formatDate,
  formatSize,
  printBanner,
  printTable,
  copyToClipboard,
  openUrl,
  Spinner
};
