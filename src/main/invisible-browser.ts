/**
 * Invisible Browser - Main Process
 * Manages the hidden Chromium instance for DOM execution
 */

import { BrowserWindow, WebContents, ipcMain } from 'electron';
import * as path from 'path';
import type { DOMNodeSnapshot, DOMSnapshot, LiveState } from '../types';

const PREVIEW_TAG_MAP: Record<string, string> = {
  html: 'building', body: 'building', main: 'building',
  section: 'room', article: 'room', div: 'room', form: 'room',
  nav: 'corridor', header: 'corridor', footer: 'corridor',
  h1: 'signboard', h2: 'signboard', h3: 'signboard', h4: 'signboard', h5: 'signboard', h6: 'signboard',
  p: 'label', li: 'label', span: 'label',
  a: 'portal', button: 'portal',
  input: 'terminal', textarea: 'terminal', select: 'terminal',
  img: 'exhibit', picture: 'exhibit', canvas: 'exhibit',
  video: 'screen', iframe: 'external'
};

const MAX_ELEMENT_PREVIEWS = 140;
const MAX_PREVIEW_EDGE = 320;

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
    await this.webContents.executeJavaScript(
      `window.domAPI.setInputValue(${JSON.stringify(elementId)}, ${JSON.stringify(value)})`
    );
  }

  async captureElementPreviews(snapshot: DOMSnapshot): Promise<Record<string, string>> {
    if (!this.webContents) return {};

    try {
      const full = await this.webContents.capturePage();
      const size = full.getSize();
      const scaleX = size.width / Math.max(snapshot.viewport.width, 1);
      const scaleY = size.height / Math.max(snapshot.viewport.height, 1);

      const targets = this.collectPreviewTargets(snapshot);
      const previews: Record<string, string> = {};

      for (const node of targets) {
        const rect = node.boundingRect;
        let x = Math.floor(rect.left * scaleX);
        let y = Math.floor(rect.top * scaleY);
        let w = Math.ceil(rect.width * scaleX);
        let h = Math.ceil(rect.height * scaleY);

        if (w < 4 || h < 4) continue;

        x = Math.max(0, Math.min(x, size.width - 1));
        y = Math.max(0, Math.min(y, size.height - 1));
        w = Math.min(w, size.width - x);
        h = Math.min(h, size.height - y);
        if (w < 4 || h < 4) continue;

        let cropped = full.crop({ x, y, width: w, height: h });
        const maxEdge = Math.max(w, h);
        if (maxEdge > MAX_PREVIEW_EDGE) {
          const ratio = MAX_PREVIEW_EDGE / maxEdge;
          cropped = cropped.resize({
            width: Math.max(1, Math.round(w * ratio)),
            height: Math.max(1, Math.round(h * ratio))
          });
        }

        previews[node.id] = cropped.toDataURL();
      }

      return previews;
    } catch (error) {
      console.error('Failed to capture element previews:', error);
      return {};
    }
  }

  private collectPreviewTargets(snapshot: DOMSnapshot): DOMNodeSnapshot[] {
    const result: DOMNodeSnapshot[] = [];

    const walk = (node: DOMNodeSnapshot, depth: number): void => {
      if (!node?.isVisible) return;
      const kind = PREVIEW_TAG_MAP[node.tagName] || 'decoration';
      const hasText = (node.textContent || '').trim().length > 0;
      const important =
        kind !== 'decoration' || hasText || node.isClickable || node.isInteractive;

      if (important) {
        const r = node.boundingRect;
        const inViewport =
          r.width >= 8 &&
          r.height >= 8 &&
          r.right > 0 &&
          r.bottom > 0 &&
          r.left < snapshot.viewport.width &&
          r.top < snapshot.viewport.height;
        if (inViewport) result.push(node);
      }

      node.children?.forEach((child) => walk(child, depth + 1));
    };

    walk(snapshot.rootNode, 0);
    return result.slice(0, MAX_ELEMENT_PREVIEWS);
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
