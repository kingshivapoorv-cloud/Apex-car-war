import * as THREE from 'three/webgpu';

function seededRand(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

let cachedGlassCurtain: THREE.CanvasTexture | null = null;
let cachedBrutalist: THREE.CanvasTexture | null = null;
let cachedCyberMarket: THREE.CanvasTexture | null = null;
let cachedReactorPlating: THREE.CanvasTexture | null = null;
let cachedCoastalTerrace: THREE.CanvasTexture | null = null;
let cachedSidewalkTex: THREE.CanvasTexture | null = null;
let cachedIntersectionTex: THREE.CanvasTexture | null = null;
let cachedPlazaHexTex: THREE.CanvasTexture | null = null;
let cachedSeawallTex: THREE.CanvasTexture | null = null;
let cachedSkyGradientTex: THREE.CanvasTexture | null = null;
let cachedCrescentMoonTex: THREE.CanvasTexture | null = null;
let cachedPuddleTex: THREE.CanvasTexture | null = null;

function finalizeTex(canvas: HTMLCanvasElement, repeatX = 1, repeatY = 1): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.needsUpdate = true;
  return tex;
}

// Facade 1 (512x512): Glass Curtain Wall — reflective deep blue-teal mullions + warm/cool lit interior offices
export function getGlassCurtainFacadeTexture(): THREE.CanvasTexture {
  if (cachedGlassCurtain) return cachedGlassCurtain;
  const S = 512;
  const c = document.createElement('canvas');
  c.width = S;
  c.height = S;
  const ctx = c.getContext('2d')!;
  const rand = seededRand(11101);

  const grad = ctx.createLinearGradient(0, 0, 0, S);
  grad.addColorStop(0, '#0f293e');
  grad.addColorStop(0.5, '#0b1e30');
  grad.addColorStop(1, '#102438');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, S, S);

  for (let y = 12; y < S; y += 32) {
    const floorActive = rand() > 0.2;
    for (let x = 8; x < S - 8; x += 36) {
      const p = rand();
      if (floorActive && p > 0.34) {
        const hue = p > 0.82 ? '#bae6fd' : p > 0.64 ? '#fde68a' : p > 0.48 ? '#38bdf8' : '#7dd3fc';
        ctx.fillStyle = hue;
        ctx.globalAlpha = 0.42 + rand() * 0.46;
        ctx.fillRect(x, y, 28, 19);
        // Subtle interior ceiling reflection stripe
        ctx.fillStyle = '#ffffff';
        ctx.globalAlpha = 0.16;
        ctx.fillRect(x, y, 28, 5);
      } else {
        ctx.fillStyle = '#15324a';
        ctx.globalAlpha = 0.92;
        ctx.fillRect(x, y, 28, 19);
      }
    }
    ctx.globalAlpha = 1;
    // Aluminum spandrel floor beam
    ctx.fillStyle = '#1e2f44';
    ctx.fillRect(0, y + 20, S, 10);
    ctx.fillStyle = '#334e68';
    ctx.fillRect(0, y + 20, S, 2);
  }

  // Crisp vertical curtain-wall steel mullions
  ctx.fillStyle = '#2c4259';
  for (let x = 0; x < S; x += 36) {
    ctx.fillRect(x, 0, 5, S);
  }
  // Subtle cyan edge trim
  ctx.fillStyle = 'rgba(0, 229, 255, 0.75)';
  ctx.fillRect(0, 0, 4, S);
  ctx.fillRect(S - 4, 0, 4, S);

  cachedGlassCurtain = finalizeTex(c, 1, 1);
  return cachedGlassCurtain;
}

