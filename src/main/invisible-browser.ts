/**
 * Invisible Browser - Main Process
 * Manages the hidden Chromium instance for DOM execution
 */

import { BrowserWindow, WebContents, ipcMain, IpcMainInvokeEvent } from 'electron';
import * as path from 'path';
import type { DOMSnapshot, LiveState } from '../types';

interface InvisibleBrowserOptions {
  width?: number;
  height?: number;
  userAgent?: string;
}

interface NavigationCallbacks {
  onStarted?: (url: string) => void;
  onCompleted?: (url: string, title: string) => void;
  onError?: (url: string, error: string) => void;
}

export class InvisibleBrowser {
  private window: BrowserWindow | null = null;
  private webContents: WebContents | null = null;
  private callbacks: NavigationCallbacks = {};
  private isLoading: boolean = false;
  private snapshotCache: DOMSnapshot | null = null;
  private liveStateCache: LiveState | null = null;

  constructor(private options: InvisibleBrowserOptions = {}) {}

  async initialize(): Promise<void> {
    const width = this.options.width || 1920;
    const height = this.options.height || 1080;

    this.window = new BrowserWindow({
      width,
      height,
      show: false, // Invisible window
      webPreferences: {
        offscreen: true, // Enable offscreen rendering
        contextIsolation: true,
        preload: path.join(__dirname, '..', 'main', 'dom-extractor.js'),
        nodeIntegration: false,
        sandbox: true
      }
    });

    this.webContents = this.window.webContents;

    // Set up event handlers
    this.setupEventHandlers();

    // Set custom user agent if provided
    if (this.options.userAgent) {
      this.webContents.setUserAgent(this.options.userAgent);
    }

    // Disable unnecessary features for performance
    this.webContents.setAudioMuted(true);
  }

  private setupEventHandlers(): void {
    if (!this.webContents) return;

    // Navigation events
    this.webContents.on('did-start-loading', () => {
      this.isLoading = true;
      const url = this.webContents?.getURL() || '';
      this.callbacks.onStarted?.(url);
    });

    this.webContents.on('did-finish-load', () => {
      this.isLoading = false;
      const url = this.webContents?.getURL() || '';
      const title = this.webContents?.getTitle() || '';
      this.callbacks.onCompleted?.(url, title);
    });

    this.webContents.on('did-fail-load', (_event, errorCode, errorDescription) => {
      this.isLoading = false;
      const url = this.webContents?.getURL() || '';
      this.callbacks.onError?.(url, `${errorDescription} (${errorCode})`);
    });

    // Handle new windows (target="_blank")
    this.webContents.setWindowOpenHandler(({ url }) => {
      // Load new URL in the same invisible browser
      this.loadURL(url);
      return { action: 'deny' };
    });

    // IPC handlers from preload
    ipcMain.on('dom:mutations-detected', () => {
      // Trigger snapshot refresh on mutations
      this.refreshSnapshot();
    });

    ipcMain.on('interaction:hover-element', (_event, data) => {
      // Handle hover events
      if (this.liveStateCache) {
        this.liveStateCache.hoveredElementId = data.elementId;
      }
    });
  }

  setCallbacks(callbacks: NavigationCallbacks): void {
    this.callbacks = callbacks;
  }

  async loadURL(url: string): Promise<void> {
    if (!this.webContents) {
      throw new Error('Browser not initialized');
    }

    try {
      await this.webContents.loadURL(url, {
        userAgent: this.options.userAgent
      });
    } catch (error) {
      console.error('Failed to load URL:', error);
      throw error;
    }
  }

  async goBack(): Promise<boolean> {
    if (!this.webContents) return false;
    const nav = this.webContents.navigationHistory as any;
    if (nav && typeof nav.canGoBack === 'function' && !nav.canGoBack()) {
      return false;
    }
    if (nav && typeof nav.goBack === 'function') {
      nav.goBack();
    } else {
      (this.webContents as any).goBack?.();
    }
    return true;
  }

