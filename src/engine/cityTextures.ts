import * as THREE from 'three/webgpu';

function seededRand(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

let cachedGlassFacade: THREE.CanvasTexture | null = null;
let cachedShinjukuFacade: THREE.CanvasTexture | null = null;
let cachedFoundryFacade: THREE.CanvasTexture | null = null;
let cachedCoastFacade: THREE.CanvasTexture | null = null;
let cachedPlazaHexTex: THREE.CanvasTexture | null = null;
let cachedCityGridRoadTex: THREE.CanvasTexture | null = null;
let cachedSeawallTex: THREE.CanvasTexture | null = null;
let cachedSkyGradientTex: THREE.CanvasTexture | null = null;

function finalizeTex(canvas: HTMLCanvasElement, repeatX = 1, repeatY = 1): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.needsUpdate = true;
  return tex;
}

// District 1 — Nexus Core corporate glass curtain wall with lit office bands & structural mullions
export function getNexusGlassFacadeTexture(): THREE.CanvasTexture {
  if (cachedGlassFacade) return cachedGlassFacade;
  const w = 256;
  const h = 512;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  const rand = seededRand(10101);

  ctx.fillStyle = '#0e1726';
  ctx.fillRect(0, 0, w, h);

  // Architectural window bands
  for (let y = 10; y < h; y += 22) {
    const floorLit = rand() > 0.25;
    for (let x = 6; x < w - 4; x += 28) {
      const lit = floorLit && rand() > 0.34;
      if (lit) {
        const pick = rand();
        ctx.fillStyle = pick > 0.85 ? '#38e8ff' : pick > 0.65 ? '#e0f2fe' : pick > 0.45 ? '#fde68a' : '#7dd3fc';
        ctx.globalAlpha = 0.48 + rand() * 0.42;
      } else {
        ctx.fillStyle = '#19283f';
        ctx.globalAlpha = 0.85;
      }
      ctx.fillRect(x, y, 22, 13);
    }
    // Horizontal spandrel steel beam
    ctx.globalAlpha = 1;
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(0, y + 14, w, 7);
  }

  // Vertical curtain-wall mullions
  ctx.fillStyle = '#2c3d57';
  for (let x = 0; x < w; x += 28) {
    ctx.fillRect(x, 0, 4, h);
  }
  // Glowing cyan accent edge trim
  ctx.fillStyle = 'rgba(0, 229, 255, 0.82)';
  ctx.fillRect(0, 0, 3, h);
  ctx.fillRect(w - 3, 0, 3, h);

  cachedGlassFacade = finalizeTex(c, 1, 1);
  return cachedGlassFacade;
}

// District 2 — Neon Shinjuku facade with recessed storefronts & vertical geometric kanji-like neon strips
export function getShinjukuFacadeTexture(): THREE.CanvasTexture {
  if (cachedShinjukuFacade) return cachedShinjukuFacade;
  const w = 256;
  const h = 512;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  const rand = seededRand(20202);

  ctx.fillStyle = '#130d1e';
  ctx.fillRect(0, 0, w, h);

  // Recessed glowing neon storefronts along lower levels
  for (let x = 10; x < w - 18; x += 48) {
    ctx.fillStyle = rand() > 0.5 ? '#ff2e93' : '#00e5ff';
    ctx.globalAlpha = 0.72;
    ctx.fillRect(x, h - 54, 38, 36);
    ctx.fillStyle = '#09070f';
    ctx.globalAlpha = 0.55;
    ctx.fillRect(x + 4, h - 46, 30, 20);
  }
  ctx.globalAlpha = 1;

  // Mid-rise apartments & cyber-windows
  for (let y = 16; y < h - 70; y += 26) {
    for (let x = 12; x < w - 12; x += 30) {
      const p = rand();
      if (p > 0.42) {
        ctx.fillStyle = p > 0.84 ? '#ff2e93' : p > 0.68 ? '#00e5ff' : p > 0.54 ? '#c084fc' : '#ffe4b5';
        ctx.globalAlpha = 0.5 + rand() * 0.45;
      } else {
        ctx.fillStyle = '#231936';
        ctx.globalAlpha = 0.9;
      }
      ctx.fillRect(x, y, 22, 14);
    }
    ctx.globalAlpha = 1;
    ctx.fillStyle = '#1f1630';
    ctx.fillRect(0, y + 16, w, 6);
  }

  // Two vertical neon signboards with crisp geometric kanji-style block glyphs
  const drawSign = (sx: number, color: string) => {
    ctx.fillStyle = '#0a0712';
    ctx.fillRect(sx, 36, 22, 260);
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    ctx.strokeRect(sx + 1, 37, 20, 258);
    ctx.fillStyle = color;
    for (let gy = 52; gy < 276; gy += 28) {
      ctx.fillRect(sx + 5, gy, 12, 3);
      ctx.fillRect(sx + 9, gy, 3, 14);
      if (rand() > 0.35) ctx.fillRect(sx + 5, gy + 11, 12, 3);
      if (rand() > 0.5) ctx.fillRect(sx + 5, gy + 5, 3, 8);
    }
  };
  drawSign(10, '#ff2e93');
  drawSign(w - 32, '#00e5ff');

  cachedShinjukuFacade = finalizeTex(c, 1, 1);
  return cachedShinjukuFacade;
}

