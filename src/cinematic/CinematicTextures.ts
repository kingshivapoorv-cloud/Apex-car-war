// Procedural 512x512 & 128x128 CanvasTexture factory for the Monumental Sculpted 3D Title,
// Highway Monument Stage, and Cinema-Grade Soft Billboard Sprite VFX Pool.
// Zero external asset downloads, zero 404s, cached once per session.

import * as THREE from 'three';

export interface CinematicTexturePack {
  silverSteelColor: THREE.CanvasTexture;
  steelBump: THREE.CanvasTexture;
  gunmetalColor: THREE.CanvasTexture;
  warCrimsonColor: THREE.CanvasTexture;
  warCrimsonBump: THREE.CanvasTexture;
  checkeredFlagColor: THREE.CanvasTexture;
  hazardBarrierColor: THREE.CanvasTexture;
  highwaySignColor: THREE.CanvasTexture;
  stormSkyColor: THREE.CanvasTexture;
  contactShadowColor: THREE.CanvasTexture;
  fireballTex: THREE.CanvasTexture;
  smokeTex: THREE.CanvasTexture;
  sparkTex: THREE.CanvasTexture;
  mistTex: THREE.CanvasTexture;
}

let cachedPack: CinematicTexturePack | null = null;

function makeRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function finalizeColorTex(canvas: HTMLCanvasElement, repeatX = 1, repeatY = 1): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

function finalizeDataTex(canvas: HTMLCanvasElement, repeatX = 1, repeatY = 1): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.needsUpdate = true;
  return tex;
}

function buildBrushedSilverAndBump(): { color: THREE.CanvasTexture; bump: THREE.CanvasTexture } {
  const rng = makeRng(1101);
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d')!;

  const b = document.createElement('canvas');
  b.width = 512;
  b.height = 512;
  const btx = b.getContext('2d')!;

  // Rich brushed silver metallic base
  const grad = ctx.createLinearGradient(0, 0, 512, 512);
  grad.addColorStop(0, '#eef2f7');
  grad.addColorStop(0.45, '#c7d0da');
  grad.addColorStop(0.75, '#dbe2ea');
  grad.addColorStop(1, '#aeb8c4');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 512);

  btx.fillStyle = '#808080';
  btx.fillRect(0, 0, 512, 512);

  // Horizontal directional brushed steel micro-grain
  for (let i = 0; i < 650; i++) {
    const y = rng() * 512;
    const len = 80 + rng() * 380;
    const x = rng() * 512 - 60;
    const light = rng() > 0.5;
    ctx.strokeStyle = light ? 'rgba(255,255,255,0.18)' : 'rgba(30,40,52,0.14)';
    ctx.lineWidth = 0.6 + rng() * 1.4;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + len, y + (rng() - 0.5) * 4);
    ctx.stroke();

    btx.strokeStyle = light ? 'rgba(215,215,215,0.22)' : 'rgba(40,40,40,0.22)';
    btx.lineWidth = 1;
    btx.beginPath();
    btx.moveTo(x, y);
    btx.lineTo(x + len, y);
    btx.stroke();
  }

  // Dark oil grime & soot blotches in recesses
  for (let i = 0; i < 36; i++) {
    const x = rng() * 512;
    const y = rng() * 512;
    const r = 18 + rng() * 72;
    const rg = ctx.createRadialGradient(x, y, 2, x, y, r);
    rg.addColorStop(0, 'rgba(18,22,28,0.28)');
    rg.addColorStop(1, 'rgba(18,22,28,0)');
    ctx.fillStyle = rg;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Sharp diagonal battle-scar hairline stress cracks & bright chipped edge gouges
  for (let i = 0; i < 26; i++) {
    let x = rng() * 512;
    let y = rng() * 512;
    ctx.strokeStyle = i % 3 === 0 ? 'rgba(255,255,255,0.58)' : 'rgba(20,24,30,0.55)';
    ctx.lineWidth = i % 3 === 0 ? 1.4 : 1.1;
    btx.strokeStyle = i % 3 === 0 ? '#eaeaea' : '#181818';
    btx.lineWidth = 2.0;
    ctx.beginPath();
    btx.beginPath();
    ctx.moveTo(x, y);
    btx.moveTo(x, y);
    const segs = 3 + Math.floor(rng() * 4);
    for (let s = 0; s < segs; s++) {
      x += (rng() - 0.35) * 38;
      y += (rng() - 0.5) * 44;
      ctx.lineTo(x, y);
      btx.lineTo(x, y);
    }
    ctx.stroke();
    btx.stroke();
  }

  return {
    color: finalizeColorTex(c, 0.25, 0.25),
    bump: finalizeDataTex(b, 0.25, 0.25),
  };
}