  async goForward(): Promise<boolean> {
    if (!this.webContents) return false;
    const nav = this.webContents.navigationHistory as any;
    if (nav && typeof nav.canGoForward === 'function' && !nav.canGoForward()) {
      return false;
    }
    if (nav && typeof nav.goForward === 'function') {
      nav.goForward();
    } else {
      (this.webContents as any).goForward?.();
    }
    return true;
  }

  async reload(): Promise<void> {
    if (!this.webContents) return;
    this.webContents.reload();
  }

  async getDOMSnapshot(): Promise<DOMSnapshot | null> {
    if (!this.webContents) return null;

    try {
      // Execute the snapshot creation in the renderer
      const snapshot = await this.webContents.executeJavaScript(`
        window.domAPI.createSnapshot()
      `);

      this.snapshotCache = snapshot as DOMSnapshot;
      return this.snapshotCache;
    } catch (error) {
      console.error('Failed to get DOM snapshot:', error);
      return null;
    }
  }

  async getLiveState(): Promise<LiveState | null> {
    if (!this.webContents) return null;

    try {
      const liveState = await this.webContents.executeJavaScript(`
        window.domAPI.getLiveState()
      `);

      this.liveStateCache = liveState as LiveState;
      return this.liveStateCache;
    } catch (error) {
      console.error('Failed to get live state:', error);
      return null;
    }
  }

  private async refreshSnapshot(): Promise<void> {
    // Debounced snapshot refresh
    if (this.isLoading) return;

    // Clear cache to force refresh on next get
    this.snapshotCache = null;
  }

  async startMutationObserver(): Promise<void> {
    if (!this.webContents) return;
    await this.webContents.executeJavaScript(`
      window.domAPI.startObserving()
    `);
  }

  async stopMutationObserver(): Promise<void> {
    if (!this.webContents) return;
    await this.webContents.executeJavaScript(`
      window.domAPI.stopObserving()
    `);
  }

  // Interaction methods
  async clickElement(elementId: string): Promise<void> {
    if (!this.webContents) return;
    await this.webContents.executeJavaScript(`
      window.domAPI.clickElement('${elementId}')
    `);
  }

  async focusElement(elementId: string): Promise<void> {
    if (!this.webContents) return;
    await this.webContents.executeJavaScript(`
      window.domAPI.focusElement('${elementId}')
    `);
  }

  async blurElement(elementId: string): Promise<void> {
    if (!this.webContents) return;
    await this.webContents.executeJavaScript(`
      window.domAPI.blurElement('${elementId}')
    `);
  }

  async setInputValue(elementId: string, value: string): Promise<void> {
    if (!this.webContents) return;
    // Escape single quotes in value
    const escapedValue = value.replace(/'/g, "\\'");
    await this.webContents.executeJavaScript(`
      window.domAPI.setInputValue('${elementId}', '${escapedValue}')
    `);
  }

  async scrollBy(deltaX: number, deltaY: number): Promise<void> {
    if (!this.webContents) return;
    await this.webContents.executeJavaScript(`
      window.domAPI.scrollBy(${deltaX}, ${deltaY})
    `);
  }

  async sendKey(key: string, code: string, modifiers: string[]): Promise<void> {
    if (!this.webContents) return;
    const modifiersStr = JSON.stringify(modifiers);
    await this.webContents.executeJavaScript(`
      window.domAPI.sendKey('${key}', '${code}', ${modifiersStr})
    `);
  }

  getCurrentURL(): string {
    return this.webContents?.getURL() || '';
  }

  getCurrentTitle(): string {
    return this.webContents?.getTitle() || '';
  }

  isReady(): boolean {
    return this.webContents !== null && !this.isLoading;
  }

  destroy(): void {
    this.stopMutationObserver();
    this.window?.destroy();
    this.window = null;
    this.webContents = null;
  }
}