// Facade 2 (512x512): Brutalist Concrete and Steel — light-gray concrete ribs, recessed dark slits, panel seams
export function getBrutalistFacadeTexture(): THREE.CanvasTexture {
  if (cachedBrutalist) return cachedBrutalist;
  const S = 512;
  const c = document.createElement('canvas');
  c.width = S;
  c.height = S;
  const ctx = c.getContext('2d')!;
  const rand = seededRand(22202);

  ctx.fillStyle = '#64748b';
  ctx.fillRect(0, 0, S, S);

  // Subtle weathered concrete panel variation
  for (let y = 0; y < S; y += 64) {
    for (let x = 0; x < S; x += 64) {
      const shade = 92 + Math.floor((rand() - 0.5) * 28);
      ctx.fillStyle = `rgb(${shade}, ${shade + 5}, ${shade + 12})`;
      ctx.fillRect(x + 2, y + 2, 60, 60);
      // Seam lines
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 2;
      ctx.strokeRect(x + 1, y + 1, 62, 62);
    }
  }

  // Deep recessed dark window slits with sparse amber interior glow
  for (let y = 18; y < S; y += 64) {
    for (let x = 14; x < S; x += 64) {
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(x, y, 36, 20);
      if (rand() > 0.52) {
        ctx.fillStyle = rand() > 0.7 ? '#f59e0b' : '#cbd5e1';
        ctx.globalAlpha = 0.65;
        ctx.fillRect(x + 4, y + 4, 28, 12);
        ctx.globalAlpha = 1;
      }
      // Concrete hood overhang shadow
      ctx.fillStyle = '#475569';
      ctx.fillRect(x - 4, y - 6, 44, 6);
    }
  }

  // Heavy exterior vertical concrete pilasters
  ctx.fillStyle = '#475569';
  for (let x = 0; x < S; x += 128) {
    ctx.fillRect(x, 0, 12, S);
  }

  cachedBrutalist = finalizeTex(c, 1, 1);
  return cachedBrutalist;
}

// Facade 3 (512x512): Cyber-Market Commercial — bright ground retail awnings, geometric kanji neon panels, balconies
export function getCyberMarketFacadeTexture(): THREE.CanvasTexture {
  if (cachedCyberMarket) return cachedCyberMarket;
  const S = 512;
  const c = document.createElement('canvas');
  c.width = S;
  c.height = S;
  const ctx = c.getContext('2d')!;
  const rand = seededRand(33303);

  ctx.fillStyle = '#1b1429';
  ctx.fillRect(0, 0, S, S);

  // Ground-level bright retail storefronts & awnings
  const shopColors = ['#ff2e93', '#00e5ff', '#f59e0b', '#a855f7'];
  for (let x = 12; x < S - 20; x += 96) {
    const col = shopColors[Math.floor(rand() * shopColors.length)];
    ctx.fillStyle = col;
    ctx.globalAlpha = 0.88;
    ctx.fillRect(x, S - 92, 84, 72);
    ctx.fillStyle = '#110c1c';
    ctx.globalAlpha = 0.52;
    ctx.fillRect(x + 8, S - 76, 68, 44);
    ctx.globalAlpha = 1;
    // Striped shop awning
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(x - 4, S - 102, 92, 12);
    ctx.fillStyle = col;
    for (let ax = x; ax < x + 84; ax += 16) {
      ctx.fillRect(ax, S - 102, 8, 12);
    }
  }

  // Upper residential/commercial balconies & glowing windows
  for (let y = 18; y < S - 120; y += 44) {
    // Balcony slab ledge
    ctx.fillStyle = '#2d2142';
    ctx.fillRect(0, y + 26, S, 10);
    for (let x = 16; x < S - 20; x += 56) {
      const p = rand();
      ctx.fillStyle = p > 0.78 ? '#ff2e93' : p > 0.58 ? '#00e5ff' : p > 0.36 ? '#fde68a' : '#261d3a';
      ctx.fillRect(x, y, 38, 22);
      // Balcony glass railing
      ctx.fillStyle = 'rgba(226, 232, 240, 0.25)';
      ctx.fillRect(x - 4, y + 18, 46, 8);
    }
  }

  // Protruding vertical geometric kanji-style neon signboards
  const drawSign = (sx: number, col: string) => {
    ctx.fillStyle = '#090612';
    ctx.fillRect(sx, 28, 36, 300);
    ctx.strokeStyle = col;
    ctx.lineWidth = 3;
    ctx.strokeRect(sx + 1, 29, 34, 298);
    ctx.fillStyle = col;
    for (let gy = 48; gy < 306; gy += 36) {
      ctx.fillRect(sx + 7, gy, 22, 4);
      ctx.fillRect(sx + 16, gy, 4, 20);
      if (rand() > 0.35) ctx.fillRect(sx + 7, gy + 16, 22, 4);
      if (rand() > 0.45) ctx.fillRect(sx + 7, gy + 6, 4, 12);
    }
  };
  drawSign(12, '#ff2e93');
  drawSign(S - 48, '#00e5ff');

  cachedCyberMarket = finalizeTex(c, 1, 1);
  return cachedCyberMarket;
}

