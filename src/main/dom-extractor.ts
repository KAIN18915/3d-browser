/**
 * DOM Extractor - Preload Script
 * Runs in the invisible Chromium webContents to extract DOM information
 */

import { contextBridge, ipcRenderer } from 'electron';
import type {
  DOMSnapshot,
  DOMNodeSnapshot,
  ComputedStyleSnapshot,
  DOMRectSnapshot,
  LiveState,
  FormState,
  SelectionState
} from '../types';

// ============================================================================
// DOM Snapshot Extraction
// ============================================================================

const EXCLUDED_TAGS = new Set(['script', 'style', 'link', 'meta', 'noscript']);
const INTERACTIVE_TAGS = new Set(['a', 'button', 'input', 'textarea', 'select', 'details', 'summary']);
const CLICKABLE_ROLES = new Set(['button', 'link', 'checkbox', 'radio', 'tab', 'menuitem']);

function isElementVisible(element: Element): boolean {
  const rect = element.getBoundingClientRect();
  const style = window.getComputedStyle(element);

  // Check if element has size
  if (rect.width === 0 || rect.height === 0) return false;

  // Check CSS visibility
  if (style.display === 'none') return false;
  if (style.visibility === 'hidden' || style.visibility === 'collapse') return false;
  if (parseFloat(style.opacity) === 0) return false;

  // Check if element is within viewport (with some buffer)
  const buffer = 100;
  if (rect.bottom < -buffer || rect.top > window.innerHeight + buffer) return false;
  if (rect.right < -buffer || rect.left > window.innerWidth + buffer) return false;

  return true;
}

function isElementClickable(element: Element): boolean {
  const tagName = element.tagName.toLowerCase();

  // Check tag name
  if (INTERACTIVE_TAGS.has(tagName)) return true;

  // Check role attribute
  const role = element.getAttribute('role');
  if (role && CLICKABLE_ROLES.has(role)) return true;

  // Check for onclick handler or event listeners
  if ((element as HTMLElement).onclick) return true;

  // Check for common clickable patterns
  const style = window.getComputedStyle(element);
  if (style.cursor === 'pointer') return true;

  return false;
}

function isElementInteractive(element: Element): boolean {
  const tagName = element.tagName.toLowerCase();
  const interactiveTags = new Set(['input', 'textarea', 'select', 'button', 'a']);

  if (interactiveTags.has(tagName)) return true;

  const editable = element.getAttribute('contenteditable');
  if (editable === 'true' || editable === '') return true;

  return false;
}

function extractComputedStyle(element: Element): ComputedStyleSnapshot {
  const style = window.getComputedStyle(element);

  return {
    display: style.display,
    visibility: style.visibility,
    opacity: style.opacity,
    position: style.position,
    zIndex: style.zIndex,
    backgroundColor: style.backgroundColor,
    color: style.color,
    fontSize: style.fontSize,
    fontFamily: style.fontFamily,
    fontWeight: style.fontWeight,
    width: style.width,
    height: style.height,
    margin: style.margin,
    padding: style.padding,
    border: style.border,
    flexDirection: style.flexDirection,
    justifyContent: style.justifyContent,
    alignItems: style.alignItems,
    gap: style.gap
  };
}

function extractBoundingRect(element: Element): DOMRectSnapshot {
  const rect = element.getBoundingClientRect();
  return {
    x: rect.x,
    y: rect.y,
    width: rect.width,
    height: rect.height,
    top: rect.top,
    right: rect.right,
    bottom: rect.bottom,
    left: rect.left
  };
}

