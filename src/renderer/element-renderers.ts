/**
 * Element Renderers
 * Renders different DOM element types as 3D objects in Three.js
 */

// Three.js is loaded via CDN (global THREE). See src/three-global.d.ts.
import type { WorldObject, TextRenderData, ImageRenderData, VideoRenderData, PortalRenderData } from '../types';

// ============================================================================
// Material Cache
// ============================================================================

const materialCache = new Map<string, THREE.Material>();

function getCachedMaterial(key: string, factory: () => THREE.Material): THREE.Material {
  if (!materialCache.has(key)) {
    materialCache.set(key, factory());
  }
  return materialCache.get(key)!;
}

// ============================================================================
// Base Renderer
// ============================================================================

export abstract class ElementRenderer {
  abstract render(object: WorldObject): THREE.Object3D;
  abstract update(object: WorldObject, mesh: THREE.Object3D): void;
}

// ============================================================================
// Building/Floor/Room Renderer (Structural Containers)
// ============================================================================

export class StructuralRenderer extends ElementRenderer {
  render(object: WorldObject): THREE.Object3D {
    const group = new THREE.Group();

    // Create wireframe box for the container
    const geometry = new THREE.BoxGeometry(
      object.scale.x,
      object.scale.y,
      object.scale.z
    );

    // Different colors for different structural types
    const colors: Record<string, number> = {
      'building': 0x4a5568,  // Gray-blue
      'floor': 0x718096,       // Lighter gray
      'room': 0xe2e8f0,       // Very light gray
      'corridor': 0xed8936    // Orange for navigation areas
    };

    const color = colors[object.type] || 0x718096;

    const material = getCachedMaterial(
      `structural_${object.type}`,
      () => new THREE.MeshBasicMaterial({
        color: color,
        transparent: true,
        opacity: 0.3,
        wireframe: true
      })
    );

    const wireframe = new THREE.Mesh(geometry, material);
    group.add(wireframe);

    // Add subtle fill for buildings and rooms
    if (object.type === 'building' || object.type === 'room') {
      const fillMaterial = new THREE.MeshBasicMaterial({
        color: color,
        transparent: true,
        opacity: 0.05
      });
      const fill = new THREE.Mesh(geometry, fillMaterial);
      group.add(fill);
    }

    group.position.set(object.position.x, object.position.y, object.position.z);

    // Store reference to world object
    (group as any).worldObject = object;

    return group;
  }

  update(_object: WorldObject, _mesh: THREE.Object3D): void {
    // Structural elements don't need frequent updates
  }
}

// ============================================================================
// Signboard Renderer (Headings h1-h6)
// ============================================================================

export class SignboardRenderer extends ElementRenderer {
  private canvasCache = new Map<string, HTMLCanvasElement>();

  render(object: WorldObject): THREE.Group {
    const group = new THREE.Group();

    // Create signboard backing
    const geometry = new THREE.BoxGeometry(
      object.scale.x + 0.2,
      object.scale.y + 0.2,
      0.2
    );

    const material = new THREE.MeshStandardMaterial({
      color: 0x2d3748,
      roughness: 0.4,
      metalness: 0.1
    });

    const backing = new THREE.Mesh(geometry, material);
    group.add(backing);

    // Create text texture
    const textTexture = this.createTextTexture(object);
    const textGeometry = new THREE.PlaneGeometry(object.scale.x, object.scale.y);
    const textMaterial = new THREE.MeshBasicMaterial({
      map: textTexture,
      transparent: true,
      side: THREE.DoubleSide
    });

    const textMesh = new THREE.Mesh(textGeometry, textMaterial);
    textMesh.position.z = 0.11; // Slightly in front of backing
    group.add(textMesh);

    group.position.set(object.position.x, object.position.y, object.position.z);
    (group as any).worldObject = object;

    return group;
  }

