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
let cachedOfficePBR: { map: THREE.CanvasTexture; roughnessMap: THREE.CanvasTexture; emissiveMap: THREE.CanvasTexture } | null = null;
let cachedContactAOTex: THREE.CanvasTexture | null = null;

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
  grad.addColorStop(0, '#0a131d');
  grad.addColorStop(0.5, '#091019');
  grad.addColorStop(1, '#0d1826');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, S, S);

  for (let y = 12; y < S; y += 32) {
    const floorActive = rand() > 0.38;
    for (let x = 8; x < S - 8; x += 36) {
      const p = rand();
      if (floorActive && p > 0.62) {
        // Sparse warm amber office pockets + occasional cool blue monitors
        const hue = p > 0.88 ? '#d97706' : p > 0.74 ? '#f59e0b' : '#38bdf8';
        ctx.fillStyle = hue;
        ctx.globalAlpha = 0.24 + rand() * 0.28;
        ctx.fillRect(x, y, 28, 19);
        ctx.fillStyle = '#0f172a';
        ctx.globalAlpha = 0.35;
        ctx.fillRect(x + 12, y, 2, 19);
      } else {
        ctx.fillStyle = '#0e1d2c';
        ctx.globalAlpha = 0.94;
        ctx.fillRect(x, y, 28, 19);
      }
    }
    ctx.globalAlpha = 1;
    // Dark gunmetal spandrel floor beam
    ctx.fillStyle = '#15202b';
    ctx.fillRect(0, y + 20, S, 10);
    ctx.fillStyle = '#243445';
    ctx.fillRect(0, y + 20, S, 2);
  }

  // Crisp vertical steel mullions
  ctx.fillStyle = '#1b2836';
  for (let x = 0; x < S; x += 36) {
    ctx.fillRect(x, 0, 5, S);
  }

  cachedGlassCurtain = finalizeTex(c, 1, 1);
  return cachedGlassCurtain;
}

// Facade 2 (512x512): Brutalist Charcoal Concrete & Steel — dark concrete ribs, recessed slits, subtle amber glow
export function getBrutalistFacadeTexture(): THREE.CanvasTexture {
  if (cachedBrutalist) return cachedBrutalist;
  const S = 512;
  const c = document.createElement('canvas');
  c.width = S;
  c.height = S;
  const ctx = c.getContext('2d')!;
  const rand = seededRand(22202);

  ctx.fillStyle = '#1c232d';
  ctx.fillRect(0, 0, S, S);

  // Weathered dark charcoal concrete panel variation
  for (let y = 0; y < S; y += 64) {
    for (let x = 0; x < S; x += 64) {
      const shade = 28 + Math.floor((rand() - 0.5) * 14);
      ctx.fillStyle = `rgb(${shade}, ${shade + 4}, ${shade + 9})`;
      ctx.fillRect(x + 2, y + 2, 60, 60);
      ctx.strokeStyle = '#11161d';
      ctx.lineWidth = 2;
      ctx.strokeRect(x + 1, y + 1, 62, 62);
    }
  }

  // Deep recessed dark window slits with sparse warm amber office glow
  for (let y = 18; y < S; y += 64) {
    for (let x = 14; x < S; x += 64) {
      ctx.fillStyle = '#080c12';
      ctx.fillRect(x, y, 36, 20);
      if (rand() > 0.72) {
        ctx.fillStyle = '#f59e0b';
        ctx.globalAlpha = 0.34 + rand() * 0.24;
        ctx.fillRect(x + 4, y + 4, 28, 12);
        ctx.globalAlpha = 1;
      }
      ctx.fillStyle = '#28313e';
      ctx.fillRect(x - 4, y - 6, 44, 6);
    }
  }

  // Heavy exterior vertical concrete pilasters
  ctx.fillStyle = '#232b36';
  for (let x = 0; x < S; x += 128) {
    ctx.fillRect(x, 0, 12, S);
  }

  cachedBrutalist = finalizeTex(c, 1, 1);
  return cachedBrutalist;
}

