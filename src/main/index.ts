/**
 * Main Process Entry Point
 * Coordinates the invisible browser and the 3D renderer
 */

import { app, BrowserWindow, ipcMain } from 'electron';
import * as path from 'path';
import { InvisibleBrowser } from './invisible-browser';
import type { DOMSnapshot, LiveState } from '../types';

// ============================================================================
// Global State
// ============================================================================

let mainWindow: BrowserWindow | null = null;
let invisibleBrowser: InvisibleBrowser | null = null;
let snapshotUpdateInterval: NodeJS.Timeout | null = null;

const DEFAULT_URL = 'https://example.com';

// ============================================================================
// Window Creation
// ============================================================================

function createMainWindow(): BrowserWindow {
  const window = new BrowserWindow({
    width: 1600,
    height: 1000,
    title: 'DOM 3D World Browser',
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      preload: path.join(__dirname, '..', 'renderer', 'preload.js'),
      webSecurity: false // Allow loading local resources
    }
  });

  // Load the 3D renderer
  const rendererPath = path.join(__dirname, '..', 'renderer', 'index.html');
  window.loadFile(rendererPath);

  window.on('closed', () => {
    if (mainWindow === window) {
      mainWindow = null;
    }
    stopPeriodicUpdates();
  });

  // Open DevTools in development
  if (process.argv.includes('--dev')) {
    window.webContents.openDevTools();
  }

  return window;
}

// ============================================================================
// Invisible Browser Setup
// ============================================================================

async function setupInvisibleBrowser(): Promise<void> {
  invisibleBrowser = new InvisibleBrowser({
    width: 1920,
    height: 1080,
    userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36'
  });

  await invisibleBrowser.initialize();

  // Set up navigation callbacks
  invisibleBrowser.setCallbacks({
    onStarted: (url) => {
      console.log('Navigation started:', url);
      mainWindow?.webContents.send('navigation:started', { url });
    },
    onCompleted: async (url, title) => {
      console.log('Navigation completed:', url, title);
      mainWindow?.webContents.send('navigation:completed', { url, title });

      // Start mutation observer and send initial snapshot
      await invisibleBrowser?.startMutationObserver();
      await sendDOMSnapshot();
    },
    onError: (url, error) => {
      console.error('Navigation error:', url, error);
      mainWindow?.webContents.send('navigation:error', { url, error });
    }
  });

  // Load initial URL
  await invisibleBrowser.loadURL(DEFAULT_URL);
}

// ============================================================================
// Snapshot & State Management
// ============================================================================

let previewRefreshTimer: NodeJS.Timeout | null = null;

async function sendDOMSnapshot(): Promise<void> {
  if (!invisibleBrowser || !mainWindow) return;
  if (mainWindow.isDestroyed() || mainWindow.webContents.isDestroyed()) return;

  try {
    const snapshot = await invisibleBrowser.getDOMSnapshot();
    if (!snapshot || mainWindow.isDestroyed() || mainWindow.webContents.isDestroyed()) return;

    mainWindow.webContents.send('dom:snapshot', snapshot);
    await sendElementPreviews(snapshot);
  } catch (error) {
    console.error('Failed to send DOM snapshot:', error);
  }
}

async function sendElementPreviews(snapshot: DOMSnapshot): Promise<void> {
  if (!invisibleBrowser || !mainWindow) return;
  if (mainWindow.isDestroyed() || mainWindow.webContents.isDestroyed()) return;

  try {
    const previews = await invisibleBrowser.captureElementPreviews(snapshot);
    if (mainWindow.isDestroyed() || mainWindow.webContents.isDestroyed()) return;

    mainWindow.webContents.send('dom:previews', {
      url: snapshot.url,
      timestamp: Date.now(),
      previews
    });
  } catch (error) {
    console.error('Failed to send element previews:', error);
  }
}

function schedulePreviewRefresh(): void {
  if (previewRefreshTimer) clearTimeout(previewRefreshTimer);
  previewRefreshTimer = setTimeout(async () => {
    previewRefreshTimer = null;
    if (!invisibleBrowser?.isReady()) return;
    const snapshot = await invisibleBrowser.getDOMSnapshot();
    if (snapshot) await sendElementPreviews(snapshot);
  }, 450);
}

async function sendLiveState(): Promise<void> {
  if (!invisibleBrowser || !mainWindow) return;
  if (mainWindow.isDestroyed() || mainWindow.webContents.isDestroyed()) {
    stopPeriodicUpdates();
    return;
  }

  try {
    const liveState = await invisibleBrowser.getLiveState();
    if (liveState && mainWindow && !mainWindow.isDestroyed() && !mainWindow.webContents.isDestroyed()) {
      mainWindow.webContents.send('dom:liveState', liveState);
    }
  } catch (error) {
    console.error('Failed to send live state:', error);
  }
}

