(function () {
  const state = {
    scene: null,
    camera: null,
    renderer: null,
    root: null,
    objects: [],
    hovered: null,
    snapshot: null,
    nodeGroups: new Map(),
    previews: {},
    activeInputNode: null,
    inputSyncTimer: null,
    position: { x: 0, y: 2, z: 105 },
    yaw: Math.PI,
    pitch: 0,
    keys: new Set(),
    pointerLocked: false,
    moveSpeed: 14,
    sprintMultiplier: 1.75,
    lookSensitivity: 0.0022,
    lastFrameTime: performance.now(),
    _forward: null,
    _right: null,
    _move: null
  };

  const colors = {
    building: 0x4a5568,
    room: 0x718096,
    corridor: 0xed8936,
    signboard: 0xf6ad55,
    label: 0xe2e8f0,
    portal: 0x4299e1,
    exhibit: 0x3182ce,
    screen: 0x3182ce,
    terminal: 0x48bb78,
    external: 0x6b46c1,
    decoration: 0x2d3748
  };

  const tagMap = {
    html: 'building',
    body: 'building',
    main: 'building',
    section: 'room',
    article: 'room',
    div: 'room',
    nav: 'corridor',
    header: 'corridor',
    footer: 'corridor',
    h1: 'signboard',
    h2: 'signboard',
    h3: 'signboard',
    h4: 'signboard',
    h5: 'signboard',
    h6: 'signboard',
    p: 'label',
    li: 'label',
    span: 'label',
    a: 'portal',
    button: 'portal',
    input: 'terminal',
    textarea: 'terminal',
    select: 'terminal',
    form: 'room',
    img: 'exhibit',
    picture: 'exhibit',
    canvas: 'exhibit',
    video: 'screen',
    iframe: 'external'
  };

  /** B案: DOM階層＋非重複グリッド（2D座標は使わない） */
  const DOM_LAYOUT = {
    gap: 3.2,
    padding: 2.5,
    maxDepth: 12,
    maxNodes: 400,
    maxChildren: 18,
    maxRoots: 24,
    minSize: 4,
    maxFootprint: 38,
    minCellW: 2.8,
    minCellD: 2.2
  };

  const SKIP_TAGS = new Set([
    'script', 'style', 'link', 'meta', 'noscript', 'head', 'template', 'br', 'hr', 'wbr'
  ]);

  const STRUCTURAL_TAGS = new Set([
    'main', 'section', 'article', 'div', 'aside', 'nav', 'header', 'footer',
    'form', 'ul', 'ol', 'table', 'fieldset', 'dialog', 'details', 'figure'
  ]);

  const LEAF_TAGS = new Set([
    'a', 'button', 'input', 'textarea', 'select', 'img', 'video', 'iframe', 'canvas',
    'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'p', 'li', 'label', 'summary', 'blockquote'
  ]);

  function $(id) {
    return document.getElementById(id);
  }

  function setStatus(text) {
    const el = $('status-text');
    if (el) el.textContent = text;
  }

  function setObjectCount(count) {
    const el = $('object-count');
    if (el) el.textContent = String(count);
  }

  function updatePageInfo(title) {
    const el = $('page-info');
    if (el) el.textContent = title || 'Untitled';
  }

  function initScene() {
    const container = $('scene-container');
    if (!container) return;

    state.scene = new THREE.Scene();
    state.scene.background = new THREE.Color(0x0f0f23);
    state.scene.fog = new THREE.FogExp2(0x0f0f23, 0.0045);

    state.camera = new THREE.PerspectiveCamera(
      60,
      Math.max(container.clientWidth, 1) / Math.max(container.clientHeight, 1),
      0.1,
      2000
    );

    state.renderer = new THREE.WebGLRenderer({ antialias: true });
    state.renderer.setSize(container.clientWidth, container.clientHeight);
    state.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    container.appendChild(state.renderer.domElement);

    state.root = new THREE.Group();
    state.scene.add(state.root);

    state.scene.add(new THREE.AmbientLight(0xffffff, 0.55));
    const light = new THREE.DirectionalLight(0xffffff, 0.85);
    light.position.set(35, 80, 50);
    state.scene.add(light);

    const grid = new THREE.GridHelper(320, 64, 0x2d3748, 0x1a202c);
    grid.position.y = 0.02;
    state.scene.add(grid);

    state._forward = new THREE.Vector3();
    state._right = new THREE.Vector3();
    state._move = new THREE.Vector3();
    state._up = new THREE.Vector3(0, 1, 0);

    setupFirstPersonControls(container);
    applyCameraTransform();
    state.lastFrameTime = performance.now();
    animate(state.lastFrameTime);
  }

  function isTypingInUI() {
    const el = document.activeElement;
    if (!el) return false;
    const tag = el.tagName;
    return tag === 'INPUT' || tag === 'TEXTAREA' || el.isContentEditable;
  }

  function setupFirstPersonControls(container) {
    const canvas = () => state.renderer?.domElement;

    container.addEventListener('click', () => {
      if (isTypingInUI()) return;
      const el = canvas();
      if (!el || document.pointerLockElement === el) return;
      el.requestPointerLock?.();
    });

    document.addEventListener('pointerlockchange', () => {
      const el = canvas();
      state.pointerLocked = el && document.pointerLockElement === el;
      container.classList.toggle('fps-active', state.pointerLocked);
      if (state.pointerLocked) {
        setStatus('First-person mode — WASD move, E interact, Esc unlock mouse');
      }
    });

    document.addEventListener('mousemove', (event) => {
      if (!state.pointerLocked) return;
      state.yaw -= event.movementX * state.lookSensitivity;
      state.pitch -= event.movementY * state.lookSensitivity;
      const limit = Math.PI / 2 - 0.02;
      state.pitch = Math.max(-limit, Math.min(limit, state.pitch));
      applyCameraTransform();
    });

    const keyMap = {
      KeyW: 'w', KeyA: 'a', KeyS: 's', KeyD: 'd',
      ArrowUp: 'w', ArrowLeft: 'a', ArrowDown: 's', ArrowRight: 'd',
      Space: 'space',
      ShiftLeft: 'shift', ShiftRight: 'shift',
      ControlLeft: 'ctrl', ControlRight: 'ctrl'
    };

    window.addEventListener('keydown', (event) => {
      if (isTypingInUI()) return;
      const code = keyMap[event.code];
      if (code) {
        state.keys.add(code);
        event.preventDefault();
      }
      if (event.code === 'KeyE') {
        interactAtCrosshair();
        event.preventDefault();
      }
    });

    window.addEventListener('keyup', (event) => {
      const code = keyMap[event.code];
      if (code) state.keys.delete(code);
    });

    window.addEventListener('blur', () => state.keys.clear());

    window.addEventListener('resize', () => {
      const width = Math.max(container.clientWidth, 1);
      const height = Math.max(container.clientHeight, 1);
      state.camera.aspect = width / height;
      state.camera.updateProjectionMatrix();
      state.renderer.setSize(width, height);
    });
  }

  function applyCameraTransform() {
    state.camera.position.set(state.position.x, state.position.y, state.position.z);
    state.camera.rotation.order = 'YXZ';
    state.camera.rotation.y = state.yaw;
    state.camera.rotation.x = state.pitch;
    state.camera.rotation.z = 0;
  }

  function updateMovement(dt) {
    if (!state.keys.size) return;

    state.camera.getWorldDirection(state._forward);
    state._forward.y = 0;
    if (state._forward.lengthSq() < 1e-6) {
      state._forward.set(-Math.sin(state.yaw), 0, -Math.cos(state.yaw));
    } else {
      state._forward.normalize();
    }

    state._right.crossVectors(state._forward, state._up).normalize();
    state._move.set(0, 0, 0);

    if (state.keys.has('w')) state._move.add(state._forward);
    if (state.keys.has('s')) state._move.sub(state._forward);
    if (state.keys.has('d')) state._move.add(state._right);
    if (state.keys.has('a')) state._move.sub(state._right);
    if (state.keys.has('space')) state._move.y += 1;
    if (state.keys.has('ctrl')) state._move.y -= 1;

    if (state._move.lengthSq() === 0) return;

    state._move.normalize();
    const horizontal = state.keys.has('w') || state.keys.has('a') || state.keys.has('s') || state.keys.has('d');
    const sprint = horizontal && state.keys.has('shift');
    const speed = state.moveSpeed * (sprint ? state.sprintMultiplier : 1);
    state.position.x += state._move.x * speed * dt;
    state.position.y += state._move.y * speed * dt;
    state.position.z += state._move.z * speed * dt;

    state.position.y = Math.max(1, Math.min(48, state.position.y));
    applyCameraTransform();
  }

  function pickObjectAtNdc(ndcX, ndcY) {
    const mouse = new THREE.Vector2(ndcX, ndcY);
    const raycaster = new THREE.Raycaster();
    raycaster.setFromCamera(mouse, state.camera);
    const hits = raycaster.intersectObjects(state.objects, true);
    if (!hits.length) return null;
    let target = hits[0].object;
    while (target && !target.userData.node) target = target.parent;
    return target || null;
  }

  function isTextInputField(node, kind) {
    const tag = (node.tagName || '').toLowerCase();
    if (tag === 'textarea' || tag === 'select') return true;
    if (tag === 'input') {
      const type = (node.attributes?.type || 'text').toLowerCase();
      return !['button', 'submit', 'reset', 'checkbox', 'radio', 'file', 'hidden', 'image', 'color'].includes(type);
    }
    return kind === 'terminal' && node.isInteractive;
  }

  function interactAtCrosshair() {
    const object = pickObjectAtNdc(0, 0);
    if (!object) {
      setStatus('Nothing in crosshair (E to interact)');
      return;
    }
    const node = object.userData.node;
    if (!node) return;
    const kind = object.userData.kind;

    if (isTextInputField(node, kind)) {
      openInputPanel(node);
      return;
    }

    if (node.isClickable || node.isInteractive || kind === 'portal') {
      window.electronAPI?.clickElement(node.id);
      setStatus(`Activated <${node.tagName}>`);
    } else {
      setStatus(`<${node.tagName}> is not interactive`);
    }
  }

  function openInputPanel(node) {
    state.activeInputNode = node;
    document.exitPointerLock?.();
    $('scene-container')?.classList.remove('fps-active');

    const panel = $('input-panel');
    const field = $('input-field');
    const area = $('input-textarea');
    const title = $('input-panel-title');
    const tag = (node.tagName || 'input').toLowerCase();
    const useTextarea = tag === 'textarea';

    if (title) {
      title.textContent = `Edit <${tag}> — synced to 2D page`;
    }
    if (field) {
      field.style.display = useTextarea ? 'none' : 'block';
      field.value = getLiveFormValue(node.id) || node.attributes?.value || '';
      field.placeholder = node.attributes?.placeholder || 'Type here...';
    }
    if (area) {
      area.style.display = useTextarea ? 'block' : 'none';
      area.value = getLiveFormValue(node.id) || node.textContent || '';
      area.placeholder = node.attributes?.placeholder || 'Type here...';
    }

    panel?.classList.add('active');
    (useTextarea ? area : field)?.focus();
    window.electronAPI?.focusElement(node.id);
    setStatus(`Editing <${tag}> — changes apply to invisible browser`);
  }

  function closeInputPanel() {
    const node = state.activeInputNode;
    state.activeInputNode = null;
    $('input-panel')?.classList.remove('active');
    if (node?.id) window.electronAPI?.blurElement(node.id);
  }

  function getLiveFormValue(nodeId) {
    const forms = state.lastLiveState?.forms;
    if (!forms) return '';
    const row = forms.find((f) => f.nodeId === nodeId);
    return row?.value ?? '';
  }

  function getActiveInputValue() {
    const node = state.activeInputNode;
    if (!node) return '';
    const tag = (node.tagName || '').toLowerCase();
    if (tag === 'textarea') return $('input-textarea')?.value ?? '';
    return $('input-field')?.value ?? '';
  }

  async function syncInputToPage() {
    const node = state.activeInputNode;
    if (!node || !window.electronAPI) return;
    await window.electronAPI.setInputValue(node.id, getActiveInputValue());
  }

  function scheduleInputSync() {
    if (state.inputSyncTimer) clearTimeout(state.inputSyncTimer);
    state.inputSyncTimer = setTimeout(() => {
      state.inputSyncTimer = null;
      syncInputToPage();
    }, 280);
  }

  async function submitInputPanel() {
    await syncInputToPage();
    const node = state.activeInputNode;
    closeInputPanel();
    if (node) setStatus(`Submitted <${node.tagName}>`);
  }

  function clearWorld() {
    while (state.root.children.length) {
      const child = state.root.children.pop();
      child.traverse((object) => {
        if (object.geometry) object.geometry.dispose?.();
        if (object.material) {
          if (Array.isArray(object.material)) object.material.forEach((m) => m.dispose?.());
          else object.material.dispose?.();
        }
      });
    }
    state.objects = [];
    state.nodeGroups.clear();
    state.previews = {};
  }

  function renderSnapshot(snapshot) {
    state.snapshot = snapshot;
    state.renderedCount = 0;
    clearWorld();

    const pageBounds = calcPageBounds(snapshot.rootNode, snapshot.viewport);
    state.pageBounds = pageBounds;

    buildPageGround(snapshot.title || snapshot.url, pageBounds);

    const roots = findLayoutRoots(snapshot.rootNode);
    const rootPlans = roots.map((child) => planDomNode(child, 1)).filter(Boolean);
    const rootPlacements = layoutRootStrip(rootPlans);

    let townMaxZ = 0;
    rootPlacements.forEach(({ plan, x, z }) => {
      buildFromPlan(plan, state.root, 1, { x, y: 0, z });
      townMaxZ = Math.max(townMaxZ, z + plan.dim.d / 2);
    });

    setSpawnAtTownEdge(townMaxZ);
    applyCameraTransform();
    setObjectCount(state.renderedCount);
    updatePageInfo(snapshot.title || snapshot.url);
    setStatus(`DOM town: ${state.renderedCount} nodes (grid layout) — loading 2D previews…`);
    applyElementPreviews(state.previews);
  }

  function getNodeKind(node) {
    return tagMap[(node.tagName || '').toLowerCase()] || 'decoration';
  }

  function calcPageBounds(root, viewport) {
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;

    function walk(n) {
      if (!n) return;
      if (n.isVisible && n.boundingRect?.width > 0 && n.boundingRect?.height > 0) {
        const r = n.boundingRect;
        minX = Math.min(minX, r.left);
        maxX = Math.max(maxX, r.right);
        minY = Math.min(minY, r.top);
        maxY = Math.max(maxY, r.bottom);
      }
      (n.children || []).forEach(walk);
    }

    walk(root);
    if (!Number.isFinite(minX)) {
      const w = viewport?.width || 1280;
      const h = viewport?.height || 800;
      return { minX: 0, maxX: w, minY: 0, maxY: h };
    }
    return { minX, maxX, minY, maxY };
  }

  function findLayoutRoots(root) {
    let body = root;
    if ((body.tagName || '').toLowerCase() === 'html') {
      body = (body.children || []).find((c) => (c.tagName || '').toLowerCase() === 'body') || body;
    }
    const tag = (body.tagName || '').toLowerCase();
    const candidates = tag === 'body' ? body.children || [] : [body];

    return candidates
      .filter((c) => shouldRenderNode(c, 1))
      .sort(
        (a, b) =>
          a.boundingRect.top - b.boundingRect.top ||
          a.boundingRect.left - b.boundingRect.left
      )
      .slice(0, DOM_LAYOUT.maxRoots);
  }

  function shouldRenderNode(node, depth) {
    if (!node?.isVisible) return false;
    const tag = (node.tagName || '').toLowerCase();
    if (SKIP_TAGS.has(tag) || tag === 'html' || tag === 'body') return false;
    const r = node.boundingRect;
    if (!r || r.width < DOM_LAYOUT.minSize || r.height < DOM_LAYOUT.minSize) return false;
    if (depth > DOM_LAYOUT.maxDepth) return false;
    if (state.renderedCount >= DOM_LAYOUT.maxNodes) return false;
    return true;
  }

  function getRenderableChildren(node, depth) {
    return (node.children || [])
      .filter((c) => shouldRenderNode(c, depth + 1))
      .slice(0, DOM_LAYOUT.maxChildren);
  }

  function isLeafNode(node, depth) {
    const tag = (node.tagName || '').toLowerCase();
    if (LEAF_TAGS.has(tag)) return true;
    const kind = getNodeKind(node);
    if (['portal', 'terminal', 'exhibit', 'screen', 'external', 'signboard', 'label'].includes(kind)) {
      return true;
    }
    const kids = getRenderableChildren(node, depth);
    if (!kids.length) return true;
    if (!STRUCTURAL_TAGS.has(tag)) return true;
    const area = node.boundingRect.width * node.boundingRect.height;
    return area < 12000 && kids.length <= 2;
  }

  function setSpawnAtTownEdge(townMaxZ) {
    state.position = { x: 0, y: 2.5, z: townMaxZ + 18 };
    state.yaw = Math.PI;
    state.pitch = 0;
  }

  function clampFootprint(value) {
    return Math.min(Math.max(value, DOM_LAYOUT.minCellW), DOM_LAYOUT.maxFootprint);
  }

  function inferLayoutMode(node, childPlans) {
    const tag = (node.tagName || '').toLowerCase();
    const style = node.computedStyle || {};

    if (tag === 'nav' || tag === 'ul' || tag === 'ol' || tag === 'header' || tag === 'footer') return 'row';
    if (tag === 'table' || tag === 'tr') return 'grid';
    if (style.flexDirection === 'row' || style.flexDirection === 'row-reverse') return 'row';
    if (style.display === 'inline' || style.display === 'inline-flex' || style.display === 'inline-block') {
      return 'row';
    }
    if (childPlans.length <= 3) return 'column';
    if (childPlans.length <= 8 && childPlans.every((p) => p.dim.w <= 10)) return 'row';
    return 'grid';
  }

  function packRow(plans) {
    const { gap, padding } = DOM_LAYOUT;
    const contentW =
      plans.reduce((sum, p) => sum + p.dim.w, 0) + gap * Math.max(0, plans.length - 1);
    const maxD = Math.max(DOM_LAYOUT.minCellD, ...plans.map((p) => p.dim.d));
    const maxH = Math.max(2.5, ...plans.map((p) => p.dim.h));
    const w = clampFootprint(contentW + padding * 2);
    const d = clampFootprint(maxD + padding * 2);

    let x = -contentW / 2;
    const placements = plans.map((plan) => {
      const pos = { plan, x: x + plan.dim.w / 2, z: 0 };
      x += plan.dim.w + gap;
      return pos;
    });

    return { w, d, maxH, placements };
  }

  function packColumn(plans) {
    const { gap, padding } = DOM_LAYOUT;
    const contentD =
      plans.reduce((sum, p) => sum + p.dim.d, 0) + gap * Math.max(0, plans.length - 1);
    const maxW = Math.max(DOM_LAYOUT.minCellW, ...plans.map((p) => p.dim.w));
    const maxH = Math.max(2.5, ...plans.map((p) => p.dim.h));
    const w = clampFootprint(maxW + padding * 2);
    const d = clampFootprint(contentD + padding * 2);

    let z = -contentD / 2;
    const placements = plans.map((plan) => {
      const pos = { plan, x: 0, z: z + plan.dim.d / 2 };
      z += plan.dim.d + gap;
      return pos;
    });

    return { w, d, maxH, placements };
  }

  function packGrid(plans) {
    const { gap, padding } = DOM_LAYOUT;
    const cols = Math.ceil(Math.sqrt(plans.length));
    const rows = Math.ceil(plans.length / cols);
    const colWidths = new Array(cols).fill(DOM_LAYOUT.minCellW);
    const rowDepths = new Array(rows).fill(DOM_LAYOUT.minCellD);

    plans.forEach((plan, index) => {
      const col = index % cols;
      const row = Math.floor(index / cols);
      colWidths[col] = Math.max(colWidths[col], plan.dim.w);
      rowDepths[row] = Math.max(rowDepths[row], plan.dim.d);
    });

    const contentW = colWidths.reduce((a, b) => a + b, 0) + gap * Math.max(0, cols - 1);
    const contentD = rowDepths.reduce((a, b) => a + b, 0) + gap * Math.max(0, rows - 1);
    const w = clampFootprint(contentW + padding * 2);
    const d = clampFootprint(contentD + padding * 2);
    const maxH = Math.max(2.5, ...plans.map((p) => p.dim.h));

    const placements = [];
    let z = -contentD / 2;
    for (let row = 0; row < rows; row++) {
      let x = -contentW / 2;
      for (let col = 0; col < cols; col++) {
        const index = row * cols + col;
        if (index >= plans.length) break;
        placements.push({
          plan: plans[index],
          x: x + colWidths[col] / 2,
          z: z + rowDepths[row] / 2
        });
        x += colWidths[col] + gap;
      }
      z += rowDepths[row] + gap;
    }

    return { w, d, maxH, placements };
  }

  function packChildren(plans, mode) {
    if (mode === 'row') return packRow(plans);
    if (mode === 'column') return packColumn(plans);
    return packGrid(plans);
  }

  function layoutRootStrip(rootPlans) {
    const { gap } = DOM_LAYOUT;
    let cursorZ = 0;
    const placements = [];

    rootPlans.forEach((plan) => {
      placements.push({ plan, x: 0, z: cursorZ + plan.dim.d / 2 });
      cursorZ += plan.dim.d + gap;
    });

    return placements;
  }

  function planDomNode(node, depth) {
    if (!shouldRenderNode(node, depth)) return null;
    state.renderedCount += 1;

    const kind = getNodeKind(node);
    const children = getRenderableChildren(node, depth);
    const asContainer = !isLeafNode(node, depth) && children.length > 0;

    if (!asContainer) {
      const dim = getLeafDimensions(kind);
      return { node, kind, isContainer: false, dim, placements: [] };
    }

    const childPlans = children.map((c) => planDomNode(c, depth + 1)).filter(Boolean);
    if (!childPlans.length) {
      const dim = getLeafDimensions(kind);
      return { node, kind, isContainer: false, dim, placements: [] };
    }

    const mode = inferLayoutMode(node, childPlans);
    const packed = packChildren(childPlans, mode);
    const h = Math.max(2.8, Math.min(16, packed.maxH + 2));

    return {
      node,
      kind,
      isContainer: true,
      dim: { w: packed.w, h, d: packed.d, shape: kind === 'corridor' ? 'strip' : 'box' },
      placements: packed.placements
    };
  }

  function buildFromPlan(plan, parentGroup, depth, position) {
    const group = new THREE.Group();
    group.position.set(position.x, position.y || 0, position.z);
    group.userData = { node: plan.node, kind: plan.kind, dim: plan.dim };

    if (plan.isContainer) {
      addContainerVolume(group, plan.node, plan.kind, plan.dim);
    } else {
      addLeafElement(group, plan.node, plan.kind, plan.dim);
    }

    attachPreviewOrLabel(group, plan.node, plan.kind, plan.dim);

    if (plan.isContainer) {
      plan.placements.forEach(({ plan: child, x, z }) => {
        buildFromPlan(child, group, depth + 1, { x, y: 0, z });
      });
    }

    parentGroup.add(group);
    state.nodeGroups.set(plan.node.id, group);
    registerPickables(group);
    return group;
  }

  function getLeafDimensions(kind) {
    const base = getCityDimensions(kind);
    return {
      w: clampFootprint(base.w),
      h: base.h,
      d: clampFootprint(base.d),
      shape: base.shape
    };
  }

  function registerPickables(group) {
    state.objects.push(group);
    group.traverse((obj) => {
      if (obj.isMesh && obj.userData?.node) state.objects.push(obj);
    });
  }

  function attachPreviewOrLabel(group, node, kind, dim) {
    const previewUrl = state.previews[node.id];
    if (previewUrl) {
      attachScreenshotPlane(group, previewUrl);
      return;
    }
    if (asContainerOnlyLabel(kind, node)) {
      const plate = createDistrictNamePlate(
        `<${node.tagName}>${node.className ? '.' + node.className.split(' ')[0] : ''}`,
        colors[kind] || colors.decoration
      );
      plate.position.set(0, dim.h + 1.5, dim.d / 2 + 0.5);
      group.add(plate);
      return;
    }
    const label = createLabel(node, Math.max(dim.w, 2.5));
    if (label) {
      label.position.set(0, dim.h + 0.8, dim.d / 2 + 0.4);
      group.add(label);
    }
  }

  function asContainerOnlyLabel(kind, node) {
    return STRUCTURAL_TAGS.has((node.tagName || '').toLowerCase());
  }

  function addContainerVolume(group, node, kind, dim) {
    const color = colors[kind] || colors.decoration;
    const shell = new THREE.Mesh(
      new THREE.BoxGeometry(dim.w, dim.h, dim.d),
      new THREE.MeshStandardMaterial({
        color,
        transparent: true,
        opacity: 0.12,
        wireframe: true
      })
    );
    shell.position.y = dim.h / 2;
    shell.userData = { node, kind };
    group.add(shell);

    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(dim.w, dim.d),
      new THREE.MeshStandardMaterial({
        color,
        transparent: true,
        opacity: 0.28,
        roughness: 0.9
      })
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = 0.04;
    floor.userData = { node, kind };
    group.add(floor);
  }

  function addLeafElement(group, node, kind, dim) {
    const material = new THREE.MeshStandardMaterial({
      color: colors[kind] || colors.decoration,
      emissive: kind === 'portal' ? colors.portal : 0x000000,
      emissiveIntensity: kind === 'portal' ? 0.35 : 0,
      transparent: kind === 'room',
      opacity: kind === 'room' ? 0.9 : 0.95,
      roughness: 0.65,
      metalness: kind === 'portal' || kind === 'screen' ? 0.35 : 0.05
    });

    const mesh = createCityMesh(kind, dim, material);
    mesh.position.y = dim.h / 2;
    mesh.userData = { node, kind };
    group.add(mesh);
  }

  function buildPageGround(pageTitle, pageBounds) {
    const city = new THREE.Group();
    city.name = 'dom-town';

    const pageW = 120;
    const pageD = 120;

    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(pageW, pageD),
      new THREE.MeshStandardMaterial({ color: 0x1a202c, roughness: 0.95 })
    );
    ground.rotation.x = -Math.PI / 2;
    city.add(ground);

    const frame = new THREE.Mesh(
      new THREE.PlaneGeometry(pageW - 4, pageD - 4),
      new THREE.MeshStandardMaterial({
        color: 0x2c5282,
        transparent: true,
        opacity: 0.2,
        roughness: 0.85
      })
    );
    frame.rotation.x = -Math.PI / 2;
    frame.position.y = 0.03;
    city.add(frame);

    if (pageTitle) {
      const monument = createDistrictNamePlate(pageTitle.slice(0, 48), 0x4299e1);
      monument.position.set(0, 5, -(pageD / 2) + 6);
      city.add(monument);
    }

    state.root.add(city);
    state.objects.push(city);
  }

  function applyElementPreviews(previews) {
    if (!previews || !Object.keys(previews).length) return;
    let applied = 0;
    Object.entries(previews).forEach(([nodeId, dataUrl]) => {
      const group = state.nodeGroups.get(nodeId);
      if (!group || !dataUrl) return;
      attachScreenshotPlane(group, dataUrl);
      applied += 1;
    });
    if (applied > 0) {
      setStatus(`DOM town — 2D previews on ${applied} nodes (E: interact / forms)`);
    }
  }

  function attachScreenshotPlane(group, dataUrl) {
    const { node, kind, dim } = group.userData;
    if (!dim) return;

    if (group.userData.previewMesh) {
      const old = group.userData.previewMesh;
      old.geometry?.dispose?.();
      old.material?.map?.dispose?.();
      old.material?.dispose?.();
      group.remove(old);
    }

    const loader = new THREE.TextureLoader();
    loader.load(dataUrl, (texture) => {
      if (THREE.SRGBColorSpace) texture.colorSpace = THREE.SRGBColorSpace;
      const aspect = texture.image.width / Math.max(texture.image.height, 1);
      const maxW = dim.w * 0.92;
      const maxH = dim.h * 0.88;
      let planeW = maxW;
      let planeH = planeW / aspect;
      if (planeH > maxH) {
        planeH = maxH;
        planeW = planeH * aspect;
      }

      const frame = new THREE.Mesh(
        new THREE.PlaneGeometry(planeW + 0.15, planeH + 0.15),
        new THREE.MeshBasicMaterial({ color: 0x1a202c })
      );
      const screen = new THREE.Mesh(
        new THREE.PlaneGeometry(planeW, planeH),
        new THREE.MeshBasicMaterial({ map: texture, transparent: true, side: THREE.DoubleSide })
      );
      screen.position.z = 0.02;

      const billboard = new THREE.Group();
      billboard.add(frame, screen);
      billboard.position.set(0, dim.h * 0.55, dim.d / 2 + 0.35);
      billboard.userData.isPreview = true;

      group.traverse((child) => {
        if (child.isMesh && child.material && !child.userData.isPreview) {
          child.material.transparent = true;
          if (child.material.opacity > 0.25) child.material.opacity = 0.22;
        }
      });

      if (group.userData.captionMesh) {
        group.remove(group.userData.captionMesh);
        group.userData.captionMesh.geometry?.dispose?.();
        group.userData.captionMesh.material?.map?.dispose?.();
        group.userData.captionMesh.material?.dispose?.();
      }
      const caption = createTagCaption(node);
      if (caption) {
        caption.position.set(0, dim.h + 0.6, dim.d / 2 + 0.5);
        group.add(caption);
        group.userData.captionMesh = caption;
      }

      group.add(billboard);
      group.userData.previewMesh = billboard;
      state.objects.push(billboard, frame, screen);
    });
  }

  function createTagCaption(node) {
    const tag = (node.tagName || '?').toLowerCase();
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 48;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = 'rgba(15, 15, 35, 0.85)';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.font = 'bold 22px Arial, sans-serif';
    ctx.fillStyle = '#90cdf4';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`<${tag}>`, canvas.width / 2, canvas.height / 2);
    const tex = new THREE.CanvasTexture(canvas);
    return new THREE.Mesh(
      new THREE.PlaneGeometry(2.8, 0.5),
      new THREE.MeshBasicMaterial({ map: tex, transparent: true, side: THREE.DoubleSide })
    );
  }

  function createDistrictNamePlate(text, tint) {
    const canvas = document.createElement('canvas');
    canvas.width = 640;
    canvas.height = 128;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = 'rgba(15, 15, 35, 0.9)';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.strokeStyle = `#${(tint >>> 0).toString(16).padStart(6, '0').slice(-6)}`;
    ctx.lineWidth = 4;
    ctx.strokeRect(4, 4, canvas.width - 8, canvas.height - 8);
    ctx.font = 'bold 36px Arial, sans-serif';
    ctx.fillStyle = '#e2e8f0';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, canvas.width / 2, canvas.height / 2, canvas.width - 24);
    const tex = new THREE.CanvasTexture(canvas);
    const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, side: THREE.DoubleSide });
    return new THREE.Mesh(new THREE.PlaneGeometry(14, 2.8), mat);
  }

  function getCityDimensions(kind) {
    switch (kind) {
      case 'building':
        return { w: 9, h: 12, d: 9, shape: 'tower' };
      case 'room':
        return { w: 7, h: 5, d: 7, shape: 'house' };
      case 'corridor':
        return { w: 10, h: 3, d: 4, shape: 'strip' };
      case 'signboard':
        return { w: 1.2, h: 10, d: 0.4, shape: 'sign' };
      case 'portal':
        return { w: 4.5, h: 5.5, d: 1.2, shape: 'gate' };
      case 'terminal':
        return { w: 3, h: 2.5, d: 3, shape: 'kiosk' };
      case 'exhibit':
        return { w: 5, h: 4, d: 1.5, shape: 'frame' };
      case 'screen':
        return { w: 8, h: 5, d: 0.6, shape: 'screen' };
      case 'external':
        return { w: 7, h: 6, d: 7, shape: 'portal-ring' };
      case 'label':
        return { w: 2.5, h: 2, d: 0.5, shape: 'post' };
      default:
        return { w: 2, h: 1.5, d: 2, shape: 'box' };
    }
  }

  function createCityMesh(kind, dim, material) {
    const { w, h, d, shape } = dim;
    if (shape === 'gate') {
      const gate = new THREE.Group();
      const pillarMat = material;
      const pw = 0.45;
      const left = new THREE.Mesh(new THREE.BoxGeometry(pw, h, d), pillarMat);
      left.position.x = -w / 2;
      const right = new THREE.Mesh(new THREE.BoxGeometry(pw, h, d), pillarMat);
      right.position.x = w / 2;
      const lintel = new THREE.Mesh(new THREE.BoxGeometry(w + pw, pw * 1.2, d * 1.1), pillarMat);
      lintel.position.y = h / 2;
      const door = new THREE.Mesh(
        new THREE.BoxGeometry(w * 0.7, h * 0.75, 0.15),
        new THREE.MeshStandardMaterial({
          color: 0x63b3ed,
          emissive: 0x4299e1,
          emissiveIntensity: 0.5,
          transparent: true,
          opacity: 0.85
        })
      );
      gate.add(left, right, lintel, door);
      return gate;
    }
    if (shape === 'sign') {
      const board = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
      const base = new THREE.Mesh(
        new THREE.BoxGeometry(1.8, 0.6, 1.8),
        new THREE.MeshStandardMaterial({ color: 0x4a5568 })
      );
      base.position.y = -h / 2 - 0.3;
      const g = new THREE.Group();
      g.add(board, base);
      return g;
    }
    if (shape === 'screen') {
      const screen = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
      const stand = new THREE.Mesh(
        new THREE.BoxGeometry(1.2, h * 0.35, 1.2),
        new THREE.MeshStandardMaterial({ color: 0x2d3748 })
      );
      stand.position.y = -h / 2 - h * 0.15;
      const g = new THREE.Group();
      g.add(screen, stand);
      return g;
    }
    if (shape === 'strip') {
      return new THREE.Mesh(new THREE.BoxGeometry(w, h, d * 2.5), material);
    }
    if (shape === 'portal-ring') {
      const frame = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
      const inner = new THREE.Mesh(
        new THREE.BoxGeometry(w * 0.65, h * 0.7, d * 0.65),
        new THREE.MeshStandardMaterial({
          color: 0x9f7aea,
          emissive: 0x6b46c1,
          emissiveIntensity: 0.4,
          transparent: true,
          opacity: 0.7
        })
      );
      const g = new THREE.Group();
      g.add(frame, inner);
      return g;
    }
    return new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
  }

  function createLabel(node, width) {
    const raw = (node.textContent || node.attributes?.href || node.tagName || '').trim();
    const text = raw.replace(/\s+/g, ' ').slice(0, 46);
    if (!text) return null;

    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 96;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = 'rgba(15, 15, 35, 0.74)';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.strokeStyle = 'rgba(226, 232, 240, 0.25)';
    ctx.strokeRect(0, 0, canvas.width, canvas.height);
    ctx.font = 'bold 26px Arial, sans-serif';
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`<${node.tagName}> ${text}`, canvas.width / 2, canvas.height / 2, canvas.width - 24);

    const texture = new THREE.CanvasTexture(canvas);
    const material = new THREE.MeshBasicMaterial({ map: texture, transparent: true, side: THREE.DoubleSide });
    return new THREE.Mesh(new THREE.PlaneGeometry(Math.max(3.5, width + 1.5), 0.85), material);
  }

  function animate(now) {
    requestAnimationFrame(animate);
    const dt = Math.min((now - state.lastFrameTime) / 1000, 0.05);
    state.lastFrameTime = now;
    updateMovement(dt);

    const time = Date.now() * 0.002;
    state.objects.forEach((object) => {
      if (object.userData?.kind !== 'portal') return;
      object.traverse((child) => {
        if (child.material?.emissive) {
          child.material.emissiveIntensity = 0.22 + Math.sin(time) * 0.12;
        }
      });
    });
    state.renderer.render(state.scene, state.camera);
  }

  function setupUI() {
    $('btn-back')?.addEventListener('click', () => window.electronAPI?.goBack());
    $('btn-forward')?.addEventListener('click', () => window.electronAPI?.goForward());
    $('btn-reload')?.addEventListener('click', () => window.electronAPI?.reload());

    $('input-submit')?.addEventListener('click', () => submitInputPanel());
    $('input-cancel')?.addEventListener('click', () => closeInputPanel());

    const onInputEdit = () => scheduleInputSync();
    $('input-field')?.addEventListener('input', onInputEdit);
    $('input-textarea')?.addEventListener('input', onInputEdit);

    const onInputKey = (event) => {
      if (event.key === 'Enter' && !event.shiftKey && event.target.tagName !== 'TEXTAREA') {
        event.preventDefault();
        submitInputPanel();
      }
      if (event.key === 'Escape') {
        event.preventDefault();
        closeInputPanel();
      }
    };
    $('input-field')?.addEventListener('keydown', onInputKey);
    $('input-textarea')?.addEventListener('keydown', onInputKey);

    $('url-bar')?.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter') return;
      let url = event.currentTarget.value.trim();
      if (!url) return;
      if (!/^https?:\/\//i.test(url)) url = `https://${url}`;
      setStatus(`Loading ${url}`);
      window.electronAPI?.loadURL(url);
    });
  }

  function setupElectronEvents() {
    if (!window.electronAPI) {
      setStatus('Electron API unavailable');
      return;
    }

    window.electronAPI.onNavigationStarted(({ url }) => {
      setStatus(`Loading ${url || 'page'}...`);
    });

    window.electronAPI.onNavigationCompleted(({ url, title }) => {
      const input = $('url-bar');
      if (input) input.value = url;
      updatePageInfo(title || url);
      setStatus('Page loaded, waiting for DOM snapshot...');
    });

    window.electronAPI.onNavigationError(({ error }) => {
      setStatus(`Navigation error: ${error}`);
    });

    window.electronAPI.onDOMSnapshot((snapshot) => {
      renderSnapshot(snapshot);
    });

    window.electronAPI.onDOMPreviews?.((payload) => {
      state.previews = payload.previews || {};
      applyElementPreviews(state.previews);
    });

    window.electronAPI.onLiveState?.((live) => {
      state.lastLiveState = live;
      if (!state.activeInputNode) return;
      const value = getLiveFormValue(state.activeInputNode.id);
      const tag = (state.activeInputNode.tagName || '').toLowerCase();
      const field = tag === 'textarea' ? $('input-textarea') : $('input-field');
      if (field && document.activeElement !== field && value !== field.value) {
        field.value = value;
      }
    });
  }

  function boot() {
    if (!window.THREE) {
      setStatus('THREE.js failed to load (run npm install three, then .\\start.ps1)');
      return;
    }
    initScene();
    setupUI();
    setupElectronEvents();
    setStatus('DOM layout town — walk inside page structure (E: interact / forms)');
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