  private createTextTexture(object: WorldObject): THREE.CanvasTexture {
    const text = (object.metadata.textContent as string) || '';
    const computedStyle = object.metadata.computedStyle as Record<string, string>;

    const canvas = document.createElement('canvas');
    const width = Math.max(256, object.scale.x * 100);
    const height = Math.max(128, object.scale.y * 100);
    canvas.width = width;
    canvas.height = height;

    const ctx = canvas.getContext('2d')!;

    // Clear
    ctx.fillStyle = 'rgba(0,0,0,0)';
    ctx.fillRect(0, 0, width, height);

    // Text styling
    const fontSize = Math.min(48, height / 2);
    ctx.font = `bold ${fontSize}px ${computedStyle?.fontFamily?.split(',')[0] || 'Arial'}`;
    ctx.fillStyle = computedStyle?.color || '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    // Draw text with truncation
    let displayText = text.trim();
    if (displayText.length > 50) {
      displayText = displayText.substring(0, 50) + '...';
    }

    // Word wrap for long headings
    const words = displayText.split(' ');
    let line = '';
    let y = height / 2;
    const lineHeight = fontSize * 1.2;

    if (words.length > 3) {
      y = height / 2 - ((words.length - 1) * lineHeight) / 2;
    }

    for (let i = 0; i < words.length && i < 4; i++) {
      const testLine = line + words[i] + ' ';
      const metrics = ctx.measureText(testLine);
      if (metrics.width > width - 20 && i > 0) {
        ctx.fillText(line, width / 2, y);
        line = words[i] + ' ';
        y += lineHeight;
      } else {
        line = testLine;
      }
    }
    ctx.fillText(line, width / 2, y);

    const texture = new THREE.CanvasTexture(canvas);
    texture.minFilter = THREE.LinearFilter;
    return texture;
  }

  update(object: WorldObject, mesh: THREE.Object3D): void {
    // Update text if content changed
    const newText = (object.metadata.textContent as string) || '';
    const oldText = (mesh as any).lastText;

    if (newText !== oldText) {
      // Recreate texture
      const group = mesh as THREE.Group;
      const textMesh = group.children[1] as THREE.Mesh;
      const material = textMesh.material as THREE.MeshBasicMaterial;
      material.map?.dispose();
      material.map = this.createTextTexture(object);
      material.needsUpdate = true;
      (mesh as any).lastText = newText;
    }
  }
}

// ============================================================================
// Label Renderer (Text content p, li, span, etc.)
// ============================================================================

export class LabelRenderer extends ElementRenderer {
  render(object: WorldObject): THREE.Group {
    const group = new THREE.Group();

    // Create text plane
    const geometry = new THREE.PlaneGeometry(object.scale.x, object.scale.y);
    const texture = this.createTextTexture(object);

    const material = new THREE.MeshBasicMaterial({
      map: texture,
      transparent: true,
      side: THREE.DoubleSide
    });

    const mesh = new THREE.Mesh(geometry, material);
    group.add(mesh);

    group.position.set(object.position.x, object.position.y, object.position.z);
    (group as any).worldObject = object;

    return group;
  }

  private createTextTexture(object: WorldObject): THREE.CanvasTexture {
    const text = (object.metadata.textContent as string) || '';
    const computedStyle = object.metadata.computedStyle as Record<string, string>;

    const canvas = document.createElement('canvas');
    const width = Math.max(512, object.scale.x * 50);
    const height = Math.max(128, object.scale.y * 50);
    canvas.width = width;
    canvas.height = height;

    const ctx = canvas.getContext('2d')!;

    // Background
    const bgColor = computedStyle?.backgroundColor;
    if (bgColor && bgColor !== 'rgba(0, 0, 0, 0)' && bgColor !== 'transparent') {
      ctx.fillStyle = bgColor;
      ctx.fillRect(0, 0, width, height);
    }

    // Text
    const fontSize = Math.min(24, height / 4);
    ctx.font = `${fontSize}px ${computedStyle?.fontFamily?.split(',')[0] || 'Arial'}`;
    ctx.fillStyle = computedStyle?.color || '#e2e8f0';

    // Simple word wrap
    const words = text.trim().split(/\s+/);
    let line = '';
    let y = fontSize;
    const lineHeight = fontSize * 1.4;
    const maxLines = Math.floor(height / lineHeight) - 1;

    for (let i = 0; i < words.length && y < height; i++) {
      const testLine = line + words[i] + ' ';
      const metrics = ctx.measureText(testLine);
      if (metrics.width > width - 10 && line.length > 0) {
        ctx.fillText(line, 5, y);
        line = words[i] + ' ';
        y += lineHeight;
      } else {
        line = testLine;
      }
    }
    ctx.fillText(line, 5, y);

    const texture = new THREE.CanvasTexture(canvas);
    texture.minFilter = THREE.LinearFilter;
    return texture;
  }

