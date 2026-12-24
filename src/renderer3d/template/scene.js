import * as THREE from 'three';

const DEFAULT_CONFIG = {
  productTitle: '3-Layer Product Cutaway',
  preset: 'layered_stack',
  aspectRatio: '9:16',
  width: 1080,
  height: 1920,
  fps: 30,
  durationSeconds: 5,
  explodeDistance: 1.35,
  backgroundColor: '#14171f',
  accentColor: '#ee4d2d',
  shaderStyle: 'xray_cutaway',
  cameraPath: {
    startAngleDeg: -32,
    endAngleDeg: 42,
    elevationDeg: 22,
    zoomStart: 5.4,
    zoomEnd: 4.3,
  },
  calloutBadge: '3D Layer Breakdown',
  layers: [
    {
      id: 'layer_1',
      name: 'Outer Protective Shell',
      subtitle: 'Durable finish & precision nozzle',
      color: '#ee4d2d',
      material: 'translucent_xray',
      thickness: 0.36,
    },
    {
      id: 'layer_2',
      name: 'Core Active Filter',
      subtitle: 'High-density micro-filtration core',
      color: '#f4a261',
      material: 'matte_clay',
      thickness: 0.3,
    },
    {
      id: 'layer_3',
      name: 'Precision Base Connector',
      subtitle: 'Universal leak-proof seal',
      color: '#2a9d8f',
      material: 'brushed_metal',
      thickness: 0.28,
    },
  ],
};

function isLightColor(hex) {
  const clean = (hex || '#14171f').replace('#', '');
  if (clean.length !== 6) return false;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return (r * 299 + g * 587 + b * 114) / 1000 > 155;
}

function easeInOutCubic(t) {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

function createMaterial(layer, shaderStyle, texture) {
  const baseColor = new THREE.Color(layer.color || '#ee4d2d');
  const isXray = shaderStyle === 'xray_cutaway' && layer.material === 'translucent_xray';

  if (texture) {
    return new THREE.MeshStandardMaterial({
      map: texture,
      roughness: layer.material === 'gloss_acrylic' ? 0.18 : 0.55,
      metalness: layer.material === 'brushed_metal' ? 0.55 : 0.08,
    });
  }

  if (isXray) {
    return new THREE.MeshPhysicalMaterial({
      color: baseColor,
      transparent: true,
      opacity: 0.62,
      roughness: 0.15,
      metalness: 0.1,
      transmission: 0.35,
      clearcoat: 0.8,
    });
  }

  if (layer.material === 'brushed_metal') {
    return new THREE.MeshStandardMaterial({
      color: baseColor,
      roughness: 0.32,
      metalness: 0.78,
    });
  }

  if (layer.material === 'gloss_acrylic') {
    return new THREE.MeshPhysicalMaterial({
      color: baseColor,
      roughness: 0.14,
      metalness: 0.05,
      clearcoat: 1.0,
    });
  }

  return new THREE.MeshStandardMaterial({
    color: baseColor,
    roughness: layer.material === 'fabric_weave' ? 0.88 : 0.72,
    metalness: 0.06,
  });
}

function buildLayerMesh(preset, index, total, layer, shaderStyle, texture) {
  const mat = createMaterial(layer, shaderStyle, texture);
  const group = new THREE.Group();
  const thickness = layer.thickness || 0.3;

  if (preset === 'bottle_dispenser') {
    if (index === 0) {
      // Cap / pump nozzle
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.38, 0.42, 48), mat);
      const spout = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.14, 0.16), mat);
      spout.position.set(0.28, 0.14, 0);
      group.add(cap, spout);
    } else if (index === total - 1) {
      // Base reservoir
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.82, 0.76, 0.85, 48), mat);
      group.add(base);
    } else {
      // Inner core bottle / cartridge
      const body = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.68, 0.62, 48), mat);
      group.add(body);
    }
  } else if (preset === 'box_gadget') {
    const scale = index === 0 ? 1.02 : index === total - 1 ? 0.98 : 0.86;
    const box = new THREE.Mesh(
      new THREE.BoxGeometry(1.75 * scale, thickness * 1.15, 1.15 * scale),
      mat
    );
    group.add(box);
    if (shaderStyle === 'xray_cutaway') {
      const edges = new THREE.LineSegments(
        new THREE.EdgesGeometry(box.geometry),
        new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.25 })
      );
      group.add(edges);
    }
  } else if (preset === 'apparel_showcase') {
    // 3D floating textured swatch / flat-lay card stack (Kids & Raya friendly)
    const card = new THREE.Mesh(new THREE.BoxGeometry(1.65, 2.05, 0.08), mat);
    group.add(card);
    const frame = new THREE.LineSegments(
      new THREE.EdgesGeometry(card.geometry),
      new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.4 })
    );
    group.add(frame);
  } else {
    // layered_stack (default: filters, pads, cookware, mattresses)
    const radius = 1.08 - index * 0.06;
    const disc = new THREE.Mesh(
      new THREE.CylinderGeometry(radius, radius * 0.98, thickness, 64),
      mat
    );
    group.add(disc);
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(radius * 1.01, 0.025, 16, 64),
      new THREE.MeshStandardMaterial({
        color: '#ffffff',
        roughness: 0.3,
        metalness: 0.6,
        transparent: true,
        opacity: 0.45,
      })
    );
    ring.rotation.x = Math.PI / 2;
    group.add(ring);
  }

  return group;
}

