/**
 * 3D Scene Manager
 * Manages the Three.js scene, camera, and world objects
 */

// Three.js and OrbitControls loaded via CDN
declare const THREE: typeof import('three');
let OrbitControls: any;
import type { WorldModel, WorldObject, DOMSnapshot, LiveState } from '../types';
import { Semantic3DMapper } from './semantic-mapper';
import {
  ElementRenderer,
  StructuralRenderer,
  SignboardRenderer,
  LabelRenderer,
  PortalRenderer,
  ExhibitRenderer,
  ScreenRenderer,
  TerminalRenderer,
  ExternalRenderer
} from './element-renderers';

// ============================================================================
// Scene Configuration
// ============================================================================

const SCENE_CONFIG = {
  backgroundColor: 0x0f0f23,
  fogColor: 0x0f0f23,
  fogDensity: 0.01,
  ambientLightIntensity: 0.4,
  directionalLightIntensity: 0.8
};

// ============================================================================
// Scene Manager
// ============================================================================

export class SceneManager {
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private renderer: THREE.WebGLRenderer;
  private controls: OrbitControls;
  private raycaster: THREE.Raycaster;
  private mouse: THREE.Vector2;

  private semanticMapper: Semantic3DMapper;
  private renderers: Map<string, ElementRenderer>;
  private objectMeshes: Map<string, THREE.Object3D>;
  private worldModel: WorldModel | null = null;

  private hoveredObject: WorldObject | null = null;
  private onObjectClick: ((object: WorldObject) => void) | null = null;
  private onObjectHover: ((object: WorldObject | null) => void) | null = null;

  constructor(container: HTMLElement) {
    this.semanticMapper = new Semantic3DMapper();
    this.objectMeshes = new Map();

    // Load OrbitControls from global if available (CDN loaded)
    OrbitControls = (window as any).THREE?.OrbitControls || (window as any).OrbitControls;

    // Initialize renderers
    this.renderers = new Map([
      ['building', new StructuralRenderer()],
      ['floor', new StructuralRenderer()],
      ['room', new StructuralRenderer()],
      ['corridor', new StructuralRenderer()],
      ['signboard', new SignboardRenderer()],
      ['label', new LabelRenderer()],
      ['portal', new PortalRenderer()],
      ['exhibit', new ExhibitRenderer()],
      ['screen', new ScreenRenderer()],
      ['terminal', new TerminalRenderer()],
      ['external', new ExternalRenderer()],
      ['decoration', new StructuralRenderer()]
    ]);

    // Create scene
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(SCENE_CONFIG.backgroundColor);
    this.scene.fog = new THREE.FogExp2(SCENE_CONFIG.fogColor, SCENE_CONFIG.fogDensity);

    // Create camera
    this.camera = new THREE.PerspectiveCamera(
      60,
      container.clientWidth / container.clientHeight,
      0.1,
      1000
    );
    this.camera.position.set(0, 20, 50);

    // Create renderer
    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer.setSize(container.clientWidth, container.clientHeight);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(this.renderer.domElement);

    // Create controls (with fallback)
    const OrbitControlsClass = OrbitControls || (window as any).THREE?.OrbitControls;
    if (OrbitControlsClass) {
      this.controls = new OrbitControlsClass(this.camera, this.renderer.domElement);
      this.controls.enableDamping = true;
      this.controls.dampingFactor = 0.05;
      this.controls.minDistance = 5;
      this.controls.maxDistance = 200;
    } else {
      // Fallback controls
      this.controls = null as any;
    }

    // Raycaster for interaction
    this.raycaster = new THREE.Raycaster();
    this.mouse = new THREE.Vector2();

    // Setup lighting
    this.setupLighting();

    // Setup event listeners
    this.setupEventListeners();

    // Start render loop
    this.animate();
  }

  private setupLighting(): void {
    // Ambient light
    const ambientLight = new THREE.AmbientLight(
      0xffffff,
      SCENE_CONFIG.ambientLightIntensity
    );
    this.scene.add(ambientLight);

    // Directional light (sun-like)
    const directionalLight = new THREE.DirectionalLight(
      0xffffff,
      SCENE_CONFIG.directionalLightIntensity
    );
    directionalLight.position.set(50, 100, 50);
    directionalLight.castShadow = true;
    directionalLight.shadow.mapSize.width = 2048;
    directionalLight.shadow.mapSize.height = 2048;
    directionalLight.shadow.camera.near = 0.5;
    directionalLight.shadow.camera.far = 500;
    directionalLight.shadow.camera.left = -100;
    directionalLight.shadow.camera.right = 100;
    directionalLight.shadow.camera.top = 100;
    directionalLight.shadow.camera.bottom = -100;
    this.scene.add(directionalLight);

    // Accent lights for portals
    const portalLight = new THREE.PointLight(0x4299e1, 0.5, 50);
    portalLight.position.set(0, 10, 0);
    this.scene.add(portalLight);

    // Screen glow lights
    const screenLight = new THREE.PointLight(0x3182ce, 0.3, 30);
    screenLight.position.set(20, 5, 20);
    this.scene.add(screenLight);
  }

