const canvas = document.getElementById('artCanvas');
const ctx = canvas.getContext('2d');

const controls = {
  harmonics: document.getElementById('harmonics'),
  speed: document.getElementById('speed'),
  zoom: document.getElementById('zoom'),
  lineWidth: document.getElementById('lineWidth'),
  greenStrokeWidth: document.getElementById('greenStrokeWidth'),
  trail: document.getElementById('trail'),
  themePreset: document.getElementById('themePreset'),
  accentColor: document.getElementById('accentColor'),
  glowColor: document.getElementById('glowColor'),
  showEpicycles: document.getElementById('showEpicycles'),
  showParticles: document.getElementById('showParticles')
};

const valueLabels = {
  harmonics: document.getElementById('harmonicsValue'),
  speed: document.getElementById('speedValue'),
  zoom: document.getElementById('zoomValue'),
  lineWidth: document.getElementById('lineWidthValue'),
  greenStrokeWidth: document.getElementById('greenStrokeWidthValue'),
  trail: document.getElementById('trailValue')
};

const state = {
  config: {
    harmonics: 100,
    speed: 1.2,
    zoom: 6.0,
    lineWidth: 2.4,
    greenStrokeWidth: 3.0,
    trail: 0.6,
    showEpicycles: true,
    showParticles: true,
    accent: '#5ee7ff',
    glow: '#7c6cff'
  },
  points: [],
  coeffs: [],
  particles: [],
  trailPoints: [],
  logoImage: null,
  currentIndex: 0,
  running: true,
  dpr: Math.min(window.devicePixelRatio || 1, 2)
};

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function hexToRgba(hex, alpha) {
  const cleaned = hex.replace('#', '');
  const normalized = cleaned.length === 3
    ? cleaned.split('').map((c) => c + c).join('')
    : cleaned;
  const value = parseInt(normalized, 16);
  const r = (value >> 16) & 255;
  const g = (value >> 8) & 255;
  const b = value & 255;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function createNumber50Points() {
  const points = [];

  const addPoint = (x, y) => points.push({ x, y });
  const addLine = (from, to, steps = 18) => {
    for (let i = 0; i <= steps; i += 1) {
      const t = i / steps;
      addPoint(from.x + (to.x - from.x) * t, from.y + (to.y - from.y) * t);
    }
  };
  const addArc = (cx, cy, radius, startAngle, endAngle, steps = 60) => {
    for (let i = 0; i <= steps; i += 1) {
      const t = i / steps;
      const angle = startAngle + (endAngle - startAngle) * t;
      addPoint(cx + Math.cos(angle) * radius, cy + Math.sin(angle) * radius);
    }
  };

  addLine({ x: -1.0, y: -1.02 }, { x: 0.72, y: -1.02 }, 24);
  addLine({ x: 0.72, y: -1.02 }, { x: 0.72, y: -0.28 }, 16);
  addLine({ x: 0.72, y: -0.28 }, { x: -0.12, y: -0.28 }, 20);
  addLine({ x: -0.12, y: -0.28 }, { x: -0.12, y: 0.18 }, 12);
  addLine({ x: -0.12, y: 0.18 }, { x: 0.28, y: 0.18 }, 14);
  addLine({ x: 0.28, y: 0.18 }, { x: 0.28, y: 0.72 }, 12);
  addLine({ x: 0.28, y: 0.72 }, { x: -0.82, y: 0.72 }, 20);
  addLine({ x: -0.82, y: 0.72 }, { x: -0.82, y: 1.04 }, 10);
  addLine({ x: -0.82, y: 1.04 }, { x: 0.16, y: 1.04 }, 18);
  addArc(0.7, 0.04, 0.36, Math.PI * 1.05, Math.PI * 3.4, 70);

  const xs = points.map((point) => point.x);
  const ys = points.map((point) => point.y);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  const spanX = maxX - minX || 1;
  const spanY = maxY - minY || 1;
  const span = Math.max(spanX, spanY);
  const centerX = (minX + maxX) / 2;
  const centerY = (minY + maxY) / 2;

  return points.map((point) => ({
    x: ((point.x - centerX) / span) * 1.12,
    y: ((point.y - centerY) / span) * 1.12
  }));
}

function normalizePoints(points) {
  if (!points.length) return [];

  const xs = points.map((point) => point.x);
  const ys = points.map((point) => point.y);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  const spanX = maxX - minX || 1;
  const spanY = maxY - minY || 1;
  const span = Math.max(spanX, spanY) * 1.08;
  const centerX = (minX + maxX) / 2;
  const centerY = (minY + maxY) / 2;

  return points.map((point) => ({
    x: (point.x - centerX) / span,
    y: (point.y - centerY) / span
  }));
}

function resamplePoints(points, targetCount = 960) {
  if (!points.length) return [];

  const loopedPoints = points.length > 1 ? [...points, points[0]] : points;
  const segments = [];
  let totalLength = 0;

  for (let index = 0; index < loopedPoints.length - 1; index += 1) {
    const current = loopedPoints[index];
    const next = loopedPoints[index + 1];
    const dx = next.x - current.x;
    const dy = next.y - current.y;
    const length = Math.hypot(dx, dy);
    segments.push(length);
    totalLength += length;
  }

  if (totalLength <= 0) return normalizePoints(points);

  const sampled = [];
  for (let step = 0; step <= targetCount; step += 1) {
    const targetDistance = (step / targetCount) * totalLength;
    let accumulated = 0;
    let currentIndex = 0;

    while (currentIndex < segments.length && accumulated + segments[currentIndex] < targetDistance) {
      accumulated += segments[currentIndex];
      currentIndex += 1;
    }

    const segmentLength = segments[currentIndex] || 0;
    const segmentStart = accumulated;
    const ratio = segmentLength > 0 ? (targetDistance - segmentStart) / segmentLength : 0;
    const startPoint = loopedPoints[currentIndex];
    const endPoint = loopedPoints[currentIndex + 1];

    sampled.push({
      x: startPoint.x + (endPoint.x - startPoint.x) * ratio,
      y: startPoint.y + (endPoint.y - startPoint.y) * ratio
    });
  }

  return normalizePoints(sampled);
}

function sampleSvgPath(pathElement, sampleCount = 1400) {
  const points = [];
  const totalLength = pathElement.getTotalLength();

  if (!Number.isFinite(totalLength) || totalLength <= 0) {
    return points;
  }

  for (let index = 0; index <= sampleCount; index += 1) {
    const distance = (index / sampleCount) * totalLength;
    const point = pathElement.getPointAtLength(distance);
    points.push({ x: point.x, y: point.y });
  }

  return normalizePoints(points);
}

function loadInvapLogo() {
  const logoUrl = new URL('assets/Logo_INVAP.svg', window.location.href);
  const image = new Image();

  image.onload = () => {
    state.logoImage = image;
  };
  image.onerror = () => {
    console.warn('Unable to load INVAP logo.');
  };
  image.src = logoUrl.href;
}

function drawInvapLogo() {
  if (!state.logoImage) return;

  const width = canvas.clientWidth;
  const height = canvas.clientHeight;
  const centerX = width / 2;
  const centerY = height / 2;
  const scale = Math.min(width, height) * 2 * state.config.zoom;
  const logoHeight = Math.max(36, Math.min(height * 0.24, Math.min(width, height) * 0.08 * Math.max(1, state.config.zoom / 2)));
  const aspect = state.logoImage.naturalWidth / Math.max(state.logoImage.naturalHeight, 1);
  const logoWidth = logoHeight * aspect;
  const logoX = centerX - logoWidth / 2;
  const logoY = Math.max(12, centerY - scale * 1.1 - logoHeight);

  ctx.save();
  ctx.globalAlpha = 0.96;
  ctx.drawImage(state.logoImage, logoX, logoY, logoWidth, logoHeight);
  ctx.restore();
}

function loadSvgShape() {
  const assetUrl = new URL('assets/50a.svg', window.location.href);

  fetch(assetUrl)
    .then((response) => {
      if (!response.ok) throw new Error(`Unable to load SVG: ${response.status}`);
      return response.text();
    })
    .then((svgMarkup) => {
      const document = new DOMParser().parseFromString(svgMarkup, 'image/svg+xml');
      const paths = Array.from(document.querySelectorAll('path'));
      const parsedPoints = paths.flatMap((path) => sampleSvgPath(path, 1400));

      if (parsedPoints.length) {
        state.points = parsedPoints;
        state.coeffs = computeCoefficients(state.points);
        state.currentIndex = 0;
        state.trailPoints = [];
      } else {
        state.points = createNumber50Points();
        state.coeffs = computeCoefficients(state.points);
      }
    })
    .catch((error) => {
      console.warn('Falling back to the handcrafted contour.', error);
    });
}

function computeCoefficients(points) {
  const count = points.length;
  const maxHarmonics = Math.min(state.config.harmonics, Math.max(count - 1, 0));
  const coeffs = [];

  for (let k = -maxHarmonics; k <= maxHarmonics; k += 1) {
    let re = 0;
    let im = 0;

    for (let n = 0; n < count; n += 1) {
      const point = points[n];
      const angle = (2 * Math.PI * k * n) / count;
      re += point.x * Math.cos(angle) + point.y * Math.sin(angle);
      im += point.y * Math.cos(angle) - point.x * Math.sin(angle);
    }

    const scale = 1 / count;
    coeffs.push({
      frequency: k,
      real: re * scale,
      imag: im * scale
    });
  }

  return coeffs;
}

function resizeCanvas() {
  const rect = canvas.getBoundingClientRect();
  const width = rect.width;
  const height = rect.height;

  canvas.width = Math.floor(width * state.dpr);
  canvas.height = Math.floor(height * state.dpr);
  ctx.setTransform(state.dpr, 0, 0, state.dpr, 0, 0);
  initParticles();
}

function initParticles() {
  const width = canvas.clientWidth;
  const height = canvas.clientHeight;
  const count = Math.min(90, Math.round(width / 11));
  state.particles = Array.from({ length: count }, () => ({
    x: Math.random() * width,
    y: Math.random() * height,
    vx: (Math.random() - 0.5) * 0.4,
    vy: (Math.random() - 0.5) * 0.4,
    radius: Math.random() * 1.4 + 0.5
  }));
}

function updateLabels() {
  valueLabels.harmonics.textContent = `${state.config.harmonics}`;
  valueLabels.speed.textContent = `${state.config.speed.toFixed(2)}×`;
  valueLabels.zoom.textContent = `${state.config.zoom.toFixed(2)}×`;
  valueLabels.lineWidth.textContent = `${state.config.lineWidth.toFixed(1)} px`;
  valueLabels.greenStrokeWidth.textContent = `${state.config.greenStrokeWidth.toFixed(1)} px`;
  valueLabels.trail.textContent = `${state.config.trail.toFixed(2)}`;
}

function syncControlsFromConfig() {
  controls.harmonics.value = state.config.harmonics;
  controls.speed.value = state.config.speed;
  controls.zoom.value = state.config.zoom;
  controls.lineWidth.value = state.config.lineWidth;
  controls.greenStrokeWidth.value = state.config.greenStrokeWidth;
  controls.trail.value = state.config.trail;
  controls.showEpicycles.checked = state.config.showEpicycles;
  controls.showParticles.checked = state.config.showParticles;
  controls.accentColor.value = state.config.accent;
  controls.glowColor.value = state.config.glow;

  const themePresets = {
    invap: { accent: '#5ee7ff', glow: '#7c6cff' },
    aurora: { accent: '#34d399', glow: '#a78bfa' },
    solar: { accent: '#fbbf24', glow: '#fb7185' },
    neon: { accent: '#ff4d9d', glow: '#00e0ff' }
  };

  const matchedTheme = Object.entries(themePresets).find(([, palette]) => (
    palette.accent === state.config.accent && palette.glow === state.config.glow
  ));

  if (matchedTheme) {
    controls.themePreset.value = matchedTheme[0];
  }

  updateLabels();
}

function applyTheme(theme) {
  const themes = {
    invap: {
      accent: '#5ee7ff',
      glow: '#7c6cff',
      background: '#020617'
    },
    aurora: {
      accent: '#34d399',
      glow: '#a78bfa',
      background: '#071320'
    },
    solar: {
      accent: '#fbbf24',
      glow: '#fb7185',
      background: '#140c0a'
    },
    neon: {
      accent: '#ff4d9d',
      glow: '#00e0ff',
      background: '#050816'
    }
  };

  const palette = themes[theme];
  if (!palette) return;
  state.config.accent = palette.accent;
  state.config.glow = palette.glow;
  document.documentElement.style.setProperty('--bg', palette.background);
  controls.accentColor.value = palette.accent;
  controls.glowColor.value = palette.glow;
}

function bindControls() {
  document.querySelectorAll('[data-control]').forEach((element) => {
    element.addEventListener('input', (event) => {
      const id = event.target.id;
      if (!id) return;

      if (id === 'harmonics') {
        state.config.harmonics = Number(event.target.value);
      } else if (id === 'speed') {
        state.config.speed = Number(event.target.value);
      } else if (id === 'zoom') {
        state.config.zoom = Number(event.target.value);
      } else if (id === 'lineWidth') {
        state.config.lineWidth = Number(event.target.value);
      } else if (id === 'greenStrokeWidth') {
        state.config.greenStrokeWidth = Number(event.target.value);
      } else if (id === 'trail') {
        state.config.trail = Number(event.target.value);
      } else if (id === 'accentColor') {
        state.config.accent = event.target.value;
      } else if (id === 'glowColor') {
        state.config.glow = event.target.value;
      } else if (id === 'showEpicycles') {
        state.config.showEpicycles = event.target.checked;
      } else if (id === 'showParticles') {
        state.config.showParticles = event.target.checked;
      } else if (id === 'themePreset') {
        applyTheme(event.target.value);
      }

      updateLabels();
      state.coeffs = computeCoefficients(state.points);
    });
  });

  document.getElementById('toggleAnimation').addEventListener('click', () => {
    state.running = !state.running;
    document.getElementById('toggleAnimation').textContent = state.running ? 'Pause' : 'Resume';
  });

  document.getElementById('restartAnimation').addEventListener('click', () => {
    state.currentIndex = 0;
    state.trailPoints = [];
    state.running = true;
    document.getElementById('toggleAnimation').textContent = 'Pause';
  });
}

function drawBackground() {
  const width = canvas.clientWidth;
  const height = canvas.clientHeight;
  const gradient = ctx.createRadialGradient(width * 0.25, height * 0.2, 30, width * 0.5, height * 0.5, width * 0.7);
  gradient.addColorStop(0, '#071426');
  gradient.addColorStop(0.55, '#030712');
  gradient.addColorStop(1, '#01040b');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, width, height);

  const gridSpacing = 42;
  ctx.save();
  ctx.strokeStyle = hexToRgba('#ffffff', 0.03);
  ctx.lineWidth = 1;
  for (let x = 0; x < width; x += gridSpacing) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, height);
    ctx.stroke();
  }
  for (let y = 0; y < height; y += gridSpacing) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(width, y);
    ctx.stroke();
  }
  ctx.restore();
}