// Facade 4 (512x512): Industrial Reactor Plating — riveted gunmetal armor, amber hazard stripes, orange vents
export function getReactorPlatingFacadeTexture(): THREE.CanvasTexture {
  if (cachedReactorPlating) return cachedReactorPlating;
  const S = 512;
  const c = document.createElement('canvas');
  c.width = S;
  c.height = S;
  const ctx = c.getContext('2d')!;
  const rand = seededRand(44404);

  ctx.fillStyle = '#2d3138';
  ctx.fillRect(0, 0, S, S);

  // Heavy riveted gunmetal armor plating
  for (let y = 0; y < S; y += 64) {
    for (let x = 0; x < S; x += 128) {
      const shade = 48 + Math.floor(rand() * 20);
      ctx.fillStyle = `rgb(${shade}, ${shade + 4}, ${shade + 8})`;
      ctx.fillRect(x + 3, y + 3, 122, 58);
      ctx.strokeStyle = '#181a1f';
      ctx.lineWidth = 3;
      ctx.strokeRect(x + 2, y + 2, 124, 60);
      // Corner rivets
      ctx.fillStyle = '#737d8c';
      for (const [rx, ry] of [[10, 10], [114, 10], [10, 50], [114, 50]]) {
        ctx.fillRect(x + rx, y + ry, 4, 4);
      }
    }
  }

  // Glowing orange furnace vent louvers
  for (let y = 52; y < S - 76; y += 128) {
    ctx.fillStyle = '#121316';
    ctx.fillRect(42, y, S - 84, 52);
    for (let lx = 56; lx < S - 64; lx += 28) {
      ctx.fillStyle = '#f59e0b';
      ctx.fillRect(lx, y + 10, 16, 32);
      ctx.fillStyle = '#fde68a';
      ctx.fillRect(lx + 4, y + 14, 8, 12);
    }
  }

  // Bold diagonal yellow-black industrial hazard band across bottom
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, S - 46, S, 46);
  ctx.clip();
  ctx.fillStyle = '#141518';
  ctx.fillRect(0, S - 46, S, 46);
  ctx.fillStyle = '#f59e0b';
  for (let x = -64; x < S + 64; x += 48) {
    ctx.beginPath();
    ctx.moveTo(x, S);
    ctx.lineTo(x + 24, S);
    ctx.lineTo(x + 48, S - 46);
    ctx.lineTo(x + 24, S - 46);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();

  cachedReactorPlating = finalizeTex(c, 1, 1);
  return cachedReactorPlating;
}

// Facade 5 (512x512): Coastal Luxury Terrace — pale metallic slabs, wrap-around cyan glass balconies
export function getCoastalTerraceFacadeTexture(): THREE.CanvasTexture {
  if (cachedCoastalTerrace) return cachedCoastalTerrace;
  const S = 512;
  const c = document.createElement('canvas');
  c.width = S;
  c.height = S;
  const ctx = c.getContext('2d')!;
  const rand = seededRand(55505);

  ctx.fillStyle = '#1f3648';
  ctx.fillRect(0, 0, S, S);

  for (let y = 0; y < S; y += 52) {
    // Sleek pale metallic slab lip
    ctx.fillStyle = '#94b2c7';
    ctx.fillRect(0, y + 36, S, 12);
    ctx.fillStyle = '#e0f2fe';
    ctx.fillRect(0, y + 36, S, 3);
    // Cyan-lit glass balcony strip
    ctx.fillStyle = 'rgba(34, 211, 238, 0.56)';
    ctx.fillRect(0, y + 26, S, 10);

    for (let x = 14; x < S - 14; x += 62) {
      const lit = rand() > 0.3;
      ctx.fillStyle = lit ? (rand() > 0.65 ? '#e0f2fe' : '#7dd3fc') : '#15293a';
      ctx.globalAlpha = lit ? 0.65 + rand() * 0.3 : 0.9;
      ctx.fillRect(x, y + 4, 48, 22);
    }
    ctx.globalAlpha = 1;
  }

  cachedCoastalTerrace = finalizeTex(c, 1, 1);
  return cachedCoastalTerrace;
}