  update(object: WorldObject, mesh: THREE.Object3D): void {
    const newText = (object.metadata.textContent as string) || '';
    const oldText = (mesh as any).lastText;

    if (newText !== oldText) {
      const group = mesh as THREE.Group;
      const textMesh = group.children[0] as THREE.Mesh;
      const material = textMesh.material as THREE.MeshBasicMaterial;
      material.map?.dispose();
      material.map = this.createTextTexture(object);
      material.needsUpdate = true;
      (mesh as any).lastText = newText;
    }
  }
}

// ============================================================================
// Portal Renderer (Links and Buttons)
// ============================================================================

export class PortalRenderer extends ElementRenderer {
  render(object: WorldObject): THREE.Group {
    const group = new THREE.Group();

    // Portal frame/gate
    const geometry = new THREE.BoxGeometry(
      object.scale.x + 0.1,
      object.scale.y + 0.1,
      0.3
    );

    const color = object.type === 'portal' ? 0x4299e1 : 0x48bb78;

    const material = new THREE.MeshStandardMaterial({
      color: color,
      emissive: color,
      emissiveIntensity: 0.2,
      transparent: true,
      opacity: 0.8,
      roughness: 0.3,
      metalness: 0.3
    });

    const frame = new THREE.Mesh(geometry, material);
    group.add(frame);

    // Inner glow
    const innerGeometry = new THREE.BoxGeometry(
      object.scale.x,
      object.scale.y,
      0.25
    );

    const innerMaterial = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.3
    });

    const inner = new THREE.Mesh(innerGeometry, innerMaterial);
    group.add(inner);

    // Text label
    const textTexture = this.createTextTexture(object);
    const textGeometry = new THREE.PlaneGeometry(object.scale.x * 0.9, object.scale.y * 0.5);
    const textMaterial = new THREE.MeshBasicMaterial({
      map: textTexture,
      transparent: true,
      side: THREE.DoubleSide
    });

    const textMesh = new THREE.Mesh(textGeometry, textMaterial);
    textMesh.position.z = 0.16;
    group.add(textMesh);

    group.position.set(object.position.x, object.position.y, object.position.z);
    (group as any).worldObject = object;

    // Add pulsing animation data
    (group as any).portalAnimation = {
      baseIntensity: 0.2,
      phase: Math.random() * Math.PI * 2
    };

    return group;
  }

  private createTextTexture(object: WorldObject): THREE.CanvasTexture {
    const text = (object.metadata.textContent as string) ||
                 (object.metadata.attributes?.href as string) ||
                 'Link';

    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 64;

    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = 'rgba(0,0,0,0)';
    ctx.fillRect(0, 0, 256, 64);

    ctx.font = 'bold 16px Arial';
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    let displayText = text.trim();
    if (displayText.length > 30) {
      displayText = displayText.substring(0, 30) + '...';
    }

    ctx.fillText(displayText, 128, 32);

    const texture = new THREE.CanvasTexture(canvas);
    return texture;
  }

  update(object: WorldObject, mesh: THREE.Object3D): void {
    // Animate portal glow
    const group = mesh as THREE.Group;
    const animation = (group as any).portalAnimation;

    if (animation) {
      animation.phase += 0.05;
      const intensity = animation.baseIntensity + Math.sin(animation.phase) * 0.1;

      const frame = group.children[0] as THREE.Mesh;
      const material = frame.material as THREE.MeshStandardMaterial;
      material.emissiveIntensity = intensity;
    }

    // Update hover state
    const isHovered = (object.metadata.isHovered as boolean) || false;
    const inner = group.children[1] as THREE.Mesh;
    const innerMaterial = inner.material as THREE.MeshBasicMaterial;
    innerMaterial.opacity = isHovered ? 0.6 : 0.3;
  }
}

