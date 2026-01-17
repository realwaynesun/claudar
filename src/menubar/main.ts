import { menubar } from 'menubar';
import { app, ipcMain, nativeImage, Menu } from 'electron';
import * as path from 'path';
import * as os from 'os';
import * as chokidar from 'chokidar';
import { SessionScanner } from '../core/SessionScanner';
import { SessionLauncher } from '../core/SessionLauncher';
import { SessionInfo, SessionState } from '../types/session';
import { execFile } from 'child_process';

// Create scanner and launcher instances
const scanner = new SessionScanner();
const launcher = new SessionLauncher();

// Icon paths
const iconDir = path.join(__dirname, 'icons');

// Load tray icons from files
const normalIconPath = path.join(iconDir, 'trayTemplate.png');
const alertIconPath = path.join(iconDir, 'tray-alert.png');

// Create icons - normal icon is a template (adapts to menubar color)
const normalIcon = nativeImage.createFromPath(normalIconPath);
normalIcon.setTemplateImage(true);
const alertIcon = nativeImage.createFromPath(alertIconPath);

const mb = menubar({
  icon: normalIcon,
  index: `file://${path.join(__dirname, 'renderer', 'index.html')}`,
  browserWindow: {
    width: 320,
    height: 400,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false
    },
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true
  },
  preloadWindow: true,
  showDockIcon: false
});

let watcher: chokidar.FSWatcher | null = null;
let debounceTimer: NodeJS.Timeout | null = null;
let fallbackInterval: NodeJS.Timeout | null = null;

mb.on('ready', () => {
  console.log('Claudar menubar is ready');

  // Start watching for file changes
  startFileWatcher();

  // Fallback refresh every 10 seconds
  fallbackInterval = setInterval(() => {
    refreshSessions();
  }, 10000);

  // Initial refresh
  refreshSessions();

  // Set up context menu for right-click
  mb.tray.on('right-click', () => {
    const contextMenu = Menu.buildFromTemplate([
      { label: 'Open TUI...', click: openTUI },
      { type: 'separator' },
      { label: 'Quit', click: () => app.quit() }
    ]);
    mb.tray.popUpContextMenu(contextMenu);
  });
});

mb.on('show', () => {
  // Immediately refresh when showing
  refreshSessions();
});

function startFileWatcher(): void {
  const claudeDir = path.join(os.homedir(), '.claude');
  const watchPaths = [
    path.join(claudeDir, 'projects'),
    path.join(claudeDir, 'debug')
  ];

  watcher = chokidar.watch(watchPaths, {
    persistent: true,
    ignoreInitial: true,
    depth: 2,
    // Only watch .jsonl and .txt files
    ignored: (filePath: string) => {
      const ext = path.extname(filePath);
      if (ext && ext !== '.jsonl' && ext !== '.txt') return true;
      return false;
    },
    // Use polling with longer interval for less CPU
    usePolling: false,
    // Debounce file change events
    awaitWriteFinish: {
      stabilityThreshold: 100,
      pollInterval: 50
    }
  });

  watcher.on('change', () => {
    debouncedRefresh();
  });

  watcher.on('add', () => {
    debouncedRefresh();
  });
}

// Debounce refresh to avoid too many updates
function debouncedRefresh(): void {
  if (debounceTimer) {
    clearTimeout(debounceTimer);
  }
  debounceTimer = setTimeout(() => {
    refreshSessions();
  }, 200); // 200ms debounce
}

function refreshSessions(): void {
  try {
    const allSessions = scanner.scanSessions();

    // Filter to only active sessions (executing, streaming, waiting_input)
    const activeSessions = allSessions.filter(s =>
      s.state === SessionState.EXECUTING ||
      s.state === SessionState.STREAMING ||
      s.state === SessionState.WAITING_INPUT
    );

    // Send to renderer
    if (mb.window && !mb.window.isDestroyed()) {
      mb.window.webContents.send('sessions-update', activeSessions);
    }

    // Update tray icon based on waiting sessions
    const hasWaiting = activeSessions.some(s => s.state === SessionState.WAITING_INPUT);
    mb.tray.setImage(hasWaiting ? alertIcon : normalIcon);

    // Update tooltip
    const activeCount = activeSessions.filter(s =>
      s.state === SessionState.EXECUTING ||
      s.state === SessionState.STREAMING
    ).length;
    const waitingCount = activeSessions.filter(s => s.state === SessionState.WAITING_INPUT).length;

    let tooltip = 'Claudar';
    if (activeCount > 0 || waitingCount > 0) {
      const parts: string[] = [];
      if (activeCount > 0) parts.push(`${activeCount} active`);
      if (waitingCount > 0) parts.push(`${waitingCount} waiting`);
      tooltip = `Claudar: ${parts.join(', ')}`;
    }
    mb.tray.setToolTip(tooltip);

  } catch (error) {
    console.error('Error refreshing sessions:', error);
  }
}

// IPC handlers
ipcMain.on('open-session', (_event, session: SessionInfo) => {
  launcher.openInTerminal(session.sessionId, session.projectPath);
  mb.hideWindow();
});

ipcMain.on('open-tui', () => {
  openTUI();
  mb.hideWindow();
});

ipcMain.on('quit', () => {
  app.quit();
});

function openTUI(): void {
  const script = `
    tell application "Terminal"
      activate
      do script "claudar"
    end tell
  `;

  execFile('osascript', ['-e', script], (error) => {
    if (error) {
      console.error('Failed to open TUI:', error.message);
    }
  });
}

// Clean up on quit
app.on('will-quit', () => {
  if (watcher) {
    watcher.close();
  }
  if (debounceTimer) {
    clearTimeout(debounceTimer);
  }
  if (fallbackInterval) {
    clearInterval(fallbackInterval);
  }
});
