import * as THREE from 'three';

/**
 * Procedural PBR textures with independent Albedo, Roughness, and Bump maps
 * for Little Nightmares × Sci-Fi Horror tactile atmosphere.
 */

function makeCanvas(w, h) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  return canvas;
}

// Deterministic pseudo-random helper for consistent grime/wear
function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Industrial rusted & damp steel floor plates (Alien / Little Nightmares ship belly vibe)
 */
export function createIndustrialFloorTextures() {
  const size = 512;
  const rand = mulberry32(4219);

  const albedoCanvas = makeCanvas(size, size);
  const aCtx = albedoCanvas.getContext('2d');

  const bumpCanvas = makeCanvas(size, size);
  const bCtx = bumpCanvas.getContext('2d');

  const roughCanvas = makeCanvas(size, size);
  const rCtx = roughCanvas.getContext('2d');

  // Deep dark wet obsidian-iron steel deck (matches dark reflective Cryo-Bay plating!)
  aCtx.fillStyle = '#11161c';
  aCtx.fillRect(0, 0, size, size);

  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);

  rCtx.fillStyle = '#767676'; // damp semi-gloss base catching crisp cold reflections
  rCtx.fillRect(0, 0, size, size);

  // Grime patches & wet condensation puddles (glossy specular reflections of Moon & Kimi!)
  for (let i = 0; i < 72; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const rad = 28 + rand() * 96;
    const isRust = rand() > 0.72;
    const isDamp = rand() > 0.42;

    const g = aCtx.createRadialGradient(x, y, 2, x, y, rad);
    if (isRust) {
      g.addColorStop(0, 'rgba(54, 34, 22, 0.22)');
      g.addColorStop(1, 'rgba(54, 34, 22, 0)');
    } else {
      g.addColorStop(0, 'rgba(6, 9, 13, 0.42)');
      g.addColorStop(1, 'rgba(6, 9, 13, 0)');
    }
    aCtx.fillStyle = g;
    aCtx.fillRect(0, 0, size, size);

    if (isDamp) {
      const rg = rCtx.createRadialGradient(x, y, 2, x, y, rad * 0.9);
      rg.addColorStop(0, 'rgba(26, 26, 26, 0.82)'); // wet mirror-like condensation sheen!
      rg.addColorStop(1, 'rgba(26, 26, 26, 0)');
      rCtx.fillStyle = rg;
      rCtx.fillRect(0, 0, size, size);
    }
  }

  // Steel plate grid seams (2x2 plates per tile)
  const drawSeam = (ctx, color, width) => {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    for (const pos of [0, size / 2, size]) {
      ctx.beginPath();
      ctx.moveTo(pos, 0);
      ctx.lineTo(pos, size);
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(0, pos);
      ctx.lineTo(size, pos);
      ctx.stroke();
    }
  };

  drawSeam(aCtx, '#0b0e12', 5);
  drawSeam(bCtx, '#1c1c1c', 6);
  drawSeam(rCtx, '#e5e5e5', 6);

  // Raised diamond tread & corner rivets
  for (let py = 0; py < 2; py++) {
    for (let px = 0; px < 2; px++) {
      const ox = px * (size / 2);
      const oy = py * (size / 2);

      // Subtle anti-slip dash tread
      bCtx.fillStyle = '#9a9a9a';
      aCtx.fillStyle = 'rgba(200, 215, 230, 0.04)';
      for (let gx = 28; gx < size / 2 - 20; gx += 32) {
        for (let gy = 28; gy < size / 2 - 20; gy += 32) {
          const horiz = ((gx + gy) / 32) % 2 === 0;
          const rw = horiz ? 12 : 4;
          const rh = horiz ? 4 : 12;
          bCtx.fillRect(ox + gx, oy + gy, rw, rh);
          aCtx.fillRect(ox + gx, oy + gy, rw, rh);
        }
      }

      // Corner rivets
      const corners = [
        [14, 14],
        [size / 2 - 14, 14],
        [14, size / 2 - 14],
        [size / 2 - 14, size / 2 - 14],
      ];
      for (const [cx, cy] of corners) {
        aCtx.fillStyle = '#2d343d';
        aCtx.beginPath();
        aCtx.arc(ox + cx, oy + cy, 3.5, 0, Math.PI * 2);
        aCtx.fill();

        bCtx.fillStyle = '#d4d4d4';
        bCtx.beginPath();
        bCtx.arc(ox + cx, oy + cy, 3.5, 0, Math.PI * 2);
        bCtx.fill();
      }
    }
  }

  // Fine surface scratches
  for (let i = 0; i < 120; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const len = 8 + rand() * 34;
    const ang = rand() * Math.PI * 2;
    aCtx.strokeStyle = 'rgba(170, 185, 200, 0.055)';
    aCtx.lineWidth = 1;
    aCtx.beginPath();
    aCtx.moveTo(x, y);
    aCtx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
    aCtx.stroke();
  }

  const wrap = (tex, isSRGB) => {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(5, 5);
    if (isSRGB) tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  };

  return {
    map: wrap(new THREE.CanvasTexture(albedoCanvas), true),
    bumpMap: wrap(new THREE.CanvasTexture(bumpCanvas), false),
    roughnessMap: wrap(new THREE.CanvasTexture(roughCanvas), false),
  };
}

