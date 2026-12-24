const DEFAULT_CONFIG = {
  productTitle: 'Featured Product',
  aspectRatio: '9:16',
  width: 1080,
  height: 1920,
  fps: 30,
  durationSeconds: 5,
  backgroundColor: '#0f1117',
  accentColor: '#ee4d2d',
  calloutBadge: 'Quick Breakdown',
  layers: [
    { name: 'Key Feature 1', subtitle: 'Built for everyday convenience', color: '#ee4d2d' },
    { name: 'Key Feature 2', subtitle: 'Durable finish & easy setup', color: '#f59e0b' },
  ],
};

function cleanDisplayTitle(raw) {
  if (!raw) return 'Featured Product';
  // Trim repetitive Shopee SEO spam titles down to a punchy short headline (max ~6 words / 44 chars)
  const stripped = String(raw)
    .replace(/\[[^\]]*\]|\([^)]*\)/g, ' ')
    .replace(/\bWAutomatic\b/gi, 'Automatic')
    .replace(/\s+/g, ' ')
    .trim();
  const words = stripped.split(' ');
  let out = '';
  for (const w of words) {
    if ((out + ' ' + w).trim().length > 44) break;
    out = (out + ' ' + w).trim();
  }
  return out || stripped.slice(0, 44);
}

function isLightColor(hex) {
  const clean = (hex || '#0f1117').replace('#', '');
  if (clean.length !== 6) return false;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return (r * 299 + g * 587 + b * 114) / 1000 > 165;
}

function easeOutCubic(t) {
  return 1 - Math.pow(1 - Math.max(0, Math.min(1, t)), 3);
}

function easeInOutSine(t) {
  return -(Math.cos(Math.PI * Math.max(0, Math.min(1, t))) - 1) / 2;
}

async function preloadImages(urls) {
  const loaded = [];
  for (const url of urls) {
    const ok = await new Promise((resolve) => {
      const img = new Image();
      img.onload = () => resolve(true);
      img.onerror = () => resolve(false);
      img.src = url;
    });
    if (ok) loaded.push(url);
  }
  return loaded;
}

async function init() {
  let config = window.__SCENE_CONFIG__;
  if (!config) {
    try {
      const res = await fetch('/scene_config.json');
      if (res.ok) config = await res.json();
    } catch {
      // use defaults
    }
  }
  config = { ...DEFAULT_CONFIG, ...(config || {}) };

  const stage = document.getElementById('stage');
  const bgBlur = document.getElementById('bg-blur');
  const badgeEl = document.getElementById('callout-badge');
  const titleEl = document.getElementById('product-title');
  const heroCard = document.getElementById('hero-card');
  const heroImg = document.getElementById('hero-img');
  const featureStrip = document.getElementById('feature-strip');
  const progressFill = document.getElementById('progress-fill');

  const lightBg = isLightColor(config.backgroundColor);
  if (lightBg) {
    stage.classList.add('light-bg');
    titleEl.classList.add('light-bg');
  }

  // Clean up ugly generic badges like "Lihat Beg Oren • 3-Layer Breakdown"
  const rawBadge = String(config.calloutBadge || '').trim();
  badgeEl.textContent =
    /lihat beg oren/i.test(rawBadge) || !rawBadge ? 'Product Spotlight' : rawBadge;
  badgeEl.style.background = config.accentColor || '#ee4d2d';
  progressFill.style.background = config.accentColor || '#ee4d2d';
  titleEl.textContent = cleanDisplayTitle(config.productTitle);

  // Collect unique real product photos (zero warped cylinders!)
  const candidates = Array.from(
    new Set(
      (config.layers || [])
        .map((l) => l.textureImage)
        .filter(Boolean)
        .map((name) => `/textures/${encodeURIComponent(name)}`)
    )
  );
  const images = await preloadImages(candidates);

  if (images.length > 0) {
    heroImg.src = images[0];
    bgBlur.style.backgroundImage = `url("${images[0]}")`;
  } else {
    heroCard.style.background = 'linear-gradient(135deg, #272c3a, #171a24)';
    heroImg.style.display = 'none';
  }

  // Show up to 2 crisp animated feature pills (no clutter)
  const layers = (config.layers || DEFAULT_CONFIG.layers).slice(0, 2);
  const pillEls = layers.map((layer) => {
    const el = document.createElement('div');
    el.className = `feature-pill${lightBg ? ' light-bg' : ''}`;
    const dotColor = layer.color || config.accentColor || '#ee4d2d';
    el.innerHTML = `
      <span class="pill-accent" style="background:${dotColor};color:${dotColor}"></span>
      <div>
        <div class="pill-title">${layer.name || ''}</div>
        ${
          layer.subtitle && layer.subtitle !== layer.name
            ? `<div class="pill-sub">${layer.subtitle}</div>`
            : ''
        }
      </div>
    `;
    featureStrip.appendChild(el);
    return el;
  });

  let currentImgIdx = 0;

  function renderAtProgress(progress) {
    const p = Math.max(0, Math.min(1, progress));

    // Smoothly cycle through uploaded product photos with zero distortion
    if (images.length > 1) {
      const idx = Math.min(images.length - 1, Math.floor(p * images.length));
      if (idx !== currentImgIdx) {
        currentImgIdx = idx;
        heroImg.src = images[idx];
        bgBlur.style.backgroundImage = `url("${images[idx]}")`;
      }
    }

    // Subtle 3D card float & Ken Burns zoom inside the rounded frame
    const segCount = Math.max(1, images.length);
    const localP = (p * segCount) % 1;
    const zoom = 1.0 + 0.08 * easeInOutSine(localP);
    heroImg.style.transform = `scale(${zoom.toFixed(4)})`;

    const rotY = Math.sin(p * Math.PI * 2) * 3.8;
    const rotX = Math.cos(p * Math.PI * 2) * 2.2;
    const floatY = Math.sin(p * Math.PI * 2) * -8;
    heroCard.style.transform = `translateY(${floatY.toFixed(2)}px) rotateY(${rotY.toFixed(2)}deg) rotateX(${rotX.toFixed(2)}deg)`;

    // Staggered entrance for the feature pills
    pillEls.forEach((el, idx) => {
      const start = 0.08 + idx * 0.18;
      const t = easeOutCubic((p - start) / 0.22);
      const slideX = (1 - t) * -28;
      el.style.opacity = t.toFixed(3);
      el.style.transform = `translateX(${slideX.toFixed(1)}px)`;
    });

    progressFill.style.width = `${(p * 100).toFixed(2)}%`;
  }

  window.__RENDER_FRAME__ = renderAtProgress;
  window.__SCENE_READY__ = true;
  renderAtProgress(0.35);

  if (!window.__HEADLESS_CAPTURE__) {
    const durationMs = (config.durationSeconds || 5) * 1000;
    const start = performance.now();
    const tick = (now) => {
      renderAtProgress(((now - start) % durationMs) / durationMs);
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }
}

init();