// ============================================================================
// Exhibit Renderer (Images, Canvas)
// ============================================================================

export class ExhibitRenderer extends ElementRenderer {
  private textureLoader = new THREE.TextureLoader();
  private loadedTextures = new Map<string, THREE.Texture>();

  render(object: WorldObject): THREE.Group {
    const group = new THREE.Group();

    // Frame
    const frameGeometry = new THREE.BoxGeometry(
      object.scale.x + 0.05,
      object.scale.y + 0.05,
      0.1
    );

    const frameMaterial = new THREE.MeshStandardMaterial({
      color: 0x1a202c,
      roughness: 0.5
    });

    const frame = new THREE.Mesh(frameGeometry, frameMaterial);
    group.add(frame);

    // Content area
    const contentGeometry = new THREE.PlaneGeometry(
      object.scale.x - 0.02,
      object.scale.y - 0.02
    );

    let contentMaterial: THREE.Material;

    const src = object.metadata.attributes?.src as string;
    if (src) {
      // Try to load image
      contentMaterial = this.createImageMaterial(src);
    } else {
      // Fallback: placeholder
      contentMaterial = new THREE.MeshBasicMaterial({
        color: 0x2d3748
      });
    }

    const content = new THREE.Mesh(contentGeometry, contentMaterial);
    content.position.z = 0.06;
    group.add(content);

    // Alt text as caption if available
    const alt = object.metadata.attributes?.alt as string;
    if (alt) {
      const captionTexture = this.createCaptionTexture(alt);
      const captionGeometry = new THREE.PlaneGeometry(object.scale.x, 0.3);
      const captionMaterial = new THREE.MeshBasicMaterial({
        map: captionTexture,
        transparent: true
      });

      const caption = new THREE.Mesh(captionGeometry, captionMaterial);
      caption.position.y = -object.scale.y / 2 - 0.2;
      caption.position.z = 0.06;
      group.add(caption);
    }

    group.position.set(object.position.x, object.position.y, object.position.z);
    (group as any).worldObject = object;

    return group;
  }

  private createImageMaterial(src: string): THREE.Material {
    // For data URLs or relative paths, we need to handle them differently
    // For now, use a placeholder
    return new THREE.MeshBasicMaterial({
      color: 0x4a5568
    });
  }

  private createCaptionTexture(text: string): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 32;

    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = 'rgba(0,0,0,0.7)';
    ctx.fillRect(0, 0, 256, 32);

    ctx.font = '12px Arial';
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    let displayText = text;
    if (displayText.length > 40) {
      displayText = displayText.substring(0, 40) + '...';
    }

    ctx.fillText(displayText, 128, 16);

    return new THREE.CanvasTexture(canvas);
  }

  update(_object: WorldObject, _mesh: THREE.Object3D): void {
    // Image loading and caption updates would go here
  }
}

// ============================================================================
// Screen Renderer (Video elements)
// ============================================================================