  private setupEventListeners(): void {
    const canvas = this.renderer.domElement;

    // Mouse move for hover
    canvas.addEventListener('mousemove', (event) => {
      this.updateMousePosition(event);
      this.handleHover();
    });

    // Click for interaction
    canvas.addEventListener('click', (event) => {
      this.updateMousePosition(event);
      this.handleClick();
    });

    // Resize handling
    window.addEventListener('resize', () => {
      this.handleResize();
    });
  }

  private updateMousePosition(event: MouseEvent): void {
    const canvas = this.renderer.domElement;
    const rect = canvas.getBoundingClientRect();

    this.mouse.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    this.mouse.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
  }

  private handleHover(): void {
    this.raycaster.setFromCamera(this.mouse, this.camera);
    const intersects = this.raycaster.intersectObjects(
      Array.from(this.objectMeshes.values()),
      true
    );

    let hoveredMesh: THREE.Object3D | null = null;

    if (intersects.length > 0) {
      // Find the parent group with worldObject data
      let object = intersects[0].object;
      while (object && !(object as any).worldObject) {
        object = object.parent!;
      }

      if (object && (object as any).worldObject) {
        hoveredMesh = object;
      }
    }

    const previousHover = this.hoveredObject;
    this.hoveredObject = hoveredMesh ? (hoveredMesh as any).worldObject : null;

    // Notify callback
    if (this.hoveredObject !== previousHover) {
      this.onObjectHover?.(this.hoveredObject);
    }
  }

  private handleClick(): void {
    if (this.hoveredObject && this.onObjectClick) {
      this.onObjectClick(this.hoveredObject);
    }
  }

  private handleResize(): void {
    const canvas = this.renderer.domElement;
    const parent = canvas.parentElement!;

    this.camera.aspect = parent.clientWidth / parent.clientHeight;
    this.camera.updateProjectionMatrix();

    this.renderer.setSize(parent.clientWidth, parent.clientHeight);
  }

  // ============================================================================
  // World Update
  // ============================================================================

  updateFromDOMSnapshot(snapshot: DOMSnapshot): void {
    // Map DOM to world model
    this.worldModel = this.semanticMapper.mapDOMToWorld(snapshot);

    // Clear existing meshes
    for (const mesh of this.objectMeshes.values()) {
      this.scene.remove(mesh);
    }
    this.objectMeshes.clear();

    // Create new meshes for world objects
    for (const worldObject of this.worldModel.objects) {
      this.createObjectMesh(worldObject);
    }

    // Add connections (navigation lines)
    this.createConnections();

    // Adjust camera to see the world
    this.adjustCameraToWorld();

    console.log(`Scene updated: ${this.worldModel.objects.length} objects`);
  }

  private createObjectMesh(worldObject: WorldObject): void {
    const renderer = this.renderers.get(worldObject.type);
    if (!renderer) {
      console.warn(`No renderer for type: ${worldObject.type}`);
      return;
    }

    try {
      const mesh = renderer.render(worldObject);
      this.objectMeshes.set(worldObject.id, mesh);
      this.scene.add(mesh);
    } catch (error) {
      console.error(`Failed to render object ${worldObject.id}:`, error);
    }
  }

  private createConnections(): void {
    if (!this.worldModel) return;

    const lineMaterial = new THREE.LineBasicMaterial({
      color: 0x4a5568,
      transparent: true,
      opacity: 0.3
    });

    for (const connection of this.worldModel.connections) {
      const fromMesh = this.objectMeshes.get(connection.fromId);
      const toMesh = this.objectMeshes.get(connection.toId);

      if (fromMesh && toMesh) {
        const points = [
          fromMesh.position.clone(),
          toMesh.position.clone()
        ];

        const geometry = new THREE.BufferGeometry().setFromPoints(points);
        const line = new THREE.Line(geometry, lineMaterial);
        this.scene.add(line);
      }
    }
  }

