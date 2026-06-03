/**
 * Semantic 3D Mapper
 * Converts DOM node snapshots to 3D world model objects
 */

import type {
  DOMNodeSnapshot,
  DOMSnapshot,
  WorldObject,
  WorldObjectType,
  SemanticRole,
  Vector3,
  WorldModel,
  Connection,
  BoundingBox
} from '../types';

// ============================================================================
// Tag to World Object Mapping
// ============================================================================

interface TagMapping {
  type: WorldObjectType;
  role: SemanticRole;
  priority: number; // Higher = more important, kept when culling
}

const TAG_MAPPINGS: Record<string, TagMapping> = {
  // Structural containers -> Buildings
  'body': { type: 'building', role: 'structural', priority: 10 },
  'html': { type: 'building', role: 'structural', priority: 10 },
  'main': { type: 'building', role: 'structural', priority: 9 },
  'section': { type: 'floor', role: 'structural', priority: 8 },
  'article': { type: 'room', role: 'structural', priority: 7 },
  'div': { type: 'room', role: 'structural', priority: 5 },
  'aside': { type: 'room', role: 'structural', priority: 6 },

  // Navigation -> Corridors/Portals
  'nav': { type: 'corridor', role: 'navigation', priority: 8 },
  'header': { type: 'corridor', role: 'navigation', priority: 7 },
  'footer': { type: 'corridor', role: 'navigation', priority: 7 },
  'menu': { type: 'corridor', role: 'navigation', priority: 6 },

  // Headings -> Signboards
  'h1': { type: 'signboard', role: 'content', priority: 10 },
  'h2': { type: 'signboard', role: 'content', priority: 9 },
  'h3': { type: 'signboard', role: 'content', priority: 8 },
  'h4': { type: 'signboard', role: 'content', priority: 7 },
  'h5': { type: 'signboard', role: 'content', priority: 6 },
  'h6': { type: 'signboard', role: 'content', priority: 5 },

  // Text content -> Labels
  'p': { type: 'label', role: 'content', priority: 5 },
  'span': { type: 'label', role: 'content', priority: 3 },
  'li': { type: 'label', role: 'content', priority: 4 },
  'dt': { type: 'label', role: 'content', priority: 4 },
  'dd': { type: 'label', role: 'content', priority: 4 },
  'figcaption': { type: 'label', role: 'content', priority: 4 },
  'blockquote': { type: 'label', role: 'content', priority: 5 },
  'pre': { type: 'label', role: 'content', priority: 5 },
  'code': { type: 'label', role: 'content', priority: 3 },

  // Interactive elements -> Portals
  'a': { type: 'portal', role: 'interactive', priority: 8 },
  'button': { type: 'portal', role: 'interactive', priority: 8 },
  'details': { type: 'portal', role: 'interactive', priority: 5 },
  'summary': { type: 'portal', role: 'interactive', priority: 5 },

  // Media -> Exhibits and Screens
  'img': { type: 'exhibit', role: 'media', priority: 7 },
  'picture': { type: 'exhibit', role: 'media', priority: 7 },
  'figure': { type: 'exhibit', role: 'media', priority: 6 },
  'svg': { type: 'exhibit', role: 'media', priority: 6 },
  'canvas': { type: 'exhibit', role: 'media', priority: 5 },
  'video': { type: 'screen', role: 'media', priority: 8 },
  'audio': { type: 'screen', role: 'media', priority: 5 },

  // Forms -> Terminals
  'input': { type: 'terminal', role: 'input', priority: 7 },
  'textarea': { type: 'terminal', role: 'input', priority: 7 },
  'select': { type: 'terminal', role: 'input', priority: 7 },
  'form': { type: 'building', role: 'input', priority: 6 },
  'label': { type: 'label', role: 'input', priority: 4 },
  'fieldset': { type: 'room', role: 'input', priority: 5 },

  // Tables -> Exhibits
  'table': { type: 'exhibit', role: 'content', priority: 5 },
  'tr': { type: 'exhibit', role: 'content', priority: 3 },
  'td': { type: 'label', role: 'content', priority: 2 },
  'th': { type: 'signboard', role: 'content', priority: 4 },

  // Lists -> Labels in rooms
  'ul': { type: 'room', role: 'content', priority: 4 },
  'ol': { type: 'room', role: 'content', priority: 4 },
  'dl': { type: 'room', role: 'content', priority: 4 },

  // Iframes -> External portals
  'iframe': { type: 'external', role: 'interactive', priority: 7 },
  'embed': { type: 'external', role: 'media', priority: 6 },
  'object': { type: 'external', role: 'media', priority: 6 },
};