/**
 * Astronaut inner thermal/liquid-cooling undersuit (LCVG) fabric textures:
 * Fine technical diamond/rib knit, subtle quilted padding seams, light dust/wear.
 */
export function createUndersuitTextures() {
  const size = 512;
  const rand = mulberry32(8831);

  const albedoCanvas = makeCanvas(size, size);
  const aCtx = albedoCanvas.getContext('2d');

  const bumpCanvas = makeCanvas(size, size);
  const bCtx = bumpCanvas.getContext('2d');

  const roughCanvas = makeCanvas(size, size);
  const rCtx = roughCanvas.getContext('2d');

  // Weathered desaturated light-ash / off-white EVA thermal inner layer
  aCtx.fillStyle = '#b9bfc4';
  aCtx.fillRect(0, 0, size, size);

  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);

  rCtx.fillStyle = '#d4d4d4'; // soft matte fabric
  rCtx.fillRect(0, 0, size, size);

  // Fine horizontal thermal rib-knit weave
  for (let y = 0; y < size; y += 4) {
    aCtx.fillStyle = y % 8 === 0 ? 'rgba(35, 42, 50, 0.07)' : 'rgba(255, 255, 255, 0.04)';
    aCtx.fillRect(0, y, size, 2);

    bCtx.fillStyle = y % 8 === 0 ? '#6c6c6c' : '#949494';
    bCtx.fillRect(0, y, size, 2);
  }

  // Subtle vertical LCVG cooling micro-channel stitching lines
  for (let x = 0; x < size; x += 32) {
    aCtx.strokeStyle = 'rgba(46, 62, 74, 0.24)';
    aCtx.lineWidth = 2;
    aCtx.beginPath();
    aCtx.moveTo(x, 0);
    aCtx.lineTo(x, size);
    aCtx.stroke();

    // Fine coiled tubing trace right beside seam
    aCtx.strokeStyle = 'rgba(72, 102, 118, 0.22)';
    aCtx.lineWidth = 1.3;
    aCtx.beginPath();
    for (let y = 0; y <= size; y += 8) {
      const wave = Math.sin(y * 0.22) * 3.2;
      if (y === 0) aCtx.moveTo(x + 16 + wave, y);
      else aCtx.lineTo(x + 16 + wave, y);
    }
    aCtx.stroke();

    bCtx.strokeStyle = '#505050';
    bCtx.lineWidth = 2.5;
    bCtx.beginPath();
    bCtx.moveTo(x, 0);
    bCtx.lineTo(x, size);
    bCtx.stroke();

    bCtx.strokeStyle = '#a8a8a8';
    bCtx.lineWidth = 2;
    bCtx.beginPath();
    for (let y = 0; y <= size; y += 8) {
      const wave = Math.sin(y * 0.22) * 3.2;
      if (y === 0) bCtx.moveTo(x + 16 + wave, y);
      else bCtx.lineTo(x + 16 + wave, y);
    }
    bCtx.stroke();
  }

  // Subtle Little Nightmares-style grime & dust mottling
  for (let i = 0; i < 48; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const rad = 22 + rand() * 72;
    const g = aCtx.createRadialGradient(x, y, 2, x, y, rad);
    g.addColorStop(0, 'rgba(42, 40, 38, 0.14)');
    g.addColorStop(1, 'rgba(42, 40, 38, 0)');
    aCtx.fillStyle = g;
    aCtx.fillRect(0, 0, size, size);
  }

  const wrap = (tex, isSRGB) => {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(2, 2);
    if (isSRGB) tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  };

  return {
    map: wrap(new THREE.CanvasTexture(albedoCanvas), true),
    bumpMap: wrap(new THREE.CanvasTexture(bumpCanvas), false),
    roughnessMap: wrap(new THREE.CanvasTexture(roughCanvas), false),
  };
}

/**
 * Face texture for the amnesiac protagonist:
 * Upper half of face directly masked in deep pitch shadow underneath the long black bangs,
 * lower face pale & gender-neutral with soft subtle lips.
 */