// District 3 — Reactor Foundry heavy industrial hazard plating + amber plasma vents
export function getFoundryFacadeTexture(): THREE.CanvasTexture {
  if (cachedFoundryFacade) return cachedFoundryFacade;
  const w = 256;
  const h = 256;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  const rand = seededRand(30303);

  ctx.fillStyle = '#1f1c1b';
  ctx.fillRect(0, 0, w, h);

  // Riveted steel plates
  for (let y = 0; y < h; y += 64) {
    for (let x = 0; x < w; x += 64) {
      const shade = 28 + Math.floor(rand() * 14);
      ctx.fillStyle = `rgb(${shade + 6}, ${shade + 2}, ${shade})`;
      ctx.fillRect(x + 2, y + 2, 60, 60);
      ctx.fillStyle = '#473e39';
      ctx.fillRect(x + 6, y + 6, 4, 4);
      ctx.fillRect(x + 54, y + 6, 4, 4);
      ctx.fillRect(x + 6, y + 54, 4, 4);
      ctx.fillRect(x + 54, y + 54, 4, 4);
    }
  }

  // Glowing amber plasma heat vents
  for (let y = 32; y < h - 40; y += 84) {
    ctx.fillStyle = '#141110';
    ctx.fillRect(28, y, 200, 26);
    ctx.fillStyle = '#f59e0b';
    for (let x = 36; x < 218; x += 18) {
      ctx.fillRect(x, y + 5, 10, 16);
    }
  }

  // Diagonal yellow/black industrial hazard stripe along bottom skirt
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, h - 24, w, 24);
  ctx.clip();
  ctx.fillStyle = '#141110';
  ctx.fillRect(0, h - 24, w, 24);
  ctx.fillStyle = '#eab308';
  for (let x = -32; x < w + 32; x += 28) {
    ctx.beginPath();
    ctx.moveTo(x, h);
    ctx.lineTo(x + 14, h);
    ctx.lineTo(x + 28, h - 24);
    ctx.lineTo(x + 14, h - 24);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();

  cachedFoundryFacade = finalizeTex(c, 1, 1);
  return cachedFoundryFacade;
}

// District 4 — Biomechanical Coastline sleek terraced glass louvers with cool aqua glow
export function getCoastFacadeTexture(): THREE.CanvasTexture {
  if (cachedCoastFacade) return cachedCoastFacade;
  const w = 256;
  const h = 512;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  const rand = seededRand(40404);

  ctx.fillStyle = '#122230';
  ctx.fillRect(0, 0, w, h);

  // Clean horizontal terraced balconies & aqua glass curtain bands
  for (let y = 8; y < h; y += 30) {
    ctx.fillStyle = '#334c63';
    ctx.fillRect(0, y, w, 7);
    ctx.fillStyle = 'rgba(34, 211, 238, 0.52)';
    ctx.fillRect(0, y + 6, w, 2);

    for (let x = 8; x < w - 8; x += 36) {
      ctx.fillStyle = rand() > 0.35 ? '#7dd3fc' : '#1b354b';
      ctx.globalAlpha = rand() > 0.35 ? 0.55 + rand() * 0.35 : 0.9;
      ctx.fillRect(x, y + 10, 28, 16);
    }
    ctx.globalAlpha = 1;
  }

  cachedCoastFacade = finalizeTex(c, 1, 1);
  return cachedCoastFacade;
}