function getOrCreateNodeId(element: Element): string {
  const htmlElement = element as HTMLElement;
  const existing = htmlElement.dataset?.dom3dId;
  if (existing) return existing;

  const id = `node_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
  htmlElement.dataset.dom3dId = id;
  return id;
}

function extractDOMNode(
  element: Element,
  depth: number = 0,
  parentId: string | null = null
): DOMNodeSnapshot | null {
  // Skip excluded tags
  const tagName = element.tagName.toLowerCase();
  if (EXCLUDED_TAGS.has(tagName)) return null;

  // Skip very deep nesting
  if (depth > 20) return null;

  const id = getOrCreateNodeId(element);
  const isVisible = isElementVisible(element);

  // Extract children recursively
  const children: DOMNodeSnapshot[] = [];
  for (const child of element.children) {
    const childSnapshot = extractDOMNode(child, depth + 1, id);
    if (childSnapshot) {
      children.push(childSnapshot);
    }
  }

  return {
    id,
    tagName,
    className: element.className || '',
    textContent: isVisible ? element.textContent?.substring(0, 500) || null : null,
    attributes: extractAttributes(element),
    computedStyle: extractComputedStyle(element),
    boundingRect: extractBoundingRect(element),
    isVisible,
    isClickable: isElementClickable(element),
    isInteractive: isElementInteractive(element),
    children,
    parentId
  };
}

function extractAttributes(element: Element): Record<string, string> {
  const attrs: Record<string, string> = {};
  for (const attr of element.attributes) {
    // Only include relevant attributes
    if (isRelevantAttribute(attr.name)) {
      attrs[attr.name] = attr.value;
    }
  }
  return attrs;
}

function isRelevantAttribute(name: string): boolean {
  const relevant = new Set([
    'id', 'class', 'href', 'src', 'alt', 'title', 'type', 'name',
    'value', 'placeholder', 'target', 'rel', 'role', 'aria-label',
    'aria-labelledby', 'contenteditable', 'disabled', 'checked',
    'selected', 'width', 'height', 'poster', 'controls', 'autoplay',
    'loop', 'muted', 'preload'
  ]);
  return relevant.has(name.toLowerCase());
}

// ============================================================================
// Snapshot Creation
// ============================================================================

function createDOMSnapshot(): DOMSnapshot {
  const rootElement = document.documentElement;
  const rootNode = extractDOMNode(rootElement);

  if (!rootNode) {
    throw new Error('Failed to extract DOM root');
  }

  return {
    url: window.location.href,
    title: document.title,
    viewport: {
      width: window.innerWidth,
      height: window.innerHeight,
      devicePixelRatio: window.devicePixelRatio
    },
    rootNode,
    timestamp: Date.now()
  };
}

// ============================================================================
// Live State Extraction
// ============================================================================

function extractFormState(): FormState[] {
  const forms: FormState[] = [];
  const formElements = document.querySelectorAll('input, textarea, select, [contenteditable="true"]');

  for (const el of formElements) {
    const htmlEl = el as HTMLElement;
    const tagName = htmlEl.tagName.toLowerCase();

    let value = '';
    let checked: boolean | undefined;
    let selectedIndex: number | undefined;

    if (tagName === 'input') {
      const input = htmlEl as HTMLInputElement;
      value = input.value;
      if (input.type === 'checkbox' || input.type === 'radio') {
        checked = input.checked;
      }
    } else if (tagName === 'textarea') {
      value = (htmlEl as HTMLTextAreaElement).value;
    } else if (tagName === 'select') {
      const select = htmlEl as HTMLSelectElement;
      value = select.value;
      selectedIndex = select.selectedIndex;
    } else if (htmlEl.getAttribute('contenteditable')) {
      value = htmlEl.textContent || '';
    }

    forms.push({
      nodeId: el.id || '',
      tagName,
      type: (htmlEl as HTMLInputElement).type,
      value,
      checked,
      selectedIndex,
      isFocused: document.activeElement === el
    });
  }

  return forms;
}

function extractSelectionState(): SelectionState | null {
  const selection = window.getSelection();
  if (!selection || selection.isCollapsed || selection.rangeCount === 0) {
    return null;
  }

  const range = selection.getRangeAt(0);
  const startNode = range.startContainer.parentElement;
  const endNode = range.endContainer.parentElement;

  return {
    text: selection.toString(),
    startNodeId: startNode?.id || null,
    endNodeId: endNode?.id || null,
    startOffset: range.startOffset,
    endOffset: range.endOffset
  };
}

function createLiveState(): LiveState {
  return {
    scrollPosition: {
      x: window.scrollX,
      y: window.scrollY
    },
    forms: extractFormState(),
    selection: extractSelectionState(),
    hoveredElementId: null, // Will be updated by mouse tracking
    focusedElementId: document.activeElement?.id || null
  };
}

// ============================================================================
// Mutation Observer
// ============================================================================

let mutationObserver: MutationObserver | null = null;

function startMutationObserver(): void {
  if (mutationObserver) return;

  mutationObserver = new MutationObserver((mutations) => {
    // Debounce and batch mutations
    const hasSignificantChanges = mutations.some(m => {
      // Ignore attribute-only changes for non-visible attributes
      if (m.type === 'attributes') {
        const attr = m.attributeName;
        return attr === 'style' || attr === 'class' || attr === 'hidden';
      }
      return true;
    });

    if (hasSignificantChanges) {
      ipcRenderer.send('dom:mutations-detected');
    }
  });

  mutationObserver.observe(document.body, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ['style', 'class', 'hidden', 'disabled', 'checked'],
    characterData: true
  });
}

function stopMutationObserver(): void {
  mutationObserver?.disconnect();
  mutationObserver = null;
}

// ============================================================================
// Event Tracking
// ============================================================================

let lastHoveredElement: Element | null = null;

document.addEventListener('mousemove', (e) => {
  const element = document.elementFromPoint(e.clientX, e.clientY);
  if (element !== lastHoveredElement) {
    lastHoveredElement = element;
    ipcRenderer.send('interaction:hover-element', {
      elementId: element?.id || null,
      tagName: element?.tagName || null
    });
  }
});

// ============================================================================
// IPC API Exposure
// ============================================================================

const domAPI = {
  // Create full DOM snapshot
  createSnapshot: (): DOMSnapshot => createDOMSnapshot(),

  // Get live state (forms, selection, scroll)
  getLiveState: (): LiveState => createLiveState(),

  // Start/stop mutation observation
  startObserving: (): void => startMutationObserver(),
  stopObserving: (): void => stopMutationObserver(),

  // Interaction methods
  clickElement: (elementId: string): void => {
    const element = document.querySelector(`[data-dom3d-id="${elementId}"]`) || document.getElementById(elementId);
    if (element) {
      (element as HTMLElement).click();
    }
  },

  focusElement: (elementId: string): void => {
    const element = document.querySelector(`[data-dom3d-id="${elementId}"]`) || document.getElementById(elementId);
    if (element) {
      (element as HTMLElement).focus();
    }
  },

  blurElement: (elementId: string): void => {
    const element = document.querySelector(`[data-dom3d-id="${elementId}"]`) || document.getElementById(elementId);
    if (element && document.activeElement === element) {
      (element as HTMLElement).blur();
    }
  },

  setInputValue: (elementId: string, value: string): void => {
    const element = (document.querySelector(`[data-dom3d-id="${elementId}"]`) || document.getElementById(elementId)) as
      | HTMLInputElement
      | HTMLTextAreaElement
      | HTMLSelectElement
      | null;
    if (!element) return;

    if (element instanceof HTMLSelectElement) {
      element.value = value;
      if (!element.value && element.options.length > 0) {
        const match = Array.from(element.options).find((o) => o.text === value || o.label === value);
        if (match) element.value = match.value;
      }
    } else if ('value' in element) {
      element.value = value;
    }

    element.dispatchEvent(new Event('input', { bubbles: true }));
    element.dispatchEvent(new Event('change', { bubbles: true }));
  },

  scrollBy: (deltaX: number, deltaY: number): void => {
    window.scrollBy(deltaX, deltaY);
  },

  sendKey: (key: string, code: string, modifiers: string[]): void => {
    const activeElement = document.activeElement;
    if (!activeElement) return;

    const keyEventInit: KeyboardEventInit = {
      key,
      code,
      bubbles: true,
      ctrlKey: modifiers.includes('Control'),
      shiftKey: modifiers.includes('Shift'),
      altKey: modifiers.includes('Alt'),
      metaKey: modifiers.includes('Meta')
    };

    activeElement.dispatchEvent(new KeyboardEvent('keydown', keyEventInit));
    activeElement.dispatchEvent(new KeyboardEvent('keyup', keyEventInit));

    // Simulate character input for text elements
    if (key.length === 1 && !modifiers.some(m => m !== 'Shift')) {
      const inputEvent = new InputEvent('beforeinput', {
        bubbles: true,
        data: key,
        inputType: 'insertText'
      });
      activeElement.dispatchEvent(inputEvent);
    }
  }
};

// Expose API to main process via contextBridge
contextBridge.exposeInMainWorld('domAPI', domAPI);

// Also make it available for direct require in preload
export { domAPI };