function buildGunmetalColor(): THREE.CanvasTexture {
  const rng = makeRng(2202);
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#1c2026';
  ctx.fillRect(0, 0, 512, 512);

  for (let i = 0; i < 420; i++) {
    ctx.strokeStyle = rng() > 0.5 ? 'rgba(130,148,168,0.1)' : 'rgba(5,7,10,0.28)';
    ctx.lineWidth = 0.8 + rng() * 1.8;
    const y = rng() * 512;
    ctx.beginPath();
    ctx.moveTo(rng() * 512, y);
    ctx.lineTo(rng() * 512, y + (rng() - 0.5) * 18);
    ctx.stroke();
  }
  // Subtle bolted armor plate seams
  ctx.strokeStyle = 'rgba(8,10,14,0.55)';
  ctx.lineWidth = 3;
  ctx.strokeRect(18, 18, 476, 476);
  ctx.beginPath();
  ctx.moveTo(256, 0);
  ctx.lineTo(256, 512);
  ctx.stroke();

  return finalizeColorTex(c, 0.2, 0.2);
}

function buildWarCrimsonAndBump(): { color: THREE.CanvasTexture; bump: THREE.CanvasTexture } {
  const rng = makeRng(3303);
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d')!;

  const b = document.createElement('canvas');
  b.width = 512;
  b.height = 512;
  const btx = b.getContext('2d')!;

  const grad = ctx.createLinearGradient(0, 0, 0, 512);
  grad.addColorStop(0, '#e01b24');
  grad.addColorStop(0.55, '#b80f18');
  grad.addColorStop(1, '#7a0910');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 512);

  btx.fillStyle = '#808080';
  btx.fillRect(0, 0, 512, 512);

  // Dark soot & combat scorch blotches
  for (let i = 0; i < 42; i++) {
    const x = rng() * 512;
    const y = rng() * 512;
    const r = 16 + rng() * 68;
    const rg = ctx.createRadialGradient(x, y, 2, x, y, r);
    rg.addColorStop(0, 'rgba(18,10,12,0.42)');
    rg.addColorStop(1, 'rgba(18,10,12,0)');
    ctx.fillStyle = rg;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Heavy chipped silver-steel edge scratches exposing bare metal beneath crimson paint!
  for (let i = 0; i < 65; i++) {
    const x = rng() * 512;
    const y = rng() * 512;
    const len = 18 + rng() * 90;
    const ang = (rng() - 0.5) * 1.4;
    ctx.strokeStyle = rng() > 0.35 ? 'rgba(224,232,242,0.68)' : 'rgba(28,12,14,0.62)';
    ctx.lineWidth = 0.9 + rng() * 2.1;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
    ctx.stroke();

    btx.strokeStyle = '#d8d8d8';
    btx.lineWidth = 2;
    btx.beginPath();
    btx.moveTo(x, y);
    btx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
    btx.stroke();
  }

  return {
    color: finalizeColorTex(c, 0.25, 0.25),
    bump: finalizeDataTex(b, 0.25, 0.25),
  };
}

function buildCheckeredFlagTex(): THREE.CanvasTexture {
  const rng = makeRng(4404);
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d')!;
  const cells = 8;
  const sz = 512 / cells;
  for (let r = 0; r < cells; r++) {
    for (let col = 0; col < cells; col++) {
      ctx.fillStyle = (r + col) % 2 === 0 ? '#e5e7eb' : '#11151c';
      ctx.fillRect(col * sz, r * sz, sz, sz);
    }
  }
  // Distressed soot stains & torn battle grime
  for (let i = 0; i < 48; i++) {
    const x = rng() * 512;
    const y = rng() * 512;
    const rad = 18 + rng() * 75;
    const rg = ctx.createRadialGradient(x, y, 2, x, y, rad);
    rg.addColorStop(0, 'rgba(14,16,20,0.48)');
    rg.addColorStop(1, 'rgba(14,16,20,0)');
    ctx.fillStyle = rg;
    ctx.beginPath();
    ctx.arc(x, y, rad, 0, Math.PI * 2);
    ctx.fill();
  }
  return finalizeColorTex(c, 0.35, 0.35);
}

function buildHazardBarrierTex(): THREE.CanvasTexture {
  const rng = makeRng(5505);
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#525760';
  ctx.fillRect(0, 0, 512, 256);

  // Diagonal weathered yellow-and-black hazard chevrons across middle band
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 62, 512, 132);
  ctx.clip();
  ctx.fillStyle = '#d99b16';
  ctx.fillRect(0, 62, 512, 132);
  ctx.fillStyle = '#181a1f';
  for (let x = -160; x < 680; x += 72) {
    ctx.beginPath();
    ctx.moveTo(x, 194);
    ctx.lineTo(x + 36, 194);
    ctx.lineTo(x + 92, 62);
    ctx.lineTo(x + 56, 62);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();

  // Concrete grime & scrapes
  for (let i = 0; i < 60; i++) {
    ctx.fillStyle = `rgba(22,24,28,${0.08 + rng() * 0.18})`;
    ctx.fillRect(rng() * 512, rng() * 256, 6 + rng() * 28, 3 + rng() * 14);
  }
  return finalizeColorTex(c, 1, 1);
}