// Raised light concrete pedestrian sidewalk texture (Layer C at y = 0.22)
export function getSidewalkConcreteTexture(): THREE.CanvasTexture {
  if (cachedSidewalkTex) return cachedSidewalkTex;
  const S = 256;
  const c = document.createElement('canvas');
  c.width = S;
  c.height = S;
  const ctx = c.getContext('2d')!;
  const rand = seededRand(66606);

  ctx.fillStyle = '#475569';
  ctx.fillRect(0, 0, S, S);

  for (let y = 0; y < S; y += 64) {
    for (let x = 0; x < S; x += 64) {
      const tone = 68 + Math.floor(rand() * 18);
      ctx.fillStyle = `rgb(${tone}, ${tone + 6}, ${tone + 14})`;
      ctx.fillRect(x + 2, y + 2, 60, 60);
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 2;
      ctx.strokeRect(x + 1, y + 1, 62, 62);
    }
  }
  // Subtle sidewalk speckle grain
  for (let i = 0; i < 600; i++) {
    ctx.fillStyle = rand() > 0.5 ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.08)';
    ctx.fillRect(rand() * S, rand() * S, 2, 2);
  }
  cachedSidewalkTex = finalizeTex(c, 6, 6);
  return cachedSidewalkTex;
}

// Intersection decal texture: white crosswalk stripes, stop bars, directional arrows & cyan/amber corner accents
export function getIntersectionMarkingTexture(): THREE.CanvasTexture {
  if (cachedIntersectionTex) return cachedIntersectionTex;
  const S = 256;
  const c = document.createElement('canvas');
  c.width = S;
  c.height = S;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, S, S);

  // White crosswalk stripes on all 4 edges
  ctx.fillStyle = 'rgba(241, 245, 249, 0.85)';
  for (let i = 38; i <= S - 54; i += 22) {
    ctx.fillRect(i, 6, 12, 26); // north
    ctx.fillRect(i, S - 32, 12, 26); // south
    ctx.fillRect(6, i, 26, 12); // west
    ctx.fillRect(S - 32, i, 26, 12); // east
  }

  // Stop bars
  ctx.fillRect(36, 38, S - 72, 5);
  ctx.fillRect(36, S - 43, S - 72, 5);
  ctx.fillRect(38, 36, 5, S - 72);
  ctx.fillRect(S - 43, 36, 5, S - 72);

  // Glowing cyan/amber intersection corner strips
  ctx.fillStyle = '#00e5ff';
  ctx.fillRect(2, 2, 24, 5); ctx.fillRect(2, 2, 5, 24);
  ctx.fillRect(S - 26, 2, 24, 5); ctx.fillRect(S - 7, 2, 5, 24);
  ctx.fillStyle = '#f59e0b';
  ctx.fillRect(2, S - 7, 24, 5); ctx.fillRect(2, S - 26, 5, 24);
  ctx.fillRect(S - 26, S - 7, 24, 5); ctx.fillRect(S - 7, S - 26, 5, 24);

  // Center subtle diamond turning marker
  ctx.strokeStyle = 'rgba(250, 204, 21, 0.35)';
  ctx.lineWidth = 3;
  ctx.strokeRect(S / 2 - 22, S / 2 - 22, 44, 44);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  cachedIntersectionTex = tex;
  return cachedIntersectionTex;
}

