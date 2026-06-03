/**
 * Renderer Entry Point
 * Main application logic connecting DOM data to 3D world
 */

import { SceneManager } from './scene-manager';
import type { DOMSnapshot, LiveState, WorldObject } from '../types';

// ============================================================================
// DOM Elements
// ============================================================================

const elements = {
  urlBar: document.getElementById('url-bar') as HTMLInputElement,
  pageInfo: document.getElementById('page-info') as HTMLDivElement,
  btnBack: document.getElementById('btn-back') as HTMLButtonElement,
  btnForward: document.getElementById('btn-forward') as HTMLButtonElement,
  btnReload: document.getElementById('btn-reload') as HTMLButtonElement,
  sceneContainer: document.getElementById('scene-container') as HTMLDivElement,
  loadingOverlay: document.getElementById('loading-overlay') as HTMLDivElement,
  loadingText: document.getElementById('loading-text') as HTMLDivElement,
  objectCount: document.getElementById('object-count') as HTMLSpanElement,
  hoveredType: document.getElementById('hovered-type') as HTMLSpanElement,
  statusText: document.getElementById('status-text') as HTMLSpanElement,
  tooltip: document.getElementById('tooltip') as HTMLDivElement,
  tooltipTag: document.getElementById('tooltip-tag') as HTMLDivElement,
  tooltipText: document.getElementById('tooltip-text') as HTMLDivElement,
  inputPanel: document.getElementById('input-panel') as HTMLDivElement,
  inputField: document.getElementById('input-field') as HTMLInputElement,
  inputSubmit: document.getElementById('input-submit') as HTMLButtonElement
};

// ============================================================================
// App State
// ============================================================================

interface AppState {
  currentURL: string;
  currentTitle: string;
  isLoading: boolean;
  hoveredObject: WorldObject | null;
  focusedInput: WorldObject | null;
  sceneManager: SceneManager | null;
}

const state: AppState = {
  currentURL: '',
  currentTitle: '',
  isLoading: false,
  hoveredObject: null,
  focusedInput: null,
  sceneManager: null
};

// ============================================================================
// Initialization
// ============================================================================

async function initialize(): Promise<void> {
  console.log('Initializing DOM 3D World Browser...');

  // Create scene manager
  state.sceneManager = new SceneManager(elements.sceneContainer);

  // Setup interaction handlers
  state.sceneManager.setClickHandler(handleObjectClick);
  state.sceneManager.setHoverHandler(handleObjectHover);

  // Setup UI event listeners
  setupUIListeners();

  // Setup IPC event listeners
  setupIPCListeners();

  // Load initial URL
  const initialURL = elements.urlBar.value || 'https://example.com';
  loadURL(initialURL);

  updateStatus('Ready');
  console.log('Initialization complete');
}

function setupUIListeners(): void {
  // Navigation buttons
  elements.btnBack.addEventListener('click', () => {
    window.electronAPI.goBack();
  });

  elements.btnForward.addEventListener('click', () => {
    window.electronAPI.goForward();
  });

  elements.btnReload.addEventListener('click', () => {
    window.electronAPI.reload();
  });

  // URL bar
  elements.urlBar.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      let url = elements.urlBar.value.trim();
      if (!url) return;

      // Add protocol if missing
      if (!url.startsWith('http://') && !url.startsWith('https://')) {
        url = 'https://' + url;
      }

      loadURL(url);
    }
  });

  // Input panel
  elements.inputSubmit.addEventListener('click', handleInputSubmit);
  elements.inputField.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      handleInputSubmit();
    }
  });
}

function setupIPCListeners(): void {
  // DOM Snapshot
  window.electronAPI.onDOMSnapshot((snapshot: DOMSnapshot) => {
    handleDOMSnapshot(snapshot);
  });

  // Live State
  window.electronAPI.onLiveState((liveState: LiveState) => {
    handleLiveState(liveState);
  });

  // Navigation Events
  window.electronAPI.onNavigationStarted((data) => {
    state.isLoading = true;
    showLoading('Loading page...');
    updateStatus(`Loading: ${data.url}`);
  });

  window.electronAPI.onNavigationCompleted((data) => {
    state.isLoading = false;
    state.currentURL = data.url;
    state.currentTitle = data.title;

    elements.urlBar.value = data.url;
    elements.pageInfo.textContent = data.title || data.url;

    hideLoading();
    updateStatus('Page loaded');
  });

  window.electronAPI.onNavigationError((data) => {
    state.isLoading = false;
    hideLoading();
    updateStatus(`Error: ${data.error}`);
    console.error('Navigation error:', data);
  });
}

// ============================================================================
// Event Handlers
// ============================================================================