// Facade 3 (512x512): Dark Commercial Mid-Rise — charcoal brick/steel, muted ground storefronts, warm interior pockets
export function getCyberMarketFacadeTexture(): THREE.CanvasTexture {
  if (cachedCyberMarket) return cachedCyberMarket;
  const S = 512;
  const c = document.createElement('canvas');
  c.width = S;
  c.height = S;
  const ctx = c.getContext('2d')!;
  const rand = seededRand(33303);

  ctx.fillStyle = '#14171f';
  ctx.fillRect(0, 0, S, S);

  // Subtle horizontal concrete banding
  for (let y = 0; y < S; y += 44) {
    ctx.fillStyle = '#1e232e';
    ctx.fillRect(0, y + 32, S, 12);
  }

  // Ground-level recessed warm storefronts (no loud full-neon slabs!)
  const trimCols = ['#d97706', '#0284c7', '#be185d'];
  for (let x = 14; x < S - 20; x += 96) {
    const col = trimCols[Math.floor(rand() * trimCols.length)];
    ctx.fillStyle = '#0c0f15';
    ctx.fillRect(x, S - 92, 82, 74);
    ctx.fillStyle = '#f59e0b';
    ctx.globalAlpha = 0.28 + rand() * 0.16;
    ctx.fillRect(x + 8, S - 78, 66, 46);
    ctx.globalAlpha = 1;
    // Thin subtle awning stripe
    ctx.fillStyle = col;
    ctx.fillRect(x - 2, S - 98, 86, 5);
  }

  // Upper residential/office windows with sparse warm amber light
  for (let y = 18; y < S - 120; y += 44) {
    for (let x = 16; x < S - 20; x += 56) {
      const p = rand();
      ctx.fillStyle = '#0b0e14';
      ctx.fillRect(x, y, 38, 22);
      if (p > 0.68) {
        ctx.fillStyle = p > 0.88 ? '#f59e0b' : p > 0.78 ? '#fbbf24' : '#38bdf8';
        ctx.globalAlpha = 0.26 + rand() * 0.24;
        ctx.fillRect(x + 3, y + 3, 32, 16);
        ctx.globalAlpha = 1;
      }
      ctx.fillStyle = 'rgba(148, 163, 184, 0.16)';
      ctx.fillRect(x - 3, y + 20, 44, 3);
    }
  }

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

// Facade 5 (512x512): Coastal Smoked-Glass Terrace — dark steel slabs, subtle slate-blue balconies
export function getCoastalTerraceFacadeTexture(): THREE.CanvasTexture {
  if (cachedCoastalTerrace) return cachedCoastalTerrace;
  const S = 512;
  const c = document.createElement('canvas');
  c.width = S;
  c.height = S;
  const ctx = c.getContext('2d')!;
  const rand = seededRand(55505);

  ctx.fillStyle = '#0f1822';
  ctx.fillRect(0, 0, S, S);

  for (let y = 0; y < S; y += 52) {
    // Dark brushed-steel slab lip
    ctx.fillStyle = '#253342';
    ctx.fillRect(0, y + 36, S, 12);
    ctx.fillStyle = '#384c60';
    ctx.fillRect(0, y + 36, S, 2);
    // Smoked blue-tinted glass balcony strip
    ctx.fillStyle = 'rgba(14, 116, 144, 0.28)';
    ctx.fillRect(0, y + 26, S, 10);

    for (let x = 14; x < S - 14; x += 62) {
      const lit = rand() > 0.65;
      ctx.fillStyle = lit ? (rand() > 0.55 ? '#f59e0b' : '#38bdf8') : '#0b131c';
      ctx.globalAlpha = lit ? 0.26 + rand() * 0.22 : 0.94;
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

// ── MARBLE DOME & F1 ARENA PROCEDURAL PBR TEXTURES ──
let cachedMarbleTex: THREE.CanvasTexture | null = null;
let cachedNeoClassTex: THREE.CanvasTexture | null = null;
let cachedF1PaddockTex: THREE.CanvasTexture | null = null;
let cachedF1KerbTex: THREE.CanvasTexture | null = null;
let cachedF1BoostTex: THREE.CanvasTexture | null = null;
let cachedF1CheckeredTex: THREE.CanvasTexture | null = null;

// 512x512 Veined Ivory-White Marble with warm antique-gold & slate-gray natural veining
export function getVeinedMarbleTexture(): THREE.CanvasTexture {
  if (cachedMarbleTex) return cachedMarbleTex;
  const S = 512;
  const c = document.createElement('canvas');
  c.width = S;
  c.height = S;
  const ctx = c.getContext('2d')!;
  const rand = seededRand(40499);

  // Warm ivory-white polished base
  const grad = ctx.createLinearGradient(0, 0, S, S);
  grad.addColorStop(0, '#f4f0e6');
  grad.addColorStop(0.5, '#eae3d3');
  grad.addColorStop(1, '#f7f4ec');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, S, S);

  // Soft cloudy slate mineral blotches
  for (let i = 0; i < 28; i++) {
    const gx = rand() * S;
    const gy = rand() * S;
    const gr = 40 + rand() * 90;
    const rg = ctx.createRadialGradient(gx, gy, 4, gx, gy, gr);
    rg.addColorStop(0, 'rgba(130, 140, 152, 0.14)');
    rg.addColorStop(1, 'rgba(130, 140, 152, 0)');
    ctx.fillStyle = rg;
    ctx.fillRect(gx - gr, gy - gr, gr * 2, gr * 2);
  }

  // Natural flowing slate-gray & warm gold diagonal veins
  for (let v = 0; v < 22; v++) {
    const isGold = v % 3 === 0;
    ctx.strokeStyle = isGold
      ? `rgba(196, 154, 62, ${0.26 + rand() * 0.24})`
      : `rgba(110, 120, 134, ${0.18 + rand() * 0.2})`;
    ctx.lineWidth = isGold ? 1.4 + rand() * 2.2 : 1.0 + rand() * 2.8;
    let x = rand() * S;
    let y = rand() * S;
    ctx.beginPath();
    ctx.moveTo(x, y);
    for (let s = 0; s < 16; s++) {
      x += 18 + rand() * 24;
      y += (rand() - 0.35) * 32;
      ctx.lineTo(x, y);
    }
    ctx.stroke();
  }

  // Subtle geometric marble slab seams & faint inlaid gold pinstripe
  ctx.strokeStyle = 'rgba(182, 144, 68, 0.28)';
  ctx.lineWidth = 2;
  for (let p = 0; p < S; p += 128) {
    ctx.beginPath(); ctx.moveTo(p, 0); ctx.lineTo(p, S); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, p); ctx.lineTo(S, p); ctx.stroke();
  }

  cachedMarbleTex = finalizeTex(c, 3, 3);
  return cachedMarbleTex;
}

// Neo-Classical Civic Annex Facade (warm limestone / ivory cream + arched lit windows + gold cornice bands)
export function getNeoClassicalFacadeTexture(): THREE.CanvasTexture {
  if (cachedNeoClassTex) return cachedNeoClassTex;
  const S = 512;
  const c = document.createElement('canvas');
  c.width = S;
  c.height = S;
  const ctx = c.getContext('2d')!;
  const rand = seededRand(51231);

  ctx.fillStyle = '#d8cbb5';
  ctx.fillRect(0, 0, S, S);

  // Limestone ashlar courses
  for (let y = 0; y < S; y += 32) {
    ctx.fillStyle = y % 64 === 0 ? 'rgba(255,250,240,0.22)' : 'rgba(120,104,80,0.14)';
    ctx.fillRect(0, y, S, 30);
    ctx.strokeStyle = 'rgba(92, 78, 58, 0.25)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(0, y, S, 32);
  }

  // Antique gold cornice bands
  for (let y = 128; y < S; y += 128) {
    ctx.fillStyle = '#b98f3a';
    ctx.fillRect(0, y - 6, S, 10);
    ctx.fillStyle = '#f3e5be';
    ctx.fillRect(0, y - 12, S, 6);
  }

  // Arched warm-illuminated windows
  for (let y = 26; y < S; y += 128) {
    for (let x = 20; x < S - 20; x += 64) {
      const lit = rand() > 0.22;
      ctx.fillStyle = '#3b3228';
      ctx.beginPath();
      ctx.arc(x + 16, y + 20, 16, Math.PI, 0);
      ctx.lineTo(x + 32, y + 72);
      ctx.lineTo(x, y + 72);
      ctx.closePath();
      ctx.fill();

      if (lit) {
        const wg = ctx.createLinearGradient(x, y, x, y + 72);
        wg.addColorStop(0, '#ffe49e');
        wg.addColorStop(1, '#d99a3c');
        ctx.fillStyle = wg;
        ctx.globalAlpha = 0.72 + rand() * 0.22;
        ctx.beginPath();
        ctx.arc(x + 16, y + 22, 12, Math.PI, 0);
        ctx.lineTo(x + 28, y + 68);
        ctx.lineTo(x + 4, y + 68);
        ctx.closePath();
        ctx.fill();
        ctx.globalAlpha = 1;
      }
      // Stone window sill
      ctx.fillStyle = '#f2eadb';
      ctx.fillRect(x - 4, y + 72, 40, 6);
    }
  }

  cachedNeoClassTex = finalizeTex(c, 1, 1);
  return cachedNeoClassTex;
}

// F1 Paddock & Motorsport Pavilion Facade (crisp white + crimson accent band + glass VIP skyboxes)
export function getF1PaddockFacadeTexture(): THREE.CanvasTexture {
  if (cachedF1PaddockTex) return cachedF1PaddockTex;
  const S = 512;
  const c = document.createElement('canvas');
  c.width = S;
  c.height = S;
  const ctx = c.getContext('2d')!;

  ctx.fillStyle = '#e5e7eb';
  ctx.fillRect(0, 0, S, S);

  for (let y = 0; y < S; y += 128) {
    // Crimson motorsport stripe
    ctx.fillStyle = '#dc2626';
    ctx.fillRect(0, y, S, 14);
    ctx.fillStyle = '#111827';
    ctx.fillRect(0, y + 14, S, 6);
    // Smoked VIP glass gallery
    const gg = ctx.createLinearGradient(0, y + 28, 0, y + 108);
    gg.addColorStop(0, '#1e3a5f');
    gg.addColorStop(1, '#0b172a');
    ctx.fillStyle = gg;
    ctx.fillRect(0, y + 28, S, 80);
    // Warm skybox interior glow pockets
    for (let x = 24; x < S; x += 96) {
      ctx.fillStyle = 'rgba(255, 240, 200, 0.36)';
      ctx.fillRect(x, y + 40, 68, 52);
    }
    // Crisp white mullions
    ctx.fillStyle = '#f8fafc';
    for (let x = 0; x < S; x += 64) {
      ctx.fillRect(x, y + 20, 6, 94);
    }
  }

  cachedF1PaddockTex = finalizeTex(c, 1, 1);
  return cachedF1PaddockTex;
}

// FIA Red-and-White Apex Kerb striping
export function getF1KerbTexture(): THREE.CanvasTexture {
  if (cachedF1KerbTex) return cachedF1KerbTex;
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 64;
  const ctx = c.getContext('2d')!;
  for (let x = 0; x < 256; x += 64) {
    ctx.fillStyle = (x / 64) % 2 === 0 ? '#e11d48' : '#f8fafc';
    ctx.fillRect(x, 0, 64, 64);
  }
  cachedF1KerbTex = finalizeTex(c, 10, 1);
  return cachedF1KerbTex;
}

// Glowing Cyan Speed-Boost Chevron Pad Texture
export function getBoostChevronTexture(): THREE.CanvasTexture {
  if (cachedF1BoostTex) return cachedF1BoostTex;
  const S = 256;
  const c = document.createElement('canvas');
  c.width = S;
  c.height = S;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#04121f';
  ctx.fillRect(0, 0, S, S);
  for (let i = 0; i < 3; i++) {
    const y = 52 + i * 76;
    ctx.strokeStyle = i === 0 ? '#67e8f9' : '#00e5ff';
    ctx.lineWidth = 22;
    ctx.beginPath();
    ctx.moveTo(28, y + 40);
    ctx.lineTo(S / 2, y - 16);
    ctx.lineTo(S - 28, y + 40);
    ctx.stroke();
  }
  cachedF1BoostTex = finalizeTex(c, 1, 1);
  return cachedF1BoostTex;
}

// F1 Start/Finish Checkered Strip
export function getF1CheckeredTexture(): THREE.CanvasTexture {
  if (cachedF1CheckeredTex) return cachedF1CheckeredTex;
  const S = 256;
  const c = document.createElement('canvas');
  c.width = S;
  c.height = 64;
  const ctx = c.getContext('2d')!;
  const sz = 16;
  for (let y = 0; y < 64; y += sz) {
    for (let x = 0; x < S; x += sz) {
      ctx.fillStyle = ((x / sz) + (y / sz)) % 2 === 0 ? '#f8fafc' : '#0f172a';
      ctx.fillRect(x, y, sz, sz);
    }
  }
  cachedF1CheckeredTex = finalizeTex(c, 1, 1);
  return cachedF1CheckeredTex;
}

// Paired 512x512 Realistic PBR Office Tower Facade:
// - map: matte concrete mullions (#313946) + deep reflective smoked glass (#0e1a28)
// - roughnessMap: 0.84 matte concrete (rgb 214) vs 0.12 glossy glass (rgb 31)
// - emissiveMap: staggered warm-tungsten (#ffd59e) & cool-white (#cfe6ff) interior bays with subtle blinds
export function getOfficeTowerPBR(): {
  map: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  emissiveMap: THREE.CanvasTexture;
} {
  if (cachedOfficePBR) return cachedOfficePBR;
  const S = 512;
  const rand = seededRand(88219);

  const albedoC = document.createElement('canvas');
  albedoC.width = S;
  albedoC.height = S;
  const aCtx = albedoC.getContext('2d')!;

  const roughC = document.createElement('canvas');
  roughC.width = S;
  roughC.height = S;
  const rCtx = roughC.getContext('2d')!;

  const emC = document.createElement('canvas');
  emC.width = S;
  emC.height = S;
  const eCtx = emC.getContext('2d')!;

  aCtx.fillStyle = '#313946';
  aCtx.fillRect(0, 0, S, S);
  rCtx.fillStyle = 'rgb(214,214,214)';
  rCtx.fillRect(0, 0, S, S);
  eCtx.fillStyle = '#000000';
  eCtx.fillRect(0, 0, S, S);

  for (let y = 0; y < S; y += 8) {
    aCtx.fillStyle = y % 16 === 0 ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.05)';
    aCtx.fillRect(0, y, S, 4);
  }

  const rowH = 64;
  const colW = 64;
  for (let r = 0; r < 8; r++) {
    const y0 = r * rowH;
    aCtx.fillStyle = '#252c36';
    aCtx.fillRect(0, y0, S, 10);
    aCtx.fillStyle = '#404a59';
    aCtx.fillRect(0, y0 + 10, S, 3);
    const floorLitBias = rand() > 0.25 ? 0.56 : 0.2;

    for (let c = 0; c < 8; c++) {
      const x0 = c * colW;
      const wx = x0 + 7;
      const wy = y0 + 15;
      const ww = colW - 14;
      const wh = rowH - 21;

      const gg = aCtx.createLinearGradient(wx, wy, wx, wy + wh);
      gg.addColorStop(0, '#142334');
      gg.addColorStop(0.5, '#0d1723');
      gg.addColorStop(1, '#101d2b');
      aCtx.fillStyle = gg;
      aCtx.fillRect(wx, wy, ww, wh);
      rCtx.fillStyle = 'rgb(31,31,31)';
      rCtx.fillRect(wx, wy, ww, wh);

      aCtx.fillStyle = '#2d3541';
      aCtx.fillRect(wx + ww * 0.5 - 1.5, wy, 3, wh);
      rCtx.fillStyle = 'rgb(200,200,200)';
      rCtx.fillRect(wx + ww * 0.5 - 1.5, wy, 3, wh);

      const p = rand();
      if (p < floorLitBias) {
        const isWarm = rand() > 0.32;
        const baseCol = isWarm ? '#ffd59e' : '#cfe6ff';
        const dimCol = isWarm ? '#b9834c' : '#6c8bb0';
        const eg = eCtx.createLinearGradient(wx, wy, wx, wy + wh);
        eg.addColorStop(0, baseCol);
        eg.addColorStop(1, dimCol);
        eCtx.globalAlpha = 0.42 + rand() * 0.5;
        eCtx.fillStyle = eg;
        eCtx.fillRect(wx + 1, wy + 1, ww - 2, wh - 2);

        if (rand() > 0.48) {
          const blindH = Math.floor(wh * (0.25 + rand() * 0.38));
          eCtx.fillStyle = 'rgba(0,0,0,0.45)';
          for (let by = wy + 1; by < wy + blindH; by += 4) {
            eCtx.fillRect(wx + 1, by, ww - 2, 2);
          }
        }

        if (rand() > 0.5) {
          eCtx.fillStyle = 'rgba(10,14,20,0.55)';
          eCtx.fillRect(wx + 4, wy + wh - 8, ww * (0.35 + rand() * 0.4), 7);
        }
        eCtx.globalAlpha = 1.0;

        eCtx.fillStyle = '#000000';
        eCtx.fillRect(wx + ww * 0.5 - 1.5, wy, 3, wh);
      }
    }
  }

  const map = finalizeTex(albedoC, 1, 1);
  const roughnessMap = new THREE.CanvasTexture(roughC);
  roughnessMap.colorSpace = THREE.NoColorSpace;
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.needsUpdate = true;
  const emissiveMap = finalizeTex(emC, 1, 1);

  cachedOfficePBR = { map, roughnessMap, emissiveMap };
  return cachedOfficePBR;
}

// Soft radial-edge dark square ambient-occlusion contact skirt under buildings (y = 0.025)
export function getContactAOTexture(): THREE.CanvasTexture {
  if (cachedContactAOTex) return cachedContactAOTex;
  const S = 128;
  const c = document.createElement('canvas');
  c.width = S;
  c.height = S;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, S, S);
  const g = ctx.createRadialGradient(S * 0.5, S * 0.5, S * 0.18, S * 0.5, S * 0.5, S * 0.5);
  g.addColorStop(0.0, 'rgba(0,0,0,0.85)');
  g.addColorStop(0.68, 'rgba(0,0,0,0.55)');
  g.addColorStop(1.0, 'rgba(0,0,0,0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, S, S);
  const tex = new THREE.CanvasTexture(c);
  tex.needsUpdate = true;
  cachedContactAOTex = tex;
  return tex;
}


