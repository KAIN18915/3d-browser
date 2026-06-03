(function () {
  const state = {
    scene: null,
    camera: null,
    renderer: null,
    root: null,
    objects: [],
    hovered: null,
    snapshot: null,
    yaw: 0,
    pitch: -0.35,
    distance: 55,
    dragging: false,
    lastMouse: { x: 0, y: 0 }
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
    state.scene.fog = new THREE.FogExp2(0x0f0f23, 0.012);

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

    const grid = new THREE.GridHelper(160, 32, 0x2d3748, 0x1a202c);
    grid.position.y = -26;
    state.scene.add(grid);

    setupCameraControls(container);
    updateCamera();
    animate();
  }

  function setupCameraControls(container) {
    container.addEventListener('mousedown', (event) => {
      state.dragging = true;
      state.lastMouse = { x: event.clientX, y: event.clientY };
    });

    window.addEventListener('mouseup', () => {
      state.dragging = false;
    });

    window.addEventListener('mousemove', (event) => {
      if (!state.dragging) return;
      const dx = event.clientX - state.lastMouse.x;
      const dy = event.clientY - state.lastMouse.y;
      state.lastMouse = { x: event.clientX, y: event.clientY };
      state.yaw -= dx * 0.006;
      state.pitch = Math.max(-1.2, Math.min(0.35, state.pitch - dy * 0.006));
      updateCamera();
    });

    container.addEventListener('wheel', (event) => {
      event.preventDefault();
      state.distance = Math.max(10, Math.min(220, state.distance + event.deltaY * 0.04));
      updateCamera();
    }, { passive: false });

    container.addEventListener('click', (event) => {
      const object = pickObject(event);
      if (!object) return;
      const node = object.userData.node;
      if (!node) return;

      if (node.isClickable || node.isInteractive || object.userData.kind === 'portal') {
        window.electronAPI?.clickElement(node.id);
        setStatus(`Clicked <${node.tagName}>`);
      }
    });

    window.addEventListener('resize', () => {
      const width = Math.max(container.clientWidth, 1);
      const height = Math.max(container.clientHeight, 1);
      state.camera.aspect = width / height;
      state.camera.updateProjectionMatrix();
      state.renderer.setSize(width, height);
    });
  }

  function updateCamera() {
    const x = Math.sin(state.yaw) * Math.cos(state.pitch) * state.distance;
    const y = Math.sin(-state.pitch) * state.distance + 10;
    const z = Math.cos(state.yaw) * Math.cos(state.pitch) * state.distance;
    state.camera.position.set(x, y, z);
    state.camera.lookAt(0, -10, 0);
  }

  function pickObject(event) {
    const rect = state.renderer.domElement.getBoundingClientRect();
    const mouse = new THREE.Vector2(
      ((event.clientX - rect.left) / rect.width) * 2 - 1,
      -((event.clientY - rect.top) / rect.height) * 2 + 1
    );
    const raycaster = new THREE.Raycaster();
    raycaster.setFromCamera(mouse, state.camera);
    const hits = raycaster.intersectObjects(state.objects, true);
    if (!hits.length) return null;
    let target = hits[0].object;
    while (target && !target.userData.node) target = target.parent;
    return target || null;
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
  }

  function renderSnapshot(snapshot) {
    state.snapshot = snapshot;
    clearWorld();

    const nodes = flattenVisible(snapshot.rootNode);
    const importantNodes = nodes.slice(0, 260);
    importantNodes.forEach((node, index) => addNodeObject(node, index, importantNodes.length));

    setObjectCount(importantNodes.length);
    updatePageInfo(snapshot.title || snapshot.url);
    setStatus(`Rendered ${importantNodes.length} DOM objects`);
  }

  function flattenVisible(root) {
    const result = [];
    function walk(node, depth) {
      if (!node || !node.isVisible) return;
      const kind = tagMap[node.tagName] || 'decoration';
      const hasText = (node.textContent || '').trim().length > 0;
      const important = kind !== 'decoration' || hasText || node.isClickable || node.isInteractive;
      if (important) result.push({ ...node, depth, kind });
      (node.children || []).forEach((child) => walk(child, depth + 1));
    }
    walk(root, 0);
    return result;
  }

  function addNodeObject(node, index, total) {
    const kind = node.kind || tagMap[node.tagName] || 'decoration';
    const ring = Math.floor(Math.sqrt(index));
    const angle = index * 2.399963229728653;
    const radius = 5 + ring * 3.4;
    const x = Math.cos(angle) * radius;
    const z = Math.sin(angle) * radius;
    const y = -node.depth * 3;

    const width = Math.max(1.5, Math.min(10, (node.boundingRect?.width || 140) / 70));
    const height = kind === 'signboard' ? 2.2 : Math.max(0.7, Math.min(4, (node.boundingRect?.height || 48) / 45));
    const depth = kind === 'portal' || kind === 'terminal' ? 0.8 : 0.35;

    const group = new THREE.Group();
    group.position.set(x, y, z);
    group.userData = { node, kind };

    const material = new THREE.MeshStandardMaterial({
      color: colors[kind] || colors.decoration,
      emissive: kind === 'portal' ? colors.portal : 0x000000,
      emissiveIntensity: kind === 'portal' ? 0.25 : 0,
      transparent: true,
      opacity: kind === 'room' || kind === 'building' ? 0.35 : 0.88,
      wireframe: kind === 'room' || kind === 'building' || kind === 'corridor'
    });

    const mesh = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), material);
    mesh.userData = { node, kind };
    group.add(mesh);

    const label = createLabel(node, width);
    if (label) {
      label.position.set(0, height / 2 + 0.45, 0);
      group.add(label);
    }

    state.root.add(group);
    state.objects.push(group, mesh);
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

  function animate() {
    requestAnimationFrame(animate);
    const time = Date.now() * 0.002;
    state.objects.forEach((object) => {
      if (object.userData.kind === 'portal' && object.material) {
        object.material.emissiveIntensity = 0.18 + Math.sin(time) * 0.08;
      }
    });
    state.renderer.render(state.scene, state.camera);
  }

  function setupUI() {
    $('btn-back')?.addEventListener('click', () => window.electronAPI?.goBack());
    $('btn-forward')?.addEventListener('click', () => window.electronAPI?.goForward());
    $('btn-reload')?.addEventListener('click', () => window.electronAPI?.reload());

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
  }

  document.addEventListener('DOMContentLoaded', () => {
    if (!window.THREE) {
      setStatus('THREE.js failed to load');
      return;
    }
    initScene();
    setupUI();
    setupElectronEvents();
    setStatus('Renderer ready');
  });
})();