// Soft rain-puddle specular patch texture
export function getPuddlePatchTexture(): THREE.CanvasTexture {
  if (cachedPuddleTex) return cachedPuddleTex;
  const S = 128;
  const c = document.createElement('canvas');
  c.width = S;
  c.height = S;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createRadialGradient(S / 2, S / 2, 8, S / 2, S / 2, 56);
  grad.addColorStop(0, 'rgba(186, 230, 253, 0.38)');
  grad.addColorStop(0.55, 'rgba(56, 189, 248, 0.16)');
  grad.addColorStop(1, 'rgba(56, 189, 248, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, S, S);
  const tex = new THREE.CanvasTexture(c);
  tex.needsUpdate = true;
  cachedPuddleTex = tex;
  return cachedPuddleTex;
}

// Dark obsidian Nexus hex plaza texture with crisp glowing cyan grooves
export function getPlazaHexTexture(): THREE.CanvasTexture {
  if (cachedPlazaHexTex) return cachedPlazaHexTex;
  const size = 512;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;

  ctx.fillStyle = '#05080f';
  ctx.fillRect(0, 0, size, size);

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

  cachedPlazaHexTex = finalizeTex(c, 12, 12);
  return cachedPlazaHexTex;
}

export function getSeawallTexture(): THREE.CanvasTexture {
  if (cachedSeawallTex) return cachedSeawallTex;
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#475569';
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

// Glowing Crescent Moon CanvasTexture (replaces flat solid sphere!)
export function getCrescentMoonTexture(): THREE.CanvasTexture {
  if (cachedCrescentMoonTex) return cachedCrescentMoonTex;
  const S = 256;
  const c = document.createElement('canvas');
  c.width = S;
  c.height = S;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, S, S);

  // Soft outer corona glow
  const halo = ctx.createRadialGradient(S * 0.5, S * 0.5, S * 0.16, S * 0.5, S * 0.5, S * 0.5);
  halo.addColorStop(0, 'rgba(186, 230, 253, 0.58)');
  halo.addColorStop(0.45, 'rgba(99, 102, 241, 0.2)');
  halo.addColorStop(1, 'rgba(56, 189, 248, 0)');
  ctx.fillStyle = halo;
  ctx.fillRect(0, 0, S, S);

  // Crisp glowing crescent using destination-out mask
  const off = document.createElement('canvas');
  off.width = S;
  off.height = S;
  const octx = off.getContext('2d')!;
  octx.fillStyle = '#f0f9ff';
  octx.beginPath();
  octx.arc(S * 0.5, S * 0.5, S * 0.24, 0, Math.PI * 2);
  octx.fill();
  octx.globalCompositeOperation = 'destination-out';
  octx.beginPath();
  octx.arc(S * 0.58, S * 0.44, S * 0.21, 0, Math.PI * 2);
  octx.fill();

  ctx.drawImage(off, 0, 0);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  cachedCrescentMoonTex = tex;
  return cachedCrescentMoonTex;
}

// Deep twilight-indigo-to-violet atmospheric sky gradient dome
export function getSkyGradientTexture(): THREE.CanvasTexture {
  if (cachedSkyGradientTex) return cachedSkyGradientTex;
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 512;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createLinearGradient(0, 0, 0, 512);
  grad.addColorStop(0.0, '#070a1e'); // deep cosmic indigo zenith
  grad.addColorStop(0.28, '#131b42'); // twilight sapphire
  grad.addColorStop(0.45, '#2b2258'); // deep twilight violet
  grad.addColorStop(0.53, '#4c3275'); // glowing violet-rose city horizon
  grad.addColorStop(0.62, '#18243f'); // lower haze
  grad.addColorStop(1.0, '#070b14');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 512);

  const rand = seededRand(90909);
  for (let i = 0; i < 200; i++) {
    const sx = rand() * 64;
    const sy = rand() * 205;
    ctx.fillStyle = 'rgba(226, 232, 240, 0.65)';
    ctx.fillRect(sx, sy, 1, 1);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  cachedSkyGradientTex = tex;
  return tex;
}

let cachedGlassBreachTex: THREE.CanvasTexture | null = null;
let cachedBlastCraterTex: THREE.CanvasTexture | null = null;
let cachedMoltenScorchTex: THREE.CanvasTexture | null = null;

// Shattered skyscraper window breach decal (Kinetic / Vulcan hits)
export function getGlassBreachDecalTexture(): THREE.CanvasTexture {
  if (cachedGlassBreachTex) return cachedGlassBreachTex;
  const S = 256;
  const c = document.createElement('canvas');
  c.width = S;
  c.height = S;
  const ctx = c.getContext('2d')!;
  const rand = seededRand(77412);
  ctx.clearRect(0, 0, S, S);

  // Dark breached interior hole
  const grad = ctx.createRadialGradient(S / 2, S / 2, 10, S / 2, S / 2, 108);
  grad.addColorStop(0, 'rgba(3, 6, 12, 0.96)');
  grad.addColorStop(0.55, 'rgba(8, 16, 28, 0.72)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, S, S);

  // Radial jagged spiderweb glass cracks
  ctx.strokeStyle = 'rgba(186, 230, 253, 0.92)';
  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * Math.PI * 2 + (rand() - 0.5) * 0.25;
    ctx.lineWidth = i % 3 === 0 ? 2.4 : 1.2;
    ctx.beginPath();
    ctx.moveTo(S / 2, S / 2);
    let r = 16;
    while (r < 118) {
      const jr = r + 14 + rand() * 18;
      const ja = a + (rand() - 0.5) * 0.14;
      ctx.lineTo(S / 2 + Math.cos(ja) * jr, S / 2 + Math.sin(ja) * jr);
      r = jr;
    }
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  cachedGlassBreachTex = tex;
  return tex;
}

// Blackened glowing blast-crater decal (Explosive / Missile hits)
export function getBlastCraterDecalTexture(): THREE.CanvasTexture {
  if (cachedBlastCraterTex) return cachedBlastCraterTex;
  const S = 256;
  const c = document.createElement('canvas');
  c.width = S;
  c.height = S;
  const ctx = c.getContext('2d')!;
  const rand = seededRand(88201);
  ctx.clearRect(0, 0, S, S);

  const outer = ctx.createRadialGradient(S / 2, S / 2, 16, S / 2, S / 2, 122);
  outer.addColorStop(0, 'rgba(6, 5, 6, 0.98)');
  outer.addColorStop(0.45, 'rgba(28, 12, 6, 0.88)');
  outer.addColorStop(0.75, 'rgba(8, 8, 10, 0.55)');
  outer.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = outer;
  ctx.fillRect(0, 0, S, S);

  // Hot glowing ember ring inside crater
  const ember = ctx.createRadialGradient(S / 2, S / 2, 4, S / 2, S / 2, 58);
  ember.addColorStop(0, 'rgba(255, 224, 150, 0.9)');
  ember.addColorStop(0.45, 'rgba(255, 92, 18, 0.72)');
  ember.addColorStop(1, 'rgba(255, 42, 0, 0)');
  ctx.fillStyle = ember;
  ctx.beginPath();
  ctx.arc(S / 2, S / 2, 58, 0, Math.PI * 2);
  ctx.fill();

  // Scorched spall cracks
  ctx.strokeStyle = 'rgba(255, 138, 60, 0.55)';
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2 + rand() * 0.25;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(S / 2 + Math.cos(a) * 18, S / 2 + Math.sin(a) * 18);
    ctx.lineTo(S / 2 + Math.cos(a + 0.08) * 102, S / 2 + Math.sin(a + 0.08) * 102);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  cachedBlastCraterTex = tex;
  return tex;
}

// Glowing white-to-orange molten scorch decal (Thermal Laser hits)
export function getMoltenScorchDecalTexture(): THREE.CanvasTexture {
  if (cachedMoltenScorchTex) return cachedMoltenScorchTex;
  const S = 256;
  const c = document.createElement('canvas');
  c.width = S;
  c.height = S;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, S, S);

  const slag = ctx.createRadialGradient(S / 2, S / 2, 8, S / 2, S / 2, 118);
  slag.addColorStop(0, 'rgba(255, 252, 224, 0.98)');
  slag.addColorStop(0.24, 'rgba(255, 128, 18, 0.92)');
  slag.addColorStop(0.55, 'rgba(130, 24, 8, 0.65)');
  slag.addColorStop(0.85, 'rgba(18, 10, 10, 0.45)');
  slag.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = slag;
  ctx.fillRect(0, 0, S, S);

  // Diagonal molten slash streak
  ctx.save();
  ctx.translate(S / 2, S / 2);
  ctx.rotate(-0.28);
  const slash = ctx.createLinearGradient(-100, 0, 100, 0);
  slash.addColorStop(0, 'rgba(255, 80, 0, 0)');
  slash.addColorStop(0.5, 'rgba(255, 248, 210, 0.98)');
  slash.addColorStop(1, 'rgba(255, 80, 0, 0)');
  ctx.fillStyle = slash;
  ctx.fillRect(-100, -10, 200, 20);
  ctx.restore();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  cachedMoltenScorchTex = tex;
  return tex;
}