export class ScreenRenderer extends ElementRenderer {
  render(object: WorldObject): THREE.Group {
    const group = new THREE.Group();

    // Screen frame
    const frameGeometry = new THREE.BoxGeometry(
      object.scale.x + 0.1,
      object.scale.y + 0.1,
      0.2
    );

    const frameMaterial = new THREE.MeshStandardMaterial({
      color: 0x000000,
      roughness: 0.2,
      metalness: 0.5
    });

    const frame = new THREE.Mesh(frameGeometry, frameMaterial);
    group.add(frame);

    // Screen surface (glowing)
    const screenGeometry = new THREE.PlaneGeometry(
      object.scale.x - 0.02,
      object.scale.y - 0.02
    );

    const screenMaterial = new THREE.MeshStandardMaterial({
      color: 0x1a1a2e,
      emissive: 0x3182ce,
      emissiveIntensity: 0.3,
      roughness: 0.1,
      metalness: 0.1
    });

    const screen = new THREE.Mesh(screenGeometry, screenMaterial);
    screen.position.z = 0.11;
    group.add(screen);

    // Play icon
    const iconGeometry = new THREE.CircleGeometry(0.5, 32);
    const iconMaterial = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.8
    });

    const icon = new THREE.Mesh(iconGeometry, iconMaterial);
    icon.position.z = 0.12;
    group.add(icon);

    // Status indicator
    const statusGeometry = new THREE.SphereGeometry(0.1);
    const statusMaterial = new THREE.MeshBasicMaterial({
      color: 0x48bb78
    });

    const status = new THREE.Mesh(statusGeometry, statusMaterial);
    status.position.x = object.scale.x / 2 - 0.2;
    status.position.y = object.scale.y / 2 - 0.2;
    status.position.z = 0.11;
    group.add(status);

    group.position.set(object.position.x, object.position.y, object.position.z);
    (group as any).worldObject = object;

    return group;
  }

  update(object: WorldObject, mesh: THREE.Object3D): void {
    const isPlaying = (object.metadata.isPlaying as boolean) || false;

    const group = mesh as THREE.Group;
    const status = group.children[3] as THREE.Mesh;
    const material = status.material as THREE.MeshBasicMaterial;

    material.color.setHex(isPlaying ? 0x48bb78 : 0xe53e3e);
  }
}

// ============================================================================
// Terminal Renderer (Input elements)
// ============================================================================

export class TerminalRenderer extends ElementRenderer {
  render(object: WorldObject): THREE.Group {
    const group = new THREE.Group();

    // Terminal casing
    const casingGeometry = new THREE.BoxGeometry(
      object.scale.x + 0.1,
      object.scale.y + 0.1,
      0.3
    );

    const casingMaterial = new THREE.MeshStandardMaterial({
      color: 0x2d3748,
      roughness: 0.4,
      metalness: 0.6
    });

    const casing = new THREE.Mesh(casingGeometry, casingMaterial);
    group.add(casing);

    // Screen/display area
    const screenGeometry = new THREE.PlaneGeometry(
      object.scale.x - 0.02,
      object.scale.y - 0.02
    );

    const screenTexture = this.createInputTexture(object);
    const screenMaterial = new THREE.MeshBasicMaterial({
      map: screenTexture,
      transparent: true
    });

    const screen = new THREE.Mesh(screenGeometry, screenMaterial);
    screen.position.z = 0.16;
    group.add(screen);

    // Cursor indicator
    const cursorGeometry = new THREE.BoxGeometry(0.02, object.scale.y * 0.6, 0.02);
    const cursorMaterial = new THREE.MeshBasicMaterial({
      color: 0x4299e1,
      transparent: true,
      opacity: 0.8
    });

    const cursor = new THREE.Mesh(cursorGeometry, cursorMaterial);
    cursor.position.z = 0.17;
    cursor.visible = (object.metadata.isFocused as boolean) || false;
    group.add(cursor);

    group.position.set(object.position.x, object.position.y, object.position.z);
    (group as any).worldObject = object;
    (group as any).screenTexture = screenTexture;
    (group as any).cursorAnimation = { phase: 0 };

    return group;
  }

  private createInputTexture(object: WorldObject): THREE.CanvasTexture {
    const value = (object.metadata.value as string) || '';
    const placeholder = (object.metadata.attributes?.placeholder as string) || '';
    const type = object.metadata.attributes?.type as string;

    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 64;

    const ctx = canvas.getContext('2d')!;

    // Background
    ctx.fillStyle = '#1a202c';
    ctx.fillRect(0, 0, 512, 64);

    // Border
    ctx.strokeStyle = '#4a5568';
    ctx.lineWidth = 2;
    ctx.strokeRect(0, 0, 512, 64);

    // Text
    const displayValue = type === 'password' ? '•'.repeat(value.length) : value;
    const textToShow = displayValue || placeholder;

    ctx.font = '20px monospace';
    ctx.fillStyle = value ? '#e2e8f0' : '#718096';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(textToShow, 10, 32);

    const texture = new THREE.CanvasTexture(canvas);
    return texture;
  }