function drawParticles() {
  if (!state.config.showParticles) return;

  const width = canvas.clientWidth;
  const height = canvas.clientHeight;
  ctx.save();
  ctx.globalCompositeOperation = 'screen';

  for (let i = 0; i < state.particles.length; i += 1) {
    const particle = state.particles[i];
    particle.x += particle.vx;
    particle.y += particle.vy;

    if (particle.x < 0 || particle.x > width) particle.vx *= -1;
    if (particle.y < 0 || particle.y > height) particle.vy *= -1;

    ctx.beginPath();
    ctx.arc(particle.x, particle.y, particle.radius, 0, Math.PI * 2);
    ctx.fillStyle = hexToRgba(state.config.accent, 0.36);
    ctx.fill();
  }

  for (let i = 0; i < state.particles.length; i += 1) {
    const a = state.particles[i];
    for (let j = i + 1; j < state.particles.length; j += 1) {
      const b = state.particles[j];
      const distance = Math.hypot(a.x - b.x, a.y - b.y);
      if (distance < 110) {
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.strokeStyle = hexToRgba(state.config.glow, 0.06 + (1 - distance / 110) * 0.04);
        ctx.lineWidth = 1;
        ctx.stroke();
      }
    }
  }
  ctx.restore();
}

function drawFrame() {
  const width = canvas.clientWidth;
  const height = canvas.clientHeight;
  ctx.clearRect(0, 0, width, height);
  drawBackground();
  drawParticles();

  const centerX = width / 2;
  const centerY = height / 2;
  const scale = Math.min(width, height) * 0.16 * state.config.zoom;

  if (state.running) {
    state.currentIndex += state.config.speed * 1.25;
  }

  let x = 0;
  let y = 0;
  const tip = { x: 0, y: 0 };

  if (state.coeffs.length === 0) {
    state.coeffs = computeCoefficients(state.points);
  }

  const sampleCount = Math.max(state.points.length, 1);
  const progress = (state.currentIndex % sampleCount) / sampleCount;

  if (state.config.showEpicycles) {
    ctx.save();
    ctx.shadowBlur = 18;
    ctx.shadowColor = state.config.accent;
    ctx.strokeStyle = hexToRgba(state.config.accent, 0.25);
    ctx.lineWidth = 1;
  }

  for (let i = 0; i < state.coeffs.length; i += 1) {
    const coeff = state.coeffs[i];
    const angle = 2 * Math.PI * coeff.frequency * progress;
    const nextX = x + (coeff.real * Math.cos(angle) - coeff.imag * Math.sin(angle));
    const nextY = y + (coeff.real * Math.sin(angle) + coeff.imag * Math.cos(angle));

    if (state.config.showEpicycles) {
      ctx.beginPath();
      ctx.arc(centerX + x * scale, centerY + y * scale, Math.hypot(coeff.real, coeff.imag) * scale, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(centerX + x * scale, centerY + y * scale);
      ctx.lineTo(centerX + nextX * scale, centerY + nextY * scale);
      ctx.stroke();
    }

    x = nextX;
    y = nextY;
  }

  if (state.config.showEpicycles) {
    ctx.restore();
  }

  tip.x = x;
  tip.y = y;

  state.trailPoints.push({ x: tip.x, y: tip.y });
  const maxTrail = Math.max(20, Math.round(120 * state.config.trail));
  if (state.trailPoints.length > maxTrail) {
    state.trailPoints.shift();
  }

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.lineWidth = Math.max(1.1, state.config.greenStrokeWidth);
  ctx.strokeStyle = '#0f3d2b';
  ctx.globalAlpha = 0.95;
  ctx.beginPath();
  state.points.forEach((point, index) => {
    const px = centerX + point.x * scale;
    const py = centerY + point.y * scale;
    if (index === 0) {
      ctx.moveTo(px, py);
    } else {
      ctx.lineTo(px, py);
    }
  });
  ctx.stroke();
  ctx.restore();

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.lineWidth = state.config.lineWidth;
  ctx.strokeStyle = state.config.accent;
  ctx.shadowBlur = 22;
  ctx.shadowColor = state.config.accent;
  ctx.beginPath();
  state.trailPoints.forEach((point, index) => {
    const px = centerX + point.x * scale;
    const py = centerY + point.y * scale;
    if (index === 0) {
      ctx.moveTo(px, py);
    } else {
      ctx.lineTo(px, py);
    }
  });
  ctx.stroke();
  ctx.restore();

  drawInvapLogo();

  ctx.save();
  ctx.beginPath();
  ctx.arc(centerX + tip.x * scale, centerY + tip.y * scale, 4.5, 0, Math.PI * 2);
  ctx.fillStyle = state.config.glow;
  ctx.fill();
  ctx.restore();

  if (!state.running) {
    ctx.save();
    ctx.fillStyle = hexToRgba('#ffffff', 0.7);
    ctx.font = '600 16px Inter';
    ctx.fillText('Paused', 24, 40);
    ctx.restore();
  }

  window.requestAnimationFrame(drawFrame);
}

function boot() {
  state.points = createNumber50Points();
  state.coeffs = computeCoefficients(state.points);
  bindControls();
  syncControlsFromConfig();
  resizeCanvas();
  loadInvapLogo();
  loadSvgShape();
  window.addEventListener('resize', resizeCanvas);
  window.requestAnimationFrame(drawFrame);
}

window.addEventListener('load', boot);