// ============================================================================
// Layout to 3D Position Conversion
// ============================================================================

const SCALE_FACTOR = 0.01; // Convert pixels to 3D units
const FLOOR_HEIGHT = 30; // Height per DOM depth level
const WALL_THICKNESS = 0.5;

interface LayoutBounds {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

function calculatePageBounds(rootNode: DOMNodeSnapshot): LayoutBounds {
  let minX = Infinity, maxX = -Infinity;
  let minY = Infinity, maxY = -Infinity;

  function traverse(node: DOMNodeSnapshot) {
    if (node.isVisible && node.boundingRect.width > 0 && node.boundingRect.height > 0) {
      minX = Math.min(minX, node.boundingRect.left);
      maxX = Math.max(maxX, node.boundingRect.right);
      minY = Math.min(minY, node.boundingRect.top);
      maxY = Math.max(maxY, node.boundingRect.bottom);
    }

    for (const child of node.children) {
      traverse(child);
    }
  }

  traverse(rootNode);

  // Fallback if no visible elements
  if (minX === Infinity) {
    return { minX: 0, maxX: 1000, minY: 0, maxY: 1000 };
  }

  return { minX, maxX, minY, maxY };
}

function domRectTo3DPosition(
  rect: { left: number; top: number; width: number; height: number },
  pageBounds: LayoutBounds,
  depth: number
): Vector3 {
  // Center the world around origin
  const centerX = (pageBounds.minX + pageBounds.maxX) / 2;
  const centerY = (pageBounds.minY + pageBounds.maxY) / 2;

  // Convert to 3D coordinates
  // X: horizontal (left/right), Y: vertical (up/down in 3D), Z: depth (page depth)
  const x = (rect.left + rect.width / 2 - centerX) * SCALE_FACTOR;
  const y = -depth * FLOOR_HEIGHT + rect.height * SCALE_FACTOR / 2;
  const z = (rect.top + rect.height / 2 - centerY) * SCALE_FACTOR;

  return { x, y, z };
}

function domRectTo3DScale(rect: { width: number; height: number }): Vector3 {
  return {
    x: Math.max(rect.width * SCALE_FACTOR, 0.1),
    y: Math.max(rect.height * SCALE_FACTOR, 0.1),
    z: WALL_THICKNESS
  };
}

// ============================================================================
// Node Processing
// ============================================================================

interface ProcessingContext {
  pageBounds: LayoutBounds;
  currentDepth: number;
  parentId: string | null;
  objects: WorldObject[];
  connections: Connection[];
}

function processDOMNode(
  node: DOMNodeSnapshot,
  context: ProcessingContext
): void {
  // Skip invisible nodes and non-meaningful tags
  if (!node.isVisible) return;
  if (node.boundingRect.width === 0 || node.boundingRect.height === 0) return;

  const mapping = TAG_MAPPINGS[node.tagName.toLowerCase()];
  if (!mapping) {
    // Process children even if this tag isn't mapped
    for (const child of node.children) {
      processDOMNode(child, {
        ...context,
        currentDepth: context.currentDepth + 1
      });
    }
    return;
  }

  // Calculate 3D position and scale
  const position = domRectTo3DPosition(
    node.boundingRect,
    context.pageBounds,
    context.currentDepth
  );

  const scale = domRectTo3DScale(node.boundingRect);

  // Create world object
  const worldObject: WorldObject = {
    id: node.id,
    domNodeId: node.id,
    type: mapping.type,
    position,
    rotation: { x: 0, y: 0, z: 0 },
    scale,
    semanticRole: mapping.role,
    metadata: {
      tagName: node.tagName,
      textContent: node.textContent?.substring(0, 200),
      className: node.className,
      attributes: node.attributes,
      computedStyle: node.computedStyle,
      isClickable: node.isClickable,
      isInteractive: node.isInteractive,
      priority: mapping.priority
    }
  };

  context.objects.push(worldObject);

  // Create connection to parent
  if (context.parentId) {
    context.connections.push({
      fromId: context.parentId,
      toId: node.id,
      type: 'parent-child'
    });
  }

  // Process children
  for (const child of node.children) {
    processDOMNode(child, {
      ...context,
      currentDepth: context.currentDepth + 1,
      parentId: node.id
    });
  }
}

// ============================================================================
// Semantic Mapper
// ============================================================================

export class Semantic3DMapper {
  private lastSnapshot: DOMSnapshot | null = null;
  private worldModel: WorldModel | null = null;

