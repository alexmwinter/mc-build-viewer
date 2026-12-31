import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { BlockTextureAtlas } from '../blocks/textureAtlas';
import type { BoxRegion, SchematicData, Vec3 } from '../schematic/types';
import { buildSchematicMeshes } from './meshBuilder';
import { fullSliceBounds, raycastSchematicDDA, type SliceBounds, type VoxelHit } from './raycastDDA';

export type ViewportToolMode = 'inspect' | 'pivot' | 'region';
export type CameraPreset = 'iso' | 'top' | 'north' | 'east' | 'reset';

export interface ViewportCallbacks {
  onHoverVoxel?: (hit: VoxelHit | null) => void;
  onSelectVoxel?: (hit: VoxelHit | null) => void;
  onRegionPickPoint?: (pos: Vec3) => void;
  onPivotChanged?: (pivot: Vec3) => void;
}

function createCardinalSprite(label: string, accent: boolean): THREE.Sprite {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, 64, 64);

  ctx.beginPath();
  ctx.arc(32, 32, 24, 0, Math.PI * 2);
  ctx.fillStyle = accent ? 'rgba(200, 109, 81, 0.92)' : 'rgba(26, 31, 39, 0.84)';
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = accent ? '#f4c0b0' : 'rgba(255,255,255,0.22)';
  ctx.stroke();

  ctx.fillStyle = '#f5f4f2';
  ctx.font = 'bold 26px Inter, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, 32, 33);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(1.15, 1.15, 1.15);
  return sprite;
}

interface CameraTween {
  startTime: number;
  duration: number;
  fromTarget: THREE.Vector3;
  toTarget: THREE.Vector3;
  fromPos: THREE.Vector3;
  toPos: THREE.Vector3;
}

export class VoxelViewportEngine {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private controls: OrbitControls;
  private atlas: BlockTextureAtlas;
  private callbacks: ViewportCallbacks;

  private opaqueMesh: THREE.Mesh;
  private cutoutMesh: THREE.Mesh;
  private transparentMesh: THREE.Mesh;
  private xrayGhostMesh: THREE.Mesh;
  private arrowLines: THREE.LineSegments;
  private floorGroup = new THREE.Group();

  private hoverBox: THREE.LineSegments;
  private selectBox: THREE.LineSegments;
  private regionBoxMesh: THREE.Mesh;
  private regionBoxEdges: THREE.LineSegments;

  // Visible 3D Pivot Reticle that fades in during orbit/pan/zoom/pivot selection
  private pivotGroup = new THREE.Group();
  private pivotMaterials: THREE.Material[] = [];
  private pivotLastActiveAt = 0;

  private schematic: SchematicData | null = null;
  private bounds: SliceBounds = { minX: 0, maxX: 0, minY: 0, maxY: 0, minZ: 0, maxZ: 0 };
  private hiddenBlockIds = new Set<string>();
  private xrayMode = false;
  private showDirectionArrows = true;
  private highlightedBlockId: string | null = null;
  private toolMode: ViewportToolMode = 'inspect';
  private theme: 'dark' | 'light' = 'dark';

  private rafId = 0;
  private lastFrameTime = performance.now();
  private resizeObserver: ResizeObserver;
  private pointerDownPos: { x: number; y: number; button: number } | null = null;
  private lastHoverKey: string | null = null;
  private cameraTween: CameraTween | null = null;
  private pressedKeys = new Set<string>();
  private unsubscribeAtlas: () => void;