// Nexus Core Hexagonal Battle Plaza deck texture
export function getPlazaHexTexture(): THREE.CanvasTexture {
  if (cachedPlazaHexTex) return cachedPlazaHexTex;
  const size = 512;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;

  ctx.fillStyle = '#04060b';
  ctx.fillRect(0, 0, size, size);

  // Crisp glowing hexagonal tile grid
  const r = 32;
  const h = r * Math.sqrt(3);
  ctx.strokeStyle = 'rgba(0, 229, 255, 0.72)';
  ctx.lineWidth = 2.2;

  for (let row = -1; row < size / h + 2; row++) {
    for (let col = -1; col < size / (r * 1.5) + 2; col++) {
      const cx = col * r * 1.5;
      const cy = row * h + (col % 2 === 0 ? 0 : h * 0.5);
      ctx.beginPath();
      for (let i = 0; i < 6; i++) {
        const a = (Math.PI / 3) * i;
        const px = cx + Math.cos(a) * (r - 2);
        const py = cy + Math.sin(a) * (r - 2);
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.stroke();
    }
  }

  cachedPlazaHexTex = finalizeTex(c, 14, 14);
  return cachedPlazaHexTex;
}

// Open-world grid boulevard lane marking ground texture tiled over the metropolis
export function getCityGridAsphaltTexture(): THREE.CanvasTexture {
  if (cachedCityGridRoadTex) return cachedCityGridRoadTex;
  const size = 512;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const rand = seededRand(50505);

  ctx.fillStyle = '#141923';
  ctx.fillRect(0, 0, size, size);

  const img = ctx.getImageData(0, 0, size, size);
  for (let i = 0; i < size * size; i++) {
    const n = (rand() - 0.5) * 16;
    const o = i * 4;
    img.data[o] = Math.max(8, Math.min(58, img.data[o] + n));
    img.data[o + 1] = Math.max(10, Math.min(62, img.data[o + 1] + n));
    img.data[o + 2] = Math.max(14, Math.min(72, img.data[o + 2] + n));
  }
  ctx.putImageData(img, 0, 0);

  // Subtle boulevard lane guide lines & glowing crosswalk intersections
  ctx.strokeStyle = 'rgba(226, 232, 240, 0.24)';
  ctx.lineWidth = 4;
  ctx.setLineDash([28, 28]);
  ctx.beginPath();
  ctx.moveTo(size / 2, 0);
  ctx.lineTo(size / 2, size);
  ctx.moveTo(0, size / 2);
  ctx.lineTo(size, size / 2);
  ctx.stroke();
  ctx.setLineDash([]);

  ctx.strokeStyle = 'rgba(0, 229, 255, 0.16)';
  ctx.lineWidth = 3;
  ctx.strokeRect(18, 18, size - 36, size - 36);

  cachedCityGridRoadTex = finalizeTex(c, 22, 22);
  return cachedCityGridRoadTex;
}

export function getSeawallTexture(): THREE.CanvasTexture {
  if (cachedSeawallTex) return cachedSeawallTex;
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#334155';
  ctx.fillRect(0, 0, 256, 128);
  for (let x = 0; x < 256; x += 64) {
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 4;
    ctx.strokeRect(x, 0, 64, 128);
  }
  ctx.fillStyle = '#22d3ee';
  ctx.fillRect(0, 108, 256, 6);
  cachedSeawallTex = finalizeTex(c, 6, 1);
  return cachedSeawallTex;
}

// Rich deep twilight-indigo atmospheric sky gradient dome texture (zero empty black void!)
export function getSkyGradientTexture(): THREE.CanvasTexture {
  if (cachedSkyGradientTex) return cachedSkyGradientTex;
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 512;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createLinearGradient(0, 0, 0, 512);
  grad.addColorStop(0.0, '#090d26'); // Deep cosmic indigo zenith
  grad.addColorStop(0.32, '#141e42'); // Twilight sapphire
  grad.addColorStop(0.48, '#28275c'); // Violet horizon haze
  grad.addColorStop(0.54, '#393268'); // City glow horizon band
  grad.addColorStop(0.62, '#142038'); // Lower haze
  grad.addColorStop(1.0, '#070b14');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 512);

  // Subtle starfield speckles in upper hemisphere
  const rand = seededRand(90909);
  for (let i = 0; i < 160; i++) {
    const sx = rand() * 64;
    const sy = rand() * 210;
    ctx.fillStyle = 'rgba(226, 232, 240, 0.55)';
    ctx.fillRect(sx, sy, 1, 1);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  cachedSkyGradientTex = tex;
  return tex;
}
