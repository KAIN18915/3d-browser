/**
 * DOM 3D World Browser - Type Definitions
 * Shared types between main, preload, and renderer processes
 */

// ============================================================================
// DOM Snapshot Types
// ============================================================================

export interface DOMNodeSnapshot {
  id: string;
  tagName: string;
  className: string;
  textContent: string | null;
  attributes: Record<string, string>;
  computedStyle: ComputedStyleSnapshot;
  boundingRect: DOMRectSnapshot;
  isVisible: boolean;
  isClickable: boolean;
  isInteractive: boolean;
  children: DOMNodeSnapshot[];
  parentId: string | null;
}

export interface ComputedStyleSnapshot {
  display: string;
  visibility: string;
  opacity: string;
  position: string;
  zIndex: string;
  backgroundColor: string;
  color: string;
  fontSize: string;
  fontFamily: string;
  fontWeight: string;
  width: string;
  height: string;
  margin: string;
  padding: string;
  border: string;
  // Flex/Grid
  flexDirection: string;
  justifyContent: string;
  alignItems: string;
  gap: string;
}

export interface DOMRectSnapshot {
  x: number;
  y: number;
  width: number;
  height: number;
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export interface DOMSnapshot {
  url: string;
  title: string;
  viewport: { width: number; height: number; devicePixelRatio: number };
  rootNode: DOMNodeSnapshot;
  timestamp: number;
}

/** Cropped 2D previews from the invisible browser (data URLs keyed by dom node id) */
export interface DOMElementPreviews {
  url: string;
  timestamp: number;
  previews: Record<string, string>;
}

// ============================================================================
// Interactive State Types
// ============================================================================

export interface FormState {
  nodeId: string;
  tagName: string;
  type?: string;
  value: string;
  checked?: boolean;
  selectedIndex?: number;
  isFocused: boolean;
}

export interface SelectionState {
  text: string;
  startNodeId: string | null;
  endNodeId: string | null;
  startOffset: number;
  endOffset: number;
}

export interface LiveState {
  scrollPosition: { x: number; y: number };
  forms: FormState[];
  selection: SelectionState | null;
  hoveredElementId: string | null;
  focusedElementId: string | null;
}

// ============================================================================
// 3D World Model Types
// ============================================================================

export interface WorldObject {
  id: string;
  domNodeId: string;
  type: WorldObjectType;
  position: Vector3;
  rotation: Vector3;
  scale: Vector3;
  semanticRole: SemanticRole;
  metadata: Record<string, any>;
}

export type WorldObjectType =
  | 'building'      // body, main, section, article
  | 'floor'         // layered sections
  | 'room'          // contained areas
  | 'corridor'      // nav, header, footer areas
  | 'portal'        // links, buttons (doors/gates)
  | 'signboard'     // h1-h6 (landmarks)
  | 'label'         // p, li, span (text panels)
  | 'exhibit'       // img, picture, canvas
  | 'screen'        // video
  | 'terminal'      // input, textarea, select
  | 'external'      // iframe (other buildings/portals)
  | 'decoration';   // decorative elements

export type SemanticRole =
  | 'container'
  | 'navigation'
  | 'content'
  | 'interactive'
  | 'media'
  | 'input'
  | 'structural';

export interface Vector3 {
  x: number;
  y: number;
  z: number;
}

export interface WorldModel {
  url: string;
  title: string;
  objects: WorldObject[];
  connections: Connection[];
  bounds: BoundingBox;
}

export interface Connection {
  fromId: string;
  toId: string;
  type: 'link' | 'parent-child' | 'navigation';
}

export interface BoundingBox {
  min: Vector3;
  max: Vector3;
}

// ============================================================================
// IPC Protocol Types
// ============================================================================

export interface IPCChannels {
  // Main -> Renderer
  'dom:snapshot': DOMSnapshot;
  'dom:previews': DOMElementPreviews;
  'dom:mutation': Partial<DOMSnapshot>;
  'dom:liveState': LiveState;
  'navigation:started': { url: string };
  'navigation:completed': { url: string; title: string };
  'navigation:error': { url: string; error: string };

  // Renderer -> Main
  'navigation:loadURL': { url: string };
  'navigation:goBack': void;
  'navigation:goForward': void;
  'navigation:reload': void;
  'interaction:click': { domNodeId: string };
  'interaction:hover': { domNodeId: string | null };
  'interaction:input': { domNodeId: string; value: string };
  'interaction:focus': { domNodeId: string };
  'interaction:blur': { domNodeId: string };
  'interaction:scroll': { deltaX: number; deltaY: number };
  'interaction:keydown': { key: string; code: string; modifiers: string[] };
  'interaction:keyup': { key: string; code: string; modifiers: string[] };
}

// ============================================================================
// Element Renderer Types
// ============================================================================

export interface ElementRendererConfig {
  tagName: string;
  worldObjectType: WorldObjectType;
  priority: number;
  maxDepth: number;
  styleOverrides?: Partial<ComputedStyleSnapshot>;
}

export interface TextRenderData {
  text: string;
  fontSize: number;
  fontFamily: string;
  color: string;
  backgroundColor: string;
  width: number;
  height: number;
}

export interface ImageRenderData {
  src: string;
  alt: string;
  width: number;
  height: number;
  naturalWidth?: number;
  naturalHeight?: number;
}

export interface VideoRenderData {
  src: string;
  width: number;
  height: number;
  isPlaying: boolean;
  currentTime: number;
  duration: number;
}

export interface PortalRenderData {
  href: string;
  target: string;
  text: string;
  isExternal: boolean;
}