  constructor(container: HTMLElement, atlas: BlockTextureAtlas, callbacks: ViewportCallbacks = {}) {
    this.container = container;
    this.atlas = atlas;
    this.callbacks = callbacks;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#0c0f14');

    const w = Math.max(1, container.clientWidth);
    const h = Math.max(1, container.clientHeight);
    this.camera = new THREE.PerspectiveCamera(44, w / h, 0.08, 1200);
    this.camera.position.set(16, 13, 18);

    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(w, h);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.container.appendChild(this.renderer.domElement);

    // Calibrated CAD / Voxel OrbitControls
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.12;
    this.controls.rotateSpeed = 0.78;
    this.controls.panSpeed = 0.9;
    this.controls.zoomSpeed = 1.05;
    this.controls.screenSpacePanning = true;
    this.controls.zoomToCursor = true;
    this.controls.minDistance = 0.6;
    this.controls.maxDistance = 420;
    this.controls.minPolarAngle = 0.04;
    this.controls.maxPolarAngle = Math.PI - 0.04;

    // Middle mouse button is reserved for quick Pivot Picking instead of dolly drag
    this.controls.mouseButtons = {
      LEFT: THREE.MOUSE.ROTATE,
      MIDDLE: null,
      RIGHT: THREE.MOUSE.PAN,
    };

    this.controls.addEventListener('start', () => {
      this.cameraTween = null;
      this.pulsePivotIndicator();
    });
    this.controls.addEventListener('change', () => {
      this.pivotGroup.position.copy(this.controls.target);
    });

    // Materials powered by our shared Vanilla + Procedural + Resource-Pack atlas
    const opaqueMat = new THREE.MeshBasicMaterial({
      map: this.atlas.texture,
      vertexColors: true,
    });
    const cutoutMat = new THREE.MeshBasicMaterial({
      map: this.atlas.texture,
      vertexColors: true,
      alphaTest: 0.45,
      side: THREE.DoubleSide,
    });
    const transMat = new THREE.MeshBasicMaterial({
      map: this.atlas.texture,
      vertexColors: true,
      transparent: true,
      opacity: 0.64,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const xrayMat = new THREE.MeshBasicMaterial({
      map: this.atlas.texture,
      vertexColors: true,
      transparent: true,
      opacity: 0.14,
      depthWrite: false,
    });
    const arrowMat = new THREE.LineBasicMaterial({
      vertexColors: true,
      depthTest: true,
    });

    this.opaqueMesh = new THREE.Mesh(new THREE.BufferGeometry(), opaqueMat);
    this.cutoutMesh = new THREE.Mesh(new THREE.BufferGeometry(), cutoutMat);
    this.cutoutMesh.renderOrder = 1;
    this.xrayGhostMesh = new THREE.Mesh(new THREE.BufferGeometry(), xrayMat);
    this.xrayGhostMesh.renderOrder = 2;
    this.transparentMesh = new THREE.Mesh(new THREE.BufferGeometry(), transMat);
    this.transparentMesh.renderOrder = 3;
    this.arrowLines = new THREE.LineSegments(new THREE.BufferGeometry(), arrowMat);
    this.arrowLines.renderOrder = 4;

    this.buildPivotReticle();

    this.scene.add(
      this.floorGroup,
      this.opaqueMesh,
      this.cutoutMesh,
      this.xrayGhostMesh,
      this.transparentMesh,
      this.arrowLines,
      this.pivotGroup
    );

    // Wireframe selection & hover cursors
    const unitEdges = new THREE.EdgesGeometry(new THREE.BoxGeometry(1.015, 1.015, 1.015));
    this.hoverBox = new THREE.LineSegments(
      unitEdges,
      new THREE.LineBasicMaterial({ color: 0x718ab6, transparent: true, opacity: 0.9 })
    );
    this.hoverBox.visible = false;
    this.hoverBox.renderOrder = 5;

    const selectEdges = new THREE.EdgesGeometry(new THREE.BoxGeometry(1.03, 1.03, 1.03));
    this.selectBox = new THREE.LineSegments(
      selectEdges,
      new THREE.LineBasicMaterial({ color: 0xc86d51 })
    );
    this.selectBox.visible = false;
    this.selectBox.renderOrder = 6;

    // 3D Region Selection Box
    this.regionBoxMesh = new THREE.Mesh(
      new THREE.BoxGeometry(1, 1, 1),
      new THREE.MeshBasicMaterial({
        color: 0xc86d51,
        transparent: true,
        opacity: 0.14,
        depthWrite: false,
      })
    );
    this.regionBoxMesh.visible = false;
    this.regionBoxMesh.renderOrder = 5;

    this.regionBoxEdges = new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1)),
      new THREE.LineBasicMaterial({ color: 0xd87c60 })
    );
    this.regionBoxEdges.visible = false;
    this.regionBoxEdges.renderOrder = 6;