  mapDOMToWorld(snapshot: DOMSnapshot): WorldModel {
    this.lastSnapshot = snapshot;

    const pageBounds = calculatePageBounds(snapshot.rootNode);

    const context: ProcessingContext = {
      pageBounds,
      currentDepth: 0,
      parentId: null,
      objects: [],
      connections: []
    };

    // Process all nodes
    processDOMNode(snapshot.rootNode, context);

    // Calculate world bounds
    const bounds = this.calculateWorldBounds(context.objects);

    // Add navigation links between portals
    this.addNavigationConnections(context.objects, context.connections);

    this.worldModel = {
      url: snapshot.url,
      title: snapshot.title,
      objects: context.objects,
      connections: context.connections,
      bounds
    };

    return this.worldModel;
  }

  private calculateWorldBounds(objects: WorldObject[]): BoundingBox {
    if (objects.length === 0) {
      return { min: { x: -50, y: -50, z: -50 }, max: { x: 50, y: 50, z: 50 } };
    }

    let minX = Infinity, maxX = -Infinity;
    let minY = Infinity, maxY = -Infinity;
    let minZ = Infinity, maxZ = -Infinity;

    for (const obj of objects) {
      const halfWidth = obj.scale.x / 2;
      const halfHeight = obj.scale.y / 2;
      const halfDepth = obj.scale.z / 2;

      minX = Math.min(minX, obj.position.x - halfWidth);
      maxX = Math.max(maxX, obj.position.x + halfWidth);
      minY = Math.min(minY, obj.position.y - halfHeight);
      maxY = Math.max(maxY, obj.position.y + halfHeight);
      minZ = Math.min(minZ, obj.position.z - halfDepth);
      maxZ = Math.max(maxZ, obj.position.z + halfDepth);
    }

    // Add padding
    const padding = 10;
    return {
      min: { x: minX - padding, y: minY - padding, z: minZ - padding },
      max: { x: maxX + padding, y: maxY + padding, z: maxZ + padding }
    };
  }

  private addNavigationConnections(objects: WorldObject[], connections: Connection[]): void {
    // Find all portals (links and buttons)
    const portals = objects.filter(obj => obj.type === 'portal');

    // Connect nearby portals
    for (let i = 0; i < portals.length; i++) {
      for (let j = i + 1; j < portals.length; j++) {
        const p1 = portals[i];
        const p2 = portals[j];

        const distance = Math.sqrt(
          Math.pow(p1.position.x - p2.position.x, 2) +
          Math.pow(p1.position.y - p2.position.y, 2) +
          Math.pow(p1.position.z - p2.position.z, 2)
        );

        // Connect portals within reasonable distance
        if (distance < 50) {
          connections.push({
            fromId: p1.id,
            toId: p2.id,
            type: 'navigation'
          });
        }
      }
    }
  }

  getLastWorldModel(): WorldModel | null {
    return this.worldModel;
  }

  // Find object by DOM node ID
  findObjectByDOMId(domNodeId: string): WorldObject | undefined {
    return this.worldModel?.objects.find(obj => obj.domNodeId === domNodeId);
  }

  // Get all objects of a specific type
  getObjectsByType(type: WorldObjectType): WorldObject[] {
    return this.worldModel?.objects.filter(obj => obj.type === type) || [];
  }
}