  private adjustCameraToWorld(): void {
    if (!this.worldModel) return;

    const bounds = this.worldModel.bounds;
    const center = new THREE.Vector3(
      (bounds.min.x + bounds.max.x) / 2,
      (bounds.min.y + bounds.max.y) / 2,
      (bounds.min.z + bounds.max.z) / 2
    );

    const size = new THREE.Vector3(
      bounds.max.x - bounds.min.x,
      bounds.max.y - bounds.min.y,
      bounds.max.z - bounds.min.z
    );

    const maxDimension = Math.max(size.x, size.y, size.z);
    const distance = maxDimension * 1.5;

    // Animate camera to new position
    this.controls.target.copy(center);
    this.camera.position.set(
      center.x + distance * 0.5,
      center.y + distance * 0.3,
      center.z + distance
    );

    this.controls.update();
  }

  // ============================================================================
  // Live State Updates
  // ============================================================================

  updateLiveState(liveState: LiveState): void {
    // Update form inputs
    for (const form of liveState.forms) {
      const object = this.semanticMapper.findObjectByDOMId(form.nodeId);
      if (object) {
        object.metadata.value = form.value;
        object.metadata.isFocused = form.isFocused;

        const mesh = this.objectMeshes.get(object.id);
        if (mesh) {
          const renderer = this.renderers.get(object.type);
          renderer?.update(object, mesh);
        }
      }
    }

    // Update selection (visual feedback)
    if (liveState.selection) {
      // Highlight selected text areas
      // This would require more sophisticated implementation
    }
  }

  // ============================================================================
  // Animation Loop
  // ============================================================================

  private animate(): void {
    requestAnimationFrame(() => this.animate());

    // Update controls
    if (this.controls && typeof this.controls.update === 'function') {
      this.controls.update();
    }

    // Animate portals
    this.animatePortals();

    // Update renderers that need continuous updates
    this.updateAnimatedRenderers();

    // Render
    this.renderer.render(this.scene, this.camera);
  }

  private animatePortals(): void {
    // Portal animation is handled in the PortalRenderer update method
    // Here we just trigger updates for portal-type objects
    if (!this.worldModel) return;

    const portals = this.worldModel.objects.filter(obj => obj.type === 'portal');
    for (const portal of portals) {
      const mesh = this.objectMeshes.get(portal.id);
      if (mesh) {
        const renderer = this.renderers.get('portal');
        renderer?.update(portal, mesh);
      }
    }
  }

  private updateAnimatedRenderers(): void {
    if (!this.worldModel) return;

    // Update screens (videos)
    const screens = this.worldModel.objects.filter(obj => obj.type === 'screen');
    for (const screen of screens) {
      const mesh = this.objectMeshes.get(screen.id);
      if (mesh) {
        const renderer = this.renderers.get('screen');
        renderer?.update(screen, mesh);
      }
    }

    // Update terminals (form inputs)
    const terminals = this.worldModel.objects.filter(obj => obj.type === 'terminal');
    for (const terminal of terminals) {
      const mesh = this.objectMeshes.get(terminal.id);
      if (mesh) {
        const renderer = this.renderers.get('terminal');
        renderer?.update(terminal, mesh);
      }
    }
  }

  // ============================================================================
  // Public API
  // ============================================================================

  setClickHandler(handler: (object: WorldObject) => void): void {
    this.onObjectClick = handler;
  }

  setHoverHandler(handler: (object: WorldObject | null) => void): void {
    this.onObjectHover = handler;
  }

  getHoveredObject(): WorldObject | null {
    return this.hoveredObject;
  }

  focusOnObject(objectId: string): void {
    const mesh = this.objectMeshes.get(objectId);
    if (!mesh) return;

    const target = mesh.position.clone();
    const offset = new THREE.Vector3(10, 5, 10);

    // Animate camera (simple approach)
    if (this.controls && typeof this.controls.target?.copy === 'function') {
      this.controls.target.copy(target);
    }
    this.camera.position.copy(target).add(offset);
    if (this.controls && typeof this.controls.update === 'function') {
      this.controls.update();
    }
  }

  resetView(): void {
    if (this.worldModel) {
      this.adjustCameraToWorld();
    }
  }

  private ensureControls(): any {
    if (!this.controls) {
      // Try to re-initialize controls if available
      const OrbitControlsClass = OrbitControls || (window as any).THREE?.OrbitControls;
      if (OrbitControlsClass && this.renderer && this.camera) {
        this.controls = new OrbitControlsClass(this.camera, this.renderer.domElement);
        this.controls.enableDamping = true;
        this.controls.dampingFactor = 0.05;
        this.controls.minDistance = 5;
        this.controls.maxDistance = 200;
      }
    }
    return this.controls;
  }

  dispose(): void {
    this.renderer.dispose();
    if (this.controls && typeof this.controls.dispose === 'function') {
      this.controls.dispose();
    }
  }
}