export function createShadowedFaceTexture() {
  const w = 512;
  const h = 512;
  const canvas = makeCanvas(w, h);
  const ctx = canvas.getContext('2d');

  // Pale desaturated horror skin base
  ctx.fillStyle = '#d4cbc3';
  ctx.fillRect(0, 0, w, h);

  // Subtle cool cheek/chin modeling
  const skinGrad = ctx.createLinearGradient(0, 0, 0, h);
  skinGrad.addColorStop(0, '#c8beb5');
  skinGrad.addColorStop(0.75, '#d7cec7');
  skinGrad.addColorStop(1, '#b6aba3');
  ctx.fillStyle = skinGrad;
  ctx.fillRect(0, 0, w, h);

  // Upper half of face painted pitch-black / deep ink shadow beneath the long bangs!
  // UV y=0 is top of head, y=0.5 is equator (eye line), y=0.62 is nose tip, y=0.72 is mouth.
  const shadowGrad = ctx.createLinearGradient(0, h * 0.48, 0, h * 0.61);
  shadowGrad.addColorStop(0, 'rgba(6, 7, 10, 1)');
  shadowGrad.addColorStop(0.55, 'rgba(7, 8, 12, 0.98)');
  shadowGrad.addColorStop(0.84, 'rgba(12, 13, 18, 0.72)');
  shadowGrad.addColorStop(1, 'rgba(18, 19, 24, 0)');

  ctx.fillStyle = '#06070a';
  ctx.fillRect(0, 0, w, h * 0.50);
  ctx.fillStyle = shadowGrad;
  ctx.fillRect(0, h * 0.48, w, h * 0.14);

  // Subtle organic vertical shadow streaks from overhanging bangs
  ctx.fillStyle = 'rgba(6, 7, 10, 0.55)';
  const streakCenters = [0.40, 0.445, 0.5, 0.555, 0.60];
  for (const sc of streakCenters) {
    ctx.beginPath();
    ctx.moveTo(w * (sc - 0.025), h * 0.52);
    ctx.lineTo(w * (sc + 0.025), h * 0.52);
    ctx.lineTo(w * sc, h * 0.615);
    ctx.closePath();
    ctx.fill();
  }

  // Quiet neutral mouth (center front of sphere UV is around u = 0.5 when rotated properly)
  // Using SphereGeometry: phiStart = -PI/2 puts u=0.5 squarely on +Z front!
  const mx = w * 0.5;
  const my = h * 0.695;

  // Faint shadow under lower lip
  ctx.fillStyle = 'rgba(115, 92, 86, 0.35)';
  ctx.beginPath();
  ctx.ellipse(mx, my + 8, 14, 4, 0, 0, Math.PI * 2);
  ctx.fill();

  // Subtle closed neutral mouth line
  ctx.strokeStyle = 'rgba(92, 68, 66, 0.72)';
  ctx.lineWidth = 3.2;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(mx - 19, my);
  ctx.quadraticCurveTo(mx, my + 2.5, mx + 19, my);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Industrial rusted bulkhead wall texture
 */
export function createWallTextures() {
  const size = 512;
  const rand = mulberry32(9912);
  const albedo = makeCanvas(size, size);
  const aCtx = albedo.getContext('2d');
  const bump = makeCanvas(size, size);
  const bCtx = bump.getContext('2d');

  aCtx.fillStyle = '#141b22';
  aCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);

  // Vertical industrial grime drips
  for (let i = 0; i < 80; i++) {
    const x = rand() * size;
    const w = 3 + rand() * 14;
    const h = 40 + rand() * 340;
    const y = rand() * (size - h * 0.4);
    const g = aCtx.createLinearGradient(0, y, 0, y + h);
    g.addColorStop(0, 'rgba(8, 11, 14, 0.42)');
    g.addColorStop(1, 'rgba(8, 11, 14, 0)');
    aCtx.fillStyle = g;
    aCtx.fillRect(x, y, w, h);
  }

  // Horizontal panel ribbing
  for (let y = 0; y < size; y += 128) {
    aCtx.fillStyle = '#0c1015';
    aCtx.fillRect(0, y, size, 6);
    bCtx.fillStyle = '#303030';
    bCtx.fillRect(0, y, size, 8);
  }

  // Subtle rust stains
  for (let i = 0; i < 28; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 20 + rand() * 75;
    const g = aCtx.createRadialGradient(x, y, 2, x, y, r);
    g.addColorStop(0, 'rgba(72, 42, 24, 0.22)');
    g.addColorStop(1, 'rgba(72, 42, 24, 0)');
    aCtx.fillStyle = g;
    aCtx.fillRect(0, 0, size, size);
  }

  const map = new THREE.CanvasTexture(albedo);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(3, 2);
  map.colorSpace = THREE.SRGBColorSpace;

  const bumpMap = new THREE.CanvasTexture(bump);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(3, 2);

  return { map, bumpMap };
}