function buildHighwaySignTex(): THREE.CanvasTexture {
  const rng = makeRng(6606);
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#154d37';
  ctx.fillRect(0, 0, 512, 256);
  ctx.strokeStyle = '#e5ece8';
  ctx.lineWidth = 10;
  ctx.strokeRect(14, 14, 484, 228);

  // Two crisp white upward highway arrows (↑  ↑)
  const drawArrow = (cx: number) => {
    ctx.fillStyle = '#eef4f0';
    ctx.beginPath();
    ctx.moveTo(cx, 52);
    ctx.lineTo(cx + 46, 118);
    ctx.lineTo(cx + 18, 118);
    ctx.lineTo(cx + 18, 200);
    ctx.lineTo(cx - 18, 200);
    ctx.lineTo(cx - 18, 118);
    ctx.lineTo(cx - 46, 118);
    ctx.closePath();
    ctx.fill();
  };
  drawArrow(164);
  drawArrow(348);

  // Battle scratches & soot fade
  for (let i = 0; i < 34; i++) {
    ctx.fillStyle = `rgba(18,22,20,${0.12 + rng() * 0.22})`;
    ctx.fillRect(rng() * 512, rng() * 256, 8 + rng() * 34, 4 + rng() * 18);
  }
  return finalizeColorTex(c, 1, 1);
}

function buildStormSkyTex(): THREE.CanvasTexture {
  const rng = makeRng(7707);
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 256;
  const ctx = c.getContext('2d')!;

  // Atmospheric slate-gray brooding overcast sky fading warm amber at horizon
  const grad = ctx.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0.0, '#161e2b');
  grad.addColorStop(0.45, '#2b3648');
  grad.addColorStop(0.75, '#4b5563');
  grad.addColorStop(0.92, '#8b6f4e');
  grad.addColorStop(1.0, '#2a221d');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 256);

  // Dramatic golden sun break upper-left behind the monument!
  const sun = ctx.createRadialGradient(136, 98, 6, 136, 98, 138);
  sun.addColorStop(0.0, 'rgba(255,244,204,0.96)');
  sun.addColorStop(0.22, 'rgba(255,196,98,0.72)');
  sun.addColorStop(0.55, 'rgba(217,134,58,0.28)');
  sun.addColorStop(1.0, 'rgba(217,134,58,0)');
  ctx.fillStyle = sun;
  ctx.fillRect(0, 0, 512, 256);

  // Soft volumetric radial-gradient cloud puffs (zero hard oval banding!)
  for (let i = 0; i < 48; i++) {
    const cx = rng() * 512;
    const cy = rng() * 195;
    const r = 46 + rng() * 88;
    const distSun = Math.hypot(cx - 136, cy - 98);
    if (distSun < 52) continue;
    const alpha = 0.08 + rng() * 0.14;
    const colRgb = distSun < 145 ? '224,182,132' : '18,24,36';
    const puff = ctx.createRadialGradient(cx, cy, 4, cx, cy, r);
    puff.addColorStop(0.0, `rgba(${colRgb},${alpha})`);
    puff.addColorStop(0.55, `rgba(${colRgb},${alpha * 0.42})`);
    puff.addColorStop(1.0, `rgba(${colRgb},0)`);
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(1.9, 0.52);
    ctx.fillStyle = puff;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return tex;
}

function buildContactShadowTex(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  const rg = ctx.createRadialGradient(64, 64, 10, 64, 64, 62);
  rg.addColorStop(0, 'rgba(0,0,0,0.78)');
  rg.addColorStop(0.55, 'rgba(0,0,0,0.42)');
  rg.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = rg;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.needsUpdate = true;
  return tex;
}