async function loadOptionalTexture(imageName) {
  if (!imageName) return null;
  const loader = new THREE.TextureLoader();
  return new Promise((resolve) => {
    loader.load(
      `/textures/${encodeURIComponent(imageName)}`,
      (tex) => {
        tex.colorSpace = THREE.SRGBColorSpace;
        resolve(tex);
      },
      undefined,
      () => resolve(null)
    );
  });
}

async function init() {
  let config = window.__SCENE_CONFIG__;
  if (!config) {
    try {
      const res = await fetch('/scene_config.json');
      if (res.ok) config = await res.json();
    } catch {
      // ignore and fall back to default config
    }
  }
  config = { ...DEFAULT_CONFIG, ...(config || {}) };

  const lightBg = isLightColor(config.backgroundColor);
  document.body.style.background = config.backgroundColor;

  const badgeEl = document.getElementById('callout-badge');
  const titleEl = document.getElementById('product-title');
  const footerEl = document.getElementById('footer-hint');
  const presetTag = document.getElementById('preset-tag');
  const progressTag = document.getElementById('progress-tag');
  const calloutLayer = document.getElementById('callout-layer');
  const leaderSvg = document.getElementById('leader-lines');

  badgeEl.textContent = config.calloutBadge || '3D Layer Cutaway';
  badgeEl.style.background = config.accentColor || '#ee4d2d';
  titleEl.textContent = config.productTitle || 'Product Deconstruction';
  presetTag.textContent = `${config.preset.replace(/_/g, ' ').toUpperCase()} • ${config.aspectRatio}`;

  if (lightBg) {
    titleEl.classList.add('light-bg');
    footerEl.classList.add('light-bg');
  }

  const canvas = document.getElementById('canvas');
  const width = window.innerWidth || config.width || 1080;
  const height = window.innerHeight || config.height || 1920;

  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    preserveDrawingBuffer: true,
    alpha: false,
  });
  renderer.setSize(width, height, false);
  renderer.setPixelRatio(1);
  renderer.setClearColor(new THREE.Color(config.backgroundColor), 1);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;

  const scene = new THREE.Scene();

  const camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 100);

  // Studio 3-point lighting
  const hemi = new THREE.HemisphereLight(0xffffff, lightBg ? 0xd6cfc7 : 0x22293a, 1.1);
  scene.add(hemi);

  const keyLight = new THREE.DirectionalLight(0xfff5ea, 1.65);
  keyLight.position.set(4, 6, 5);
  scene.add(keyLight);

  const rimLight = new THREE.DirectionalLight(new THREE.Color(config.accentColor || '#ee4d2d'), 0.9);
  rimLight.position.set(-5, 2, -4);
  scene.add(rimLight);

  // Subtle floor shadow disc
  const floorDisc = new THREE.Mesh(
    new THREE.CircleGeometry(2.6, 64),
    new THREE.MeshBasicMaterial({
      color: lightBg ? 0xe5dfd7 : 0x1e2433,
      transparent: true,
      opacity: 0.65,
    })
  );
  floorDisc.rotation.x = -Math.PI / 2;
  floorDisc.position.y = -2.1;
  scene.add(floorDisc);

  const rootGroup = new THREE.Group();
  scene.add(rootGroup);

  const layerObjects = [];
  const layers = Array.isArray(config.layers) && config.layers.length > 0
    ? config.layers
    : DEFAULT_CONFIG.layers;

  const centerOffset = (layers.length - 1) / 2;

  for (let i = 0; i < layers.length; i++) {
    const layer = layers[i];
    const tex = await loadOptionalTexture(layer.textureImage);
    const meshGroup = buildLayerMesh(
      config.preset,
      i,
      layers.length,
      layer,
      config.shaderStyle,
      tex
    );

    const basePos =
      config.preset === 'apparel_showcase'
        ? new THREE.Vector3((i - centerOffset) * 0.15, 0, -i * 0.12)
        : new THREE.Vector3(0, (centerOffset - i) * 0.36, 0);

    const explodedPos =
      config.preset === 'apparel_showcase'
        ? new THREE.Vector3(
            (i - centerOffset) * (0.72 * config.explodeDistance),
            (centerOffset - i) * 0.25,
            (centerOffset - Math.abs(i - centerOffset)) * 0.35
          )
        : new THREE.Vector3(0, (centerOffset - i) * (0.95 * config.explodeDistance), 0);

    meshGroup.position.copy(basePos);
    rootGroup.add(meshGroup);

    // Create HTML callout card
    const callout = document.createElement('div');
    callout.className = `callout${lightBg ? ' light-bg' : ''}`;
    callout.innerHTML = `
      <div class="callout-name">
        <span class="callout-dot" style="background:${layer.color || '#ee4d2d'}"></span>
        <span>${layer.name}</span>
      </div>
      ${layer.subtitle ? `<div class="callout-sub">${layer.subtitle}</div>` : ''}
    `;
    calloutLayer.appendChild(callout);

    // SVG leader line
    const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
    line.setAttribute('stroke', lightBg ? 'rgba(28,25,23,0.42)' : 'rgba(255,255,255,0.52)');
    line.setAttribute('stroke-width', '2');
    line.setAttribute('stroke-dasharray', '5 4');
    leaderSvg.appendChild(line);

    layerObjects.push({
      layer,
      meshGroup,
      basePos,
      explodedPos,
      callout,
      line,
      side: i % 2 === 0 ? -1 : 1,
    });
  }

  function renderAtProgress(progress) {
    const p = Math.max(0, Math.min(1, progress));
    // Explode from 0.12 -> 0.55, hold exploded until 0.85, gently settle slightly
    let explodeT = 0;
    if (p < 0.12) {
      explodeT = 0;
    } else if (p < 0.55) {
      explodeT = easeInOutCubic((p - 0.12) / 0.43);
    } else if (p < 0.86) {
      explodeT = 1;
    } else {
      explodeT = 1 - 0.18 * easeInOutCubic((p - 0.86) / 0.14);
    }

    const camPath = config.cameraPath || DEFAULT_CONFIG.cameraPath;
    const angleRad = THREE.MathUtils.degToRad(
      THREE.MathUtils.lerp(camPath.startAngleDeg, camPath.endAngleDeg, easeInOutCubic(p))
    );
    const elevRad = THREE.MathUtils.degToRad(camPath.elevationDeg);
    const dist = THREE.MathUtils.lerp(camPath.zoomStart, camPath.zoomEnd, explodeT);

    camera.position.set(
      Math.sin(angleRad) * Math.cos(elevRad) * dist,
      Math.sin(elevRad) * dist + 0.1,
      Math.cos(angleRad) * Math.cos(elevRad) * dist
    );
    camera.lookAt(0, -0.08, 0);

    rootGroup.rotation.y = p * Math.PI * 0.42;

    const currentSec = (p * (config.durationSeconds || 5)).toFixed(1);
    progressTag.textContent = `${currentSec}s / ${(config.durationSeconds || 5).toFixed(1)}s`;

    const viewW = canvas.clientWidth || width;
    const viewH = canvas.clientHeight || height;

    layerObjects.forEach((item, idx) => {
      item.meshGroup.position.lerpVectors(item.basePos, item.explodedPos, explodeT);
      if (config.preset === 'apparel_showcase') {
        item.meshGroup.rotation.y = (idx - centerOffset) * 0.24 * explodeT;
      }

      // Project anchor to 2D viewport coordinates
      const worldPos = new THREE.Vector3();
      item.meshGroup.getWorldPosition(worldPos);
      const projected = worldPos.clone().project(camera);
      const anchorX = (projected.x * 0.5 + 0.5) * viewW;
      const anchorY = (-projected.y * 0.5 + 0.5) * viewH;

      const labelX = item.side < 0 ? viewW * 0.27 : viewW * 0.73;
      const labelY = Math.max(
        viewH * 0.24,
        Math.min(viewH * 0.84, anchorY + (idx - centerOffset) * 18)
      );

      const labelAlpha = Math.max(0, Math.min(1, (explodeT - 0.15) * 1.6));
      item.callout.style.left = `${labelX}px`;
      item.callout.style.top = `${labelY}px`;
      item.callout.style.opacity = String(labelAlpha);

      item.line.setAttribute('x1', String(anchorX));
      item.line.setAttribute('y1', String(anchorY));
      item.line.setAttribute('x2', String(labelX));
      item.line.setAttribute('y2', String(labelY));
      item.line.setAttribute('opacity', String(labelAlpha));
    });

    renderer.render(scene, camera);
  }

  window.__RENDER_FRAME__ = renderAtProgress;
  window.__SCENE_READY__ = true;

  // Render initial hero frame
  renderAtProgress(0.45);

  // If opened interactively in a browser (not driven by headless frame stepper), loop smoothly
  if (!window.__HEADLESS_CAPTURE__) {
    const durationMs = (config.durationSeconds || 5) * 1000;
    const start = performance.now();
    const tick = (now) => {
      const p = ((now - start) % durationMs) / durationMs;
      renderAtProgress(p);
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }
}

init();