  update(object: WorldObject, mesh: THREE.Object3D): void {
    const group = mesh as THREE.Group;
    const cursor = group.children[2] as THREE.Mesh;

    // Update cursor visibility based on focus
    cursor.visible = (object.metadata.isFocused as boolean) || false;

    // Animate cursor blink
    if (cursor.visible) {
      const anim = (group as any).cursorAnimation;
      anim.phase += 0.1;
      cursor.material.opacity = 0.3 + Math.sin(anim.phase) * 0.5;
    }

    // Update text if value changed
    const newValue = (object.metadata.value as string) || '';
    const oldValue = (mesh as any).lastValue;

    if (newValue !== oldValue) {
      const screenTexture = (group as any).screenTexture as THREE.CanvasTexture;
      const newTexture = this.createInputTexture(object);
      screenTexture.image = newTexture.image;
      screenTexture.needsUpdate = true;
      (mesh as any).lastValue = newValue;
    }
  }
}

// ============================================================================
// External Renderer (Iframes)
// ============================================================================

export class ExternalRenderer extends ElementRenderer {
  render(object: WorldObject): THREE.Group {
    const group = new THREE.Group();

    // Portal frame
    const frameGeometry = new THREE.BoxGeometry(
      object.scale.x + 0.2,
      object.scale.y + 0.2,
      0.4
    );

    const frameMaterial = new THREE.MeshStandardMaterial({
      color: 0x6b46c1,
      emissive: 0x6b46c1,
      emissiveIntensity: 0.3,
      roughness: 0.2,
      metalness: 0.5
    });

    const frame = new THREE.Mesh(frameGeometry, frameMaterial);
    group.add(frame);

    // Inner portal surface
    const portalGeometry = new THREE.PlaneGeometry(
      object.scale.x,
      object.scale.y
    );

    const portalMaterial = new THREE.MeshBasicMaterial({
      color: 0x000000,
      transparent: true,
      opacity: 0.9
    });

    const portal = new THREE.Mesh(portalGeometry, portalMaterial);
    portal.position.z = 0.21;
    group.add(portal);

    // External link indicator
    const src = object.metadata.attributes?.src as string;
    const labelTexture = this.createExternalLabelTexture(src);
    const labelGeometry = new THREE.PlaneGeometry(object.scale.x, 0.4);
    const labelMaterial = new THREE.MeshBasicMaterial({
      map: labelTexture,
      transparent: true
    });

    const label = new THREE.Mesh(labelGeometry, labelMaterial);
    label.position.y = -object.scale.y / 2 - 0.3;
    label.position.z = 0.21;
    group.add(label);

    // Corner decorations
    const cornerSize = 0.3;
    const cornerGeometry = new THREE.ConeGeometry(cornerSize, cornerSize, 4);
    const cornerMaterial = new THREE.MeshBasicMaterial({ color: 0x9f7aea });

    const corners = [
      { x: -object.scale.x / 2, y: object.scale.y / 2 },
      { x: object.scale.x / 2, y: object.scale.y / 2 },
      { x: -object.scale.x / 2, y: -object.scale.y / 2 },
      { x: object.scale.x / 2, y: -object.scale.y / 2 }
    ];

    for (const pos of corners) {
      const corner = new THREE.Mesh(cornerGeometry, cornerMaterial);
      corner.position.set(pos.x, pos.y, 0.25);
      corner.rotation.z = Math.PI / 4;
      group.add(corner);
    }

    group.position.set(object.position.x, object.position.y, object.position.z);
    (group as any).worldObject = object;

    return group;
  }

  private createExternalLabelTexture(src: string | undefined): THREE.CanvasTexture {
    const text = src ? `External: ${src.substring(0, 30)}` : 'External Content';

    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 32;

    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = 'rgba(107, 70, 193, 0.8)';
    ctx.fillRect(0, 0, 256, 32);

    ctx.font = '12px Arial';
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, 128, 16);

    return new THREE.CanvasTexture(canvas);
  }

  update(_object: WorldObject, _mesh: THREE.Object3D): void {
    // External frame animation would go here
  }
}