    this.scene.add(this.hoverBox, this.selectBox, this.regionBoxMesh, this.regionBoxEdges);

    // Subscribe to atlas hydration updates (Vanilla textures arriving asynchronously)
    this.unsubscribeAtlas = this.atlas.subscribe(() => {
      this.atlas.texture.needsUpdate = true;
    });

    // Pointer & keyboard events
    const dom = this.renderer.domElement;
    dom.addEventListener('pointerdown', this.handlePointerDown);
    dom.addEventListener('pointermove', this.handlePointerMove);
    dom.addEventListener('pointerup', this.handlePointerUp);
    dom.addEventListener('pointerleave', this.handlePointerLeave);
    dom.addEventListener('dblclick', this.handleDoubleClick);
    dom.addEventListener('wheel', this.handleWheel, { passive: true });
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);

    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(this.container);

    this.animate();
  }

  private buildPivotReticle(): void {
    // Sleek 3D orbital pivot reticle (terracotta ring + crisp 3-axis crosshair)
    const ringGeo = new THREE.RingGeometry(0.28, 0.34, 32);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xd87c60,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      depthTest: false,
    });
    const ringXZ = new THREE.Mesh(ringGeo, ringMat);
    ringXZ.rotation.x = -Math.PI / 2;
    ringXZ.renderOrder = 9;

    const axisLen = 0.45;
    const crossGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(-axisLen, 0, 0),
      new THREE.Vector3(axisLen, 0, 0),
      new THREE.Vector3(0, -axisLen, 0),
      new THREE.Vector3(0, axisLen, 0),
      new THREE.Vector3(0, 0, -axisLen),
      new THREE.Vector3(0, 0, axisLen),
    ]);
    const crossMat = new THREE.LineBasicMaterial({
      color: 0xf1f0ee,
      transparent: true,
      opacity: 0,
      depthTest: false,
    });
    const crossLines = new THREE.LineSegments(crossGeo, crossMat);
    crossLines.renderOrder = 9;

    const dotGeo = new THREE.SphereGeometry(0.065, 12, 12);
    const dotMat = new THREE.MeshBasicMaterial({
      color: 0xc86d51,
      transparent: true,
      opacity: 0,
      depthTest: false,
    });
    const dot = new THREE.Mesh(dotGeo, dotMat);
    dot.renderOrder = 10;

    this.pivotMaterials = [ringMat, crossMat, dotMat];
    this.pivotGroup.add(ringXZ, crossLines, dot);
  }

  private pulsePivotIndicator(): void {
    this.pivotLastActiveAt = performance.now();
  }

  public setTheme(theme: 'dark' | 'light'): void {
    this.theme = theme;
    this.scene.background = new THREE.Color(theme === 'dark' ? '#0c0f14' : '#e7e4df');
    this.rebuildFloorGrid(theme);
  }

  public setToolMode(mode: ViewportToolMode): void {
    this.toolMode = mode;
  }

  public setSchematic(schematic: SchematicData, resetCamera = true): void {
    this.schematic = schematic;
    this.bounds = fullSliceBounds(schematic);
    this.rebuildFloorGrid(this.theme);
    this.rebuildMeshes();
    if (resetCamera) {
      this.applyCameraPreset('iso', false);
    }
  }

  public updateRenderOptions(opts: {
    bounds: SliceBounds;
    hiddenBlockIds: Set<string>;
    xrayMode: boolean;
    showDirectionArrows: boolean;
    highlightedBlockId: string | null;
  }): void {
    this.bounds = opts.bounds;
    this.hiddenBlockIds = opts.hiddenBlockIds;
    this.xrayMode = opts.xrayMode;
    this.showDirectionArrows = opts.showDirectionArrows;
    this.highlightedBlockId = opts.highlightedBlockId;
    this.rebuildMeshes();
  }

  public setSelectedVoxel(pos: Vec3 | null): void {
    if (!pos) {
      this.selectBox.visible = false;
      return;
    }
    this.selectBox.position.set(pos.x + 0.5, pos.y + 0.5, pos.z + 0.5);
    this.selectBox.visible = true;
  }

  public setRegionBox(region: BoxRegion | null): void {
    if (!region) {
      this.regionBoxMesh.visible = false;
      this.regionBoxEdges.visible = false;
      return;
    }
    const sx = region.max.x - region.min.x + 1.02;
    const sy = region.max.y - region.min.y + 1.02;
    const sz = region.max.z - region.min.z + 1.02;
    const cx = (region.min.x + region.max.x + 1) / 2;
    const cy = (region.min.y + region.max.y + 1) / 2;
    const cz = (region.min.z + region.max.z + 1) / 2;

    this.regionBoxMesh.position.set(cx, cy, cz);
    this.regionBoxMesh.scale.set(sx, sy, sz);
    this.regionBoxMesh.visible = true;

    this.regionBoxEdges.position.set(cx, cy, cz);
    this.regionBoxEdges.scale.set(sx, sy, sz);
    this.regionBoxEdges.visible = true;
  }

  private startTween(toTarget: THREE.Vector3, toPos: THREE.Vector3, duration = 240): void {
    this.cameraTween = {
      startTime: performance.now(),
      duration,
      fromTarget: this.controls.target.clone(),
      toTarget: toTarget.clone(),
      fromPos: this.camera.position.clone(),
      toPos: toPos.clone(),
    };
    this.pulsePivotIndicator();
  }

  /** Smoothly relocates the orbit pivot to a specific voxel without jarring camera jumps */
  public setPivotToVoxel(pos: Vec3, bringCloser = false): void {
    const newTarget = new THREE.Vector3(pos.x + 0.5, pos.y + 0.5, pos.z + 0.5);
    const delta = newTarget.clone().sub(this.controls.target);
    let newCamPos = this.camera.position.clone().add(delta);

    if (bringCloser) {
      const offset = newCamPos.clone().sub(newTarget);
      const dist = Math.min(Math.max(3.5, offset.length()), 9.5);
      offset.normalize().multiplyScalar(dist);
      newCamPos = newTarget.clone().add(offset);
    }

    this.startTween(newTarget, newCamPos, 240);
    this.callbacks.onPivotChanged?.(pos);
  }

  public focusOnVoxel(pos: Vec3): void {
    this.setPivotToVoxel(pos, true);
  }

  public centerPivotOnBuild(): void {
    if (!this.schematic) return;
    const cx = Math.floor(this.schematic.width / 2);
    const cy = Math.floor(this.schematic.height / 2);
    const cz = Math.floor(this.schematic.length / 2);
    const center = new THREE.Vector3(
      this.schematic.width / 2,
      this.schematic.height / 2,
      this.schematic.length / 2
    );
    const delta = center.clone().sub(this.controls.target);
    this.startTween(center, this.camera.position.clone().add(delta), 240);
    this.callbacks.onPivotChanged?.({ x: cx, y: cy, z: cz });
  }

  public applyCameraPreset(preset: CameraPreset, animate = true): void {
    if (!this.schematic) return;
    const cx = this.schematic.width / 2;
    const cy = this.schematic.height / 2;
    const cz = this.schematic.length / 2;
    const radius = Math.max(this.schematic.width, this.schematic.height, this.schematic.length, 6);
    const dist = radius * 1.6;

    const target = new THREE.Vector3(cx, cy, cz);
    const pos = new THREE.Vector3();

    switch (preset) {
      case 'iso':
      case 'reset':
        pos.set(cx + dist * 0.78, cy + dist * 0.62, cz + dist * 0.85);
        break;
      case 'top':
        pos.set(cx, cy + dist * 1.35, cz + 0.02);
        break;
      case 'north':
        pos.set(cx, cy + dist * 0.16, cz + dist * 1.25);
        break;
      case 'east':
        pos.set(cx + dist * 1.25, cy + dist * 0.16, cz);
        break;
    }

    if (animate) {
      this.startTween(target, pos, 260);
    } else {
      this.cameraTween = null;
      this.controls.target.copy(target);
      this.camera.position.copy(pos);
      this.controls.update();
      this.pivotGroup.position.copy(target);
    }
    this.callbacks.onPivotChanged?.({ x: Math.floor(cx), y: Math.floor(cy), z: Math.floor(cz) });
  }

  private rebuildMeshes(): void {
    if (!this.schematic) return;
    const built = buildSchematicMeshes(this.schematic, this.atlas, {
      bounds: this.bounds,
      hiddenBlockIds: this.hiddenBlockIds,
      xrayMode: this.xrayMode,
      showDirectionArrows: this.showDirectionArrows,
      highlightedBlockId: this.highlightedBlockId,
    });

    this.opaqueMesh.geometry.dispose();
    this.opaqueMesh.geometry = built.opaqueGeometry;

    this.cutoutMesh.geometry.dispose();
    this.cutoutMesh.geometry = built.cutoutGeometry;

    this.transparentMesh.geometry.dispose();
    this.transparentMesh.geometry = built.transparentGeometry;

    this.xrayGhostMesh.geometry.dispose();
    this.xrayGhostMesh.geometry = built.xrayGhostGeometry;

    this.arrowLines.geometry.dispose();
    this.arrowLines.geometry = built.arrowGeometry;
  }

  private rebuildFloorGrid(theme: 'dark' | 'light'): void {
    this.clearGroup(this.floorGroup);
    const w = this.schematic?.width ?? 12;
    const l = this.schematic?.length ?? 12;
    const size = Math.max(w, l, 12) + 8;
    const divisions = Math.min(size, 64);

    const grid = new THREE.GridHelper(
      size,
      divisions,
      theme === 'dark' ? 0x2c3442 : 0xb5afa6,
      theme === 'dark' ? 0x191e26 : 0xd3cec7
    );
    grid.position.set(w / 2, -0.01, l / 2);
    this.floorGroup.add(grid);

    const fpGeo = new THREE.EdgesGeometry(new THREE.BoxGeometry(w, 0.02, l));
    const fpLines = new THREE.LineSegments(
      fpGeo,
      new THREE.LineBasicMaterial({ color: 0x718ab6, transparent: true, opacity: 0.65 })
    );
    fpLines.position.set(w / 2, 0, l / 2);
    this.floorGroup.add(fpLines);

    const pad = 2.2;
    const north = createCardinalSprite('N', true);
    north.position.set(w / 2, 0.35, -pad);
    const south = createCardinalSprite('S', false);
    south.position.set(w / 2, 0.35, l + pad);
    const east = createCardinalSprite('E', false);
    east.position.set(w + pad, 0.35, l / 2);
    const west = createCardinalSprite('W', false);
    west.position.set(-pad, 0.35, l / 2);

    this.floorGroup.add(north, south, east, west);
  }

  private clearGroup(group: THREE.Group): void {
    while (group.children.length > 0) {
      const child = group.children[0];
      group.remove(child);
      if (child instanceof THREE.Mesh || child instanceof THREE.LineSegments) {
        child.geometry.dispose();
        if (Array.isArray(child.material)) {
          child.material.forEach((m) => m.dispose());
        } else {
          child.material.dispose();
        }
      } else if (child instanceof THREE.Sprite) {
        child.material.map?.dispose();
        child.material.dispose();
      }
    }
  }

  private pickVoxelAtClient(clientX: number, clientY: number): VoxelHit | null {
    if (!this.schematic) return null;
    const rect = this.renderer.domElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;

    const ndcX = ((clientX - rect.left) / rect.width) * 2 - 1;
    const ndcY = -((clientY - rect.top) / rect.height) * 2 + 1;

    const raycaster = new THREE.Raycaster();
    raycaster.setFromCamera(new THREE.Vector2(ndcX, ndcY), this.camera);

    const o = raycaster.ray.origin;
    const d = raycaster.ray.direction;

    return raycastSchematicDDA(
      this.schematic,
      { origin: [o.x, o.y, o.z], direction: [d.x, d.y, d.z] },
      this.bounds,
      this.hiddenBlockIds
    );
  }

  private handlePointerDown = (e: PointerEvent): void => {
    // Support Shift + Left-drag as Pan (familiar to Blender/CAD users)
    if (e.button === 0) {
      this.controls.mouseButtons.LEFT = e.shiftKey ? THREE.MOUSE.PAN : THREE.MOUSE.ROTATE;
    }

    // Middle-click directly sets orbit pivot on the clicked block
    if (e.button === 1) {
      e.preventDefault();
      const hit = this.pickVoxelAtClient(e.clientX, e.clientY);
      if (hit) {
        this.setPivotToVoxel({ x: hit.x, y: hit.y, z: hit.z }, false);
      }
      return;
    }

    if (e.button === 0) {
      this.pointerDownPos = { x: e.clientX, y: e.clientY, button: e.button };
    }
  };

  private handlePointerMove = (e: PointerEvent): void => {
    // Skip expensive hover raycasting while orbiting/panning to keep motion silky smooth
    if (e.buttons !== 0) {
      this.hoverBox.visible = false;
      this.pulsePivotIndicator();
      return;
    }

    const hit = this.pickVoxelAtClient(e.clientX, e.clientY);
    const key = hit ? `${hit.x},${hit.y},${hit.z}` : null;
    if (key !== this.lastHoverKey) {
      this.lastHoverKey = key;
      if (hit) {
        this.hoverBox.position.set(hit.x + 0.5, hit.y + 0.5, hit.z + 0.5);
        this.hoverBox.visible = true;
      } else {
        this.hoverBox.visible = false;
      }
      this.callbacks.onHoverVoxel?.(hit);
    }
  };

  private handlePointerUp = (e: PointerEvent): void => {
    // Restore default left-button orbit after any Shift-pan
    this.controls.mouseButtons.LEFT = THREE.MOUSE.ROTATE;

    if (e.button !== 0 || !this.pointerDownPos) return;
    const dx = e.clientX - this.pointerDownPos.x;
    const dy = e.clientY - this.pointerDownPos.y;
    this.pointerDownPos = null;

    if (Math.hypot(dx, dy) > 5) return;

    const hit = this.pickVoxelAtClient(e.clientX, e.clientY);
    if (this.toolMode === 'pivot') {
      if (hit) {
        this.setPivotToVoxel({ x: hit.x, y: hit.y, z: hit.z }, false);
        this.callbacks.onSelectVoxel?.(hit);
      }
    } else if (this.toolMode === 'region') {
      if (hit) {
        this.callbacks.onRegionPickPoint?.({ x: hit.x, y: hit.y, z: hit.z });
      }
    } else {
      this.callbacks.onSelectVoxel?.(hit);
    }
  };

  private handleDoubleClick = (e: MouseEvent): void => {
    const hit = this.pickVoxelAtClient(e.clientX, e.clientY);
    if (hit) {
      this.setPivotToVoxel({ x: hit.x, y: hit.y, z: hit.z }, false);
      this.callbacks.onSelectVoxel?.(hit);
    }
  };

  private handleWheel = (): void => {
    this.cameraTween = null;
    this.pulsePivotIndicator();
  };

  private handlePointerLeave = (): void => {
    this.hoverBox.visible = false;
    this.lastHoverKey = null;
    this.callbacks.onHoverVoxel?.(null);
  };

  private handleKeyDown = (e: KeyboardEvent): void => {
    const target = e.target as HTMLElement | null;
    if (
      target &&
      (target.tagName === 'INPUT' ||
        target.tagName === 'TEXTAREA' ||
        target.tagName === 'SELECT')
    ) {
      return;
    }
    const k = e.key.toLowerCase();
    if (['w', 'a', 's', 'd', 'q', 'e'].includes(k)) {
      this.pressedKeys.add(k);
    }
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    this.pressedKeys.delete(e.key.toLowerCase());
  };

  private resize(): void {
    const w = Math.max(1, this.container.clientWidth);
    const h = Math.max(1, this.container.clientHeight);
    if (w <= 0 || h <= 0) return;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  }

  private applyKeyboardGlide(dt: number): void {
    if (this.pressedKeys.size === 0) return;

    const dist = this.camera.position.distanceTo(this.controls.target);
    const speed = Math.max(4, dist * 0.65) * dt;

    const forward = new THREE.Vector3();
    this.camera.getWorldDirection(forward);
    forward.y = 0;
    if (forward.lengthSq() > 1e-6) forward.normalize();

    const right = new THREE.Vector3().crossVectors(forward, new THREE.Vector3(0, 1, 0)).normalize();
    const move = new THREE.Vector3();

    if (this.pressedKeys.has('w')) move.addScaledVector(forward, speed);
    if (this.pressedKeys.has('s')) move.addScaledVector(forward, -speed);
    if (this.pressedKeys.has('d')) move.addScaledVector(right, speed);
    if (this.pressedKeys.has('a')) move.addScaledVector(right, -speed);
    if (this.pressedKeys.has('e')) move.y += speed * 0.85;
    if (this.pressedKeys.has('q')) move.y -= speed * 0.85;

    if (move.lengthSq() > 0) {
      this.cameraTween = null;
      this.camera.position.add(move);
      this.controls.target.add(move);
      this.pulsePivotIndicator();
    }
  }

  private animate = (): void => {
    this.rafId = requestAnimationFrame(this.animate);
    const now = performance.now();
    const dt = Math.min(0.05, (now - this.lastFrameTime) / 1000);
    this.lastFrameTime = now;

    // Update eased camera transition if active
    if (this.cameraTween) {
      const elapsed = now - this.cameraTween.startTime;
      const t = Math.min(1, elapsed / this.cameraTween.duration);
      const ease = 1 - Math.pow(1 - t, 3);
      this.controls.target.lerpVectors(this.cameraTween.fromTarget, this.cameraTween.toTarget, ease);
      this.camera.position.lerpVectors(this.cameraTween.fromPos, this.cameraTween.toPos, ease);
      if (t >= 1) {
        this.cameraTween = null;
      }
    }

    this.applyKeyboardGlide(dt);
    this.controls.update();

    // Update fading 3D pivot reticle opacity & distance-consistent scale
    this.pivotGroup.position.copy(this.controls.target);
    const camDist = this.camera.position.distanceTo(this.controls.target);
    const reticleScale = Math.max(0.45, Math.min(2.2, camDist * 0.065));
    this.pivotGroup.scale.setScalar(reticleScale);

    const idleMs = now - this.pivotLastActiveAt;
    const targetOpacity = idleMs < 650 ? 0.9 : Math.max(0, 0.9 * (1 - (idleMs - 650) / 550));
    this.pivotGroup.visible = targetOpacity > 0.01;
    for (const mat of this.pivotMaterials) {
      if ('opacity' in mat) {
        (mat as THREE.MeshBasicMaterial).opacity = targetOpacity;
      }
    }

    this.renderer.render(this.scene, this.camera);
  };

  public dispose(): void {
    cancelAnimationFrame(this.rafId);
    this.unsubscribeAtlas();
    this.resizeObserver.disconnect();
    const dom = this.renderer.domElement;
    dom.removeEventListener('pointerdown', this.handlePointerDown);
    dom.removeEventListener('pointermove', this.handlePointerMove);
    dom.removeEventListener('pointerup', this.handlePointerUp);
    dom.removeEventListener('pointerleave', this.handlePointerLeave);
    dom.removeEventListener('dblclick', this.handleDoubleClick);
    dom.removeEventListener('wheel', this.handleWheel);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);

    this.controls.dispose();
    this.opaqueMesh.geometry.dispose();
    this.cutoutMesh.geometry.dispose();
    this.transparentMesh.geometry.dispose();
    this.xrayGhostMesh.geometry.dispose();
    this.arrowLines.geometry.dispose();
    this.clearGroup(this.floorGroup);
    this.clearGroup(this.pivotGroup);
    this.renderer.dispose();
    dom.remove();
  }
}