function handleDOMSnapshot(snapshot: DOMSnapshot): void {
  console.log('Received DOM snapshot:', snapshot.url, `${countNodes(snapshot.rootNode)} nodes`);

  // Update 3D scene
  state.sceneManager?.updateFromDOMSnapshot(snapshot);

  // Update object count
  elements.objectCount.textContent = countNodes(snapshot.rootNode).toString();
}

function handleLiveState(liveState: LiveState): void {
  // Update 3D scene with live state
  state.sceneManager?.updateLiveState(liveState);
}

function handleObjectClick(object: WorldObject): void {
  console.log('Clicked object:', object.type, object.domNodeId);

  const { tagName, isClickable, isInteractive } = object.metadata;

  // Handle portals (links/buttons)
  if (object.type === 'portal' && isClickable) {
    const href = object.metadata.attributes?.href as string;

    if (href) {
      // For external links, load directly
      if (href.startsWith('http')) {
        loadURL(href);
      } else {
        // Relative URL - click in the DOM
        window.electronAPI.clickElement(object.domNodeId);
      }
    } else {
      // Button or interactive element
      window.electronAPI.clickElement(object.domNodeId);
    }
    return;
  }

  // Handle terminals (form inputs)
  if (object.type === 'terminal' && isInteractive) {
    showInputPanel(object);
    window.electronAPI.focusElement(object.domNodeId);
    return;
  }

  // Handle screens (videos)
  if (object.type === 'screen') {
    // Could trigger play/pause
    window.electronAPI.clickElement(object.domNodeId);
    return;
  }

  // Default: just click
  if (isClickable) {
    window.electronAPI.clickElement(object.domNodeId);
  }
}

function handleObjectHover(object: WorldObject | null): void {
  state.hoveredObject = object;

  if (object) {
    elements.hoveredType.textContent = object.type;
    showTooltip(object);
  } else {
    elements.hoveredType.textContent = '-';
    hideTooltip();
  }
}

// ============================================================================
// Actions
// ============================================================================

async function loadURL(url: string): Promise<void> {
  elements.urlBar.value = url;
  showLoading('Loading page...');
  updateStatus(`Loading: ${url}`);

  try {
    await window.electronAPI.loadURL(url);
  } catch (error) {
    console.error('Failed to load URL:', error);
    hideLoading();
    updateStatus('Failed to load page');
  }
}

function showInputPanel(object: WorldObject): void {
  state.focusedInput = object;

  const currentValue = (object.metadata.value as string) || '';
  const placeholder = (object.metadata.attributes?.placeholder as string) || 'Type here...';

  elements.inputField.value = currentValue;
  elements.inputField.placeholder = placeholder;
  elements.inputPanel.classList.add('active');
  elements.inputField.focus();
}

function hideInputPanel(): void {
  state.focusedInput = null;
  elements.inputPanel.classList.remove('active');
}

async function handleInputSubmit(): Promise<void> {
  if (!state.focusedInput) return;

  const value = elements.inputField.value;
  await window.electronAPI.setInputValue(state.focusedInput.domNodeId, value);

  hideInputPanel();

  // Also send enter key
  await window.electronAPI.sendKey('Enter', 'Enter', []);
}

// ============================================================================
// UI Helpers
// ============================================================================

function showLoading(text: string): void {
  elements.loadingText.textContent = text;
  elements.loadingOverlay.classList.add('active');
}

function hideLoading(): void {
  elements.loadingOverlay.classList.remove('active');
}

function updateStatus(text: string): void {
  elements.statusText.textContent = text;
}

function showTooltip(object: WorldObject): void {
  const tagName = object.metadata.tagName as string;
  const text = (object.metadata.textContent as string) || '';

  elements.tooltipTag.textContent = `<${tagName}>`;
  elements.tooltipText.textContent = text.length > 100 ? text.substring(0, 100) + '...' : text;

  elements.tooltip.style.display = 'block';

  // Position tooltip near mouse
  document.addEventListener('mousemove', updateTooltipPosition);
}

function hideTooltip(): void {
  elements.tooltip.style.display = 'none';
  document.removeEventListener('mousemove', updateTooltipPosition);
}

function updateTooltipPosition(event: MouseEvent): void {
  elements.tooltip.style.left = `${event.clientX + 15}px`;
  elements.tooltip.style.top = `${event.clientY + 15}px`;
}

// ============================================================================
// Utilities
// ============================================================================

function countNodes(node: { children?: unknown[] }): number {
  let count = 1;
  if (node.children) {
    for (const child of node.children) {
      count += countNodes(child as { children?: unknown[] });
    }
  }
  return count;
}

// ============================================================================
// Start
// ============================================================================

// Initialize when DOM is ready
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initialize);
} else {
  initialize();
}
