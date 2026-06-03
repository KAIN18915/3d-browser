/**
 * Renderer Preload Script
 * Bridges the 3D renderer with the main process IPC
 */

import { contextBridge, ipcRenderer } from 'electron';
import type { DOMElementPreviews, DOMSnapshot, LiveState, IPCChannels } from '../types';

// ============================================================================
// API exposed to the 3D renderer
// ============================================================================

interface DOM3DAPI {
  // Navigation
  loadURL: (url: string) => Promise<void>;
  goBack: () => Promise<boolean>;
  goForward: () => Promise<boolean>;
  reload: () => Promise<void>;

  // Interactions
  clickElement: (domNodeId: string) => Promise<void>;
  hoverElement: (domNodeId: string | null) => Promise<void>;
  setInputValue: (domNodeId: string, value: string) => Promise<void>;
  focusElement: (domNodeId: string) => Promise<void>;
  blurElement: (domNodeId: string) => Promise<void>;
  scrollBy: (deltaX: number, deltaY: number) => Promise<void>;
  sendKey: (key: string, code: string, modifiers: string[]) => Promise<void>;

  // State queries
  getCurrentURL: () => Promise<string>;
  getCurrentTitle: () => Promise<string>;

  // Event listeners
  onDOMSnapshot: (callback: (snapshot: DOMSnapshot) => void) => () => void;
  onDOMPreviews: (callback: (payload: DOMElementPreviews) => void) => () => void;
  onDOMMutation: (callback: (mutation: Partial<DOMSnapshot>) => void) => () => void;
  onLiveState: (callback: (state: LiveState) => void) => () => void;
  onNavigationStarted: (callback: (data: { url: string }) => void) => () => void;
  onNavigationCompleted: (callback: (data: { url: string; title: string }) => void) => () => void;
  onNavigationError: (callback: (data: { url: string; error: string }) => void) => () => void;
}

const api: DOM3DAPI = {
  // Navigation
  loadURL: (url: string) => ipcRenderer.invoke('navigation:loadURL', { url }),
  goBack: () => ipcRenderer.invoke('navigation:goBack'),
  goForward: () => ipcRenderer.invoke('navigation:goForward'),
  reload: () => ipcRenderer.invoke('navigation:reload'),

  // Interactions
  clickElement: (domNodeId: string) => ipcRenderer.invoke('interaction:click', { domNodeId }),
  hoverElement: (domNodeId: string | null) => ipcRenderer.invoke('interaction:hover', { domNodeId }),
  setInputValue: (domNodeId: string, value: string) => ipcRenderer.invoke('interaction:input', { domNodeId, value }),
  focusElement: (domNodeId: string) => ipcRenderer.invoke('interaction:focus', { domNodeId }),
  blurElement: (domNodeId: string) => ipcRenderer.invoke('interaction:blur', { domNodeId }),
  scrollBy: (deltaX: number, deltaY: number) => ipcRenderer.invoke('interaction:scroll', { deltaX, deltaY }),
  sendKey: (key: string, code: string, modifiers: string[]) => ipcRenderer.invoke('interaction:keydown', { key, code, modifiers }),

  // State queries
  getCurrentURL: () => ipcRenderer.invoke('state:getCurrentURL'),
  getCurrentTitle: () => ipcRenderer.invoke('state:getCurrentTitle'),

  // Event listeners with cleanup
  onDOMSnapshot: (callback) => {
    const handler = (_event: unknown, snapshot: DOMSnapshot) => callback(snapshot);
    ipcRenderer.on('dom:snapshot', handler);
    return () => ipcRenderer.removeListener('dom:snapshot', handler);
  },

  onDOMPreviews: (callback) => {
    const handler = (_event: unknown, payload: DOMElementPreviews) => callback(payload);
    ipcRenderer.on('dom:previews', handler);
    return () => ipcRenderer.removeListener('dom:previews', handler);
  },

  onDOMMutation: (callback) => {
    const handler = (_event: unknown, mutation: Partial<DOMSnapshot>) => callback(mutation);
    ipcRenderer.on('dom:mutation', handler);
    return () => ipcRenderer.removeListener('dom:mutation', handler);
  },

  onLiveState: (callback) => {
    const handler = (_event: unknown, state: LiveState) => callback(state);
    ipcRenderer.on('dom:liveState', handler);
    return () => ipcRenderer.removeListener('dom:liveState', handler);
  },

  onNavigationStarted: (callback) => {
    const handler = (_event: unknown, data: { url: string }) => callback(data);
    ipcRenderer.on('navigation:started', handler);
    return () => ipcRenderer.removeListener('navigation:started', handler);
  },

  onNavigationCompleted: (callback) => {
    const handler = (_event: unknown, data: { url: string; title: string }) => callback(data);
    ipcRenderer.on('navigation:completed', handler);
    return () => ipcRenderer.removeListener('navigation:completed', handler);
  },

  onNavigationError: (callback) => {
    const handler = (_event: unknown, data: { url: string; error: string }) => callback(data);
    ipcRenderer.on('navigation:error', handler);
    return () => ipcRenderer.removeListener('navigation:error', handler);
  }
};

// Expose API to renderer
contextBridge.exposeInMainWorld('electronAPI', api);

// Type declaration for TypeScript
declare global {
  interface Window {
    electronAPI: DOM3DAPI;
  }
}