function startPeriodicUpdates(): void {
  // Send live state updates every 100ms for smooth interaction
  snapshotUpdateInterval = setInterval(async () => {
    if (invisibleBrowser?.isReady()) {
      await sendLiveState();
    }
  }, 100);
}

function stopPeriodicUpdates(): void {
  if (snapshotUpdateInterval) {
    clearInterval(snapshotUpdateInterval);
    snapshotUpdateInterval = null;
  }
}

// ============================================================================
// IPC Handlers (Renderer -> Main)
// ============================================================================

function setupIPCHandlers(): void {
  // Navigation
  ipcMain.handle('navigation:loadURL', async (_event, { url }: { url: string }) => {
    if (!invisibleBrowser) return;
    try {
      await invisibleBrowser.loadURL(url);
    } catch (error) {
      console.error('Failed to load URL:', error);
    }
  });

  ipcMain.handle('navigation:goBack', async () => {
    if (!invisibleBrowser) return false;
    return invisibleBrowser.goBack();
  });

  ipcMain.handle('navigation:goForward', async () => {
    if (!invisibleBrowser) return false;
    return invisibleBrowser.goForward();
  });

  ipcMain.handle('navigation:reload', async () => {
    if (!invisibleBrowser) return;
    await invisibleBrowser.reload();
  });

  // Interactions
  ipcMain.handle('interaction:click', async (_event, { domNodeId }: { domNodeId: string }) => {
    if (!invisibleBrowser) return;
    await invisibleBrowser.clickElement(domNodeId);
    // Refresh snapshot after interaction
    setTimeout(() => sendDOMSnapshot(), 500);
  });

  ipcMain.handle('interaction:hover', async (_event, { domNodeId }: { domNodeId: string | null }) => {
    // Hover tracking is handled in preload, but we can use this for 3D hover effects
    console.log('Hover:', domNodeId);
  });

  ipcMain.handle('interaction:input', async (_event, { domNodeId, value }: { domNodeId: string; value: string }) => {
    if (!invisibleBrowser) return;
    await invisibleBrowser.setInputValue(domNodeId, value);
    schedulePreviewRefresh();
  });

  ipcMain.handle('interaction:focus', async (_event, { domNodeId }: { domNodeId: string }) => {
    if (!invisibleBrowser) return;
    await invisibleBrowser.focusElement(domNodeId);
  });

  ipcMain.handle('interaction:blur', async (_event, { domNodeId }: { domNodeId: string }) => {
    if (!invisibleBrowser) return;
    await invisibleBrowser.blurElement(domNodeId);
  });

  ipcMain.handle('interaction:scroll', async (_event, { deltaX, deltaY }: { deltaX: number; deltaY: number }) => {
    if (!invisibleBrowser) return;
    await invisibleBrowser.scrollBy(deltaX, deltaY);
    // Refresh snapshot after scroll
    setTimeout(() => sendDOMSnapshot(), 300);
  });

  ipcMain.handle('interaction:keydown', async (_event, { key, code, modifiers }: { key: string; code: string; modifiers: string[] }) => {
    if (!invisibleBrowser) return;
    await invisibleBrowser.sendKey(key, code, modifiers);
  });

  ipcMain.handle('interaction:keyup', async (_event, { key, code, modifiers }: { key: string; code: string; modifiers: string[] }) => {
    if (!invisibleBrowser) return;
    await invisibleBrowser.sendKey(key, code, modifiers);
  });

  // State queries
  ipcMain.handle('state:getCurrentURL', () => {
    return invisibleBrowser?.getCurrentURL() || '';
  });

  ipcMain.handle('state:getCurrentTitle', () => {
    return invisibleBrowser?.getCurrentTitle() || '';
  });
}

// ============================================================================
// App Lifecycle
// ============================================================================

app.whenReady().then(async () => {
  console.log('DOM 3D World Browser starting...');

  // Create main window
  mainWindow = createMainWindow();

  // Setup IPC handlers
  setupIPCHandlers();

  // Initialize invisible browser
  await setupInvisibleBrowser();

  // Start periodic updates
  startPeriodicUpdates();

  console.log('Initialization complete');
});

app.on('window-all-closed', () => {
  stopPeriodicUpdates();
  invisibleBrowser?.destroy();
  invisibleBrowser = null;

  if (process.platform !== 'darwin') {
    app.quit();
  }
});

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) {
    mainWindow = createMainWindow();
  }
});

app.on('before-quit', () => {
  stopPeriodicUpdates();
  invisibleBrowser?.destroy();
});
