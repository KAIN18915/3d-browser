/**
 * Global type declarations for THREE.js loaded via CDN.
 * THREE is provided as a global value at runtime (CDN script in index.html),
 * so we declare it as a value (any) and a namespace exposing the types we use.
 */

declare const THREE: any;

declare namespace THREE {
  type Object3D = any;
  type Group = any;
  type Mesh = any;
  type Material = any;
  type MeshBasicMaterial = any;
  type MeshStandardMaterial = any;
  type LineBasicMaterial = any;
  type Texture = any;
  type CanvasTexture = any;
  type Scene = any;
  type PerspectiveCamera = any;
  type WebGLRenderer = any;
  type Raycaster = any;
  type Vector2 = any;
  type Vector3 = any;
  type Color = any;
  type Line = any;
}