// 128x128 procedural soft fireball sprite (blinding yellow-white core -> turbulent orange-crimson flame)
function buildFireballTex(): THREE.CanvasTexture {
  const rng = makeRng(8808);
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  const base = ctx.createRadialGradient(64, 64, 2, 64, 64, 60);
  base.addColorStop(0.0, 'rgba(255,255,232,1.0)');
  base.addColorStop(0.22, 'rgba(255,204,72,0.94)');
  base.addColorStop(0.5, 'rgba(255,98,18,0.68)');
  base.addColorStop(0.78, 'rgba(180,28,8,0.28)');
  base.addColorStop(1.0, 'rgba(80,8,0,0)');
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, 128, 128);

  // Wispy turbulent flame lobes so it never reads as a smooth circle
  for (let i = 0; i < 18; i++) {
    const a = rng() * Math.PI * 2;
    const d = 10 + rng() * 24;
    const r = 10 + rng() * 18;
    const px = 64 + Math.cos(a) * d;
    const py = 64 + Math.sin(a) * d;
    const lg = ctx.createRadialGradient(px, py, 1, px, py, r);
    lg.addColorStop(0, i % 2 === 0 ? 'rgba(255,230,130,0.45)' : 'rgba(255,80,10,0.4)');
    lg.addColorStop(1, 'rgba(255,50,0,0)');
    ctx.fillStyle = lg;
    ctx.beginPath();
    ctx.arc(px, py, r, 0, Math.PI * 2);
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

// 128x128 soft volumetric charcoal smoke puff
function buildSmokeTex(): THREE.CanvasTexture {
  const rng = makeRng(9909);
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  const base = ctx.createRadialGradient(64, 64, 4, 64, 64, 58);
  base.addColorStop(0.0, 'rgba(34,38,44,0.85)');
  base.addColorStop(0.45, 'rgba(26,30,36,0.52)');
  base.addColorStop(0.78, 'rgba(18,22,28,0.18)');
  base.addColorStop(1.0, 'rgba(14,16,20,0)');
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, 128, 128);

  for (let i = 0; i < 14; i++) {
    const px = 42 + rng() * 44;
    const py = 42 + rng() * 44;
    const r = 14 + rng() * 22;
    const lg = ctx.createRadialGradient(px, py, 2, px, py, r);
    lg.addColorStop(0, 'rgba(52,56,64,0.28)');
    lg.addColorStop(1, 'rgba(24,26,32,0)');
    ctx.fillStyle = lg;
    ctx.beginPath();
    ctx.arc(px, py, r, 0, Math.PI * 2);
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

// 128x128 sharp elongated orange-white spark streak
function buildSparkTex(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  const g = ctx.createLinearGradient(0, 64, 128, 64);
  g.addColorStop(0.0, 'rgba(255,90,10,0)');
  g.addColorStop(0.35, 'rgba(255,155,36,0.92)');
  g.addColorStop(0.75, 'rgba(255,248,210,1.0)');
  g.addColorStop(1.0, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.ellipse(64, 64, 60, 7, 0, 0, Math.PI * 2);
  ctx.fill();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

// 128x128 swirling electric-blue cryo-plasma mist sprite for Tier 4 Vortex Laser
function buildMistTex(): THREE.CanvasTexture {
  const rng = makeRng(4419);
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  const core = ctx.createRadialGradient(64, 64, 2, 64, 64, 58);
  core.addColorStop(0.0, 'rgba(220,250,255,0.72)');
  core.addColorStop(0.32, 'rgba(77,225,255,0.52)');
  core.addColorStop(0.68, 'rgba(0,119,255,0.22)');
  core.addColorStop(1.0, 'rgba(0,60,180,0)');
  ctx.fillStyle = core;
  ctx.fillRect(0, 0, 128, 128);

  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2 + rng() * 0.4;
    const d = 14 + rng() * 24;
    const r = 10 + rng() * 18;
    const px = 64 + Math.cos(a) * d;
    const py = 64 + Math.sin(a) * d;
    const lg = ctx.createRadialGradient(px, py, 1, px, py, r);
    lg.addColorStop(0, i % 2 === 0 ? 'rgba(180,248,255,0.38)' : 'rgba(0,180,255,0.32)');
    lg.addColorStop(1, 'rgba(0,100,255,0)');
    ctx.fillStyle = lg;
    ctx.beginPath();
    ctx.arc(px, py, r, 0, Math.PI * 2);
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function getCinematicTextures(): CinematicTexturePack {
  if (cachedPack) return cachedPack;
  const silver = buildBrushedSilverAndBump();
  const crimson = buildWarCrimsonAndBump();
  cachedPack = {
    silverSteelColor: silver.color,
    steelBump: silver.bump,
    gunmetalColor: buildGunmetalColor(),
    warCrimsonColor: crimson.color,
    warCrimsonBump: crimson.bump,
    checkeredFlagColor: buildCheckeredFlagTex(),
    hazardBarrierColor: buildHazardBarrierTex(),
    highwaySignColor: buildHighwaySignTex(),
    stormSkyColor: buildStormSkyTex(),
    contactShadowColor: buildContactShadowTex(),
    fireballTex: buildFireballTex(),
    smokeTex: buildSmokeTex(),
    sparkTex: buildSparkTex(),
    mistTex: buildMistTex(),
  };
  return cachedPack;
}
