import * as THREE from 'three/webgpu';
import {
  Fn,
  abs,
  cameraPosition,
  clamp,
  color,
  dot,
  float,
  mix,
  normalMap,
  normalWorld,
  normalize,
  positionLocal,
  positionWorld,
  pow,
  reflect,
  sin,
  smoothstep,
  texture,
  time,
  uniform,
  uv,
  vec2,
  vec3,
} from 'three/tsl';
import type { PaintProfile, RimFinishId } from '../store/gameStore';

// 8 curated luxury factory finishes (zero pure primaries)
export const FACTORY_FINISH_PRESETS: PaintProfile[] = [
  {
    presetId: 'satin-smoked-emerald',
    name: 'Satin Smoked Emerald',
    h: 158,
    s: 42,
    l: 22,
    metalness: 0.85,
    roughness: 0.18,
    clearcoat: 1.0,
    iridescence: 0,
    iridescenceIOR: 1.5,
  },
  {
    presetId: 'matte-stealth-graphite',
    name: 'Matte Stealth Graphite',
    h: 215,
    s: 12,
    l: 16,
    metalness: 0.55,
    roughness: 0.48,
    clearcoat: 0.35,
    iridescence: 0,
    iridescenceIOR: 1.4,
  },
  {
    presetId: 'deep-oxblood-candy',
    name: 'Deep Oxblood Candy',
    h: 352,
    s: 68,
    l: 20,
    metalness: 0.85,
    roughness: 0.18,
    clearcoat: 1.0,
    iridescence: 0,
    iridescenceIOR: 1.5,
  },
  {
    presetId: 'midnight-teal-pearl',
    name: 'Midnight Teal Pearl',
    h: 194,
    s: 64,
    l: 19,
    metalness: 0.88,
    roughness: 0.16,
    clearcoat: 1.0,
    iridescence: 0.65,
    iridescenceIOR: 1.52,
  },
  {
    presetId: 'frozen-titanium-sand',
    name: 'Frozen Titanium Sand',
    h: 36,
    s: 24,
    l: 54,
    metalness: 0.72,
    roughness: 0.24,
    clearcoat: 0.8,
    iridescence: 0,
    iridescenceIOR: 1.45,
  },
  {
    presetId: 'burnt-copper-metallic',
    name: 'Burnt Copper Metallic',
    h: 22,
    s: 74,
    l: 34,
    metalness: 0.88,
    roughness: 0.18,
    clearcoat: 1.0,
    iridescence: 0,
    iridescenceIOR: 1.48,
  },
  {
    presetId: 'chameleon-violet-gold',
    name: 'Chameleon Violet-Gold',
    h: 268,
    s: 62,
    l: 25,
    metalness: 0.85,
    roughness: 0.16,
    clearcoat: 1.0,
    iridescence: 1.0,
    iridescenceIOR: 1.65,
  },
  {
    presetId: 'obsidian-carbon-gloss',
    name: 'Obsidian Carbon Gloss',
    h: 220,
    s: 16,
    l: 9,
    metalness: 0.85,
    roughness: 0.15,
    clearcoat: 1.0,
    iridescence: 0,
    iridescenceIOR: 1.5,
  },
];

export const RIM_FINISHES: Record<
  RimFinishId,
  { name: string; color: string; metalness: number; roughness: number }
> = {
  'satin-bronze': { name: 'Satin Bronze', color: '#8f724d', metalness: 0.86, roughness: 0.3 },
  'machined-silver': { name: 'Machined Silver', color: '#c8d0da', metalness: 0.94, roughness: 0.16 },
  'stealth-black': { name: 'Stealth Black', color: '#1b1f26', metalness: 0.55, roughness: 0.42 },
  'titanium-grey': { name: 'Titanium Grey', color: '#6b7280', metalness: 0.88, roughness: 0.24 },
};

export function getPresetById(id: string): PaintProfile {
  return FACTORY_FINISH_PRESETS.find((p) => p.presetId === id) ?? FACTORY_FINISH_PRESETS[0];
}

export function hslToThreeColor(
  h: number,
  s: number,
  l: number,
  target = new THREE.Color()
): THREE.Color {
  const hue = (((h % 360) + 360) % 360) / 360;
  const sat = THREE.MathUtils.clamp(s / 100, 0, 1);
  const lig = THREE.MathUtils.clamp(l / 100, 0, 1);
  return target.setHSL(hue, sat, lig);
}

// Shared live TSL uniforms updated inside useFrame (zero shader rebuilds, zero GC)
function createVelocityUniforms() {
  return {
    uSpeed: uniform(0),
    uDist: uniform(0),
    uTunnelMix: uniform(0),
    uRainWetness: uniform(0.28),
    uAccentColor: uniform(new THREE.Color('#00e5ff')),
  };
}

export type VelocityShaderUniforms = ReturnType<typeof createVelocityUniforms>;

let sharedUniforms: VelocityShaderUniforms | null = null;
export function getSharedVelocityUniforms(): VelocityShaderUniforms {
  if (!sharedUniforms) {
    sharedUniforms = createVelocityUniforms();
  }
  return sharedUniforms;
}

function seededRand(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

let cachedFlakeNormal: THREE.CanvasTexture | null = null;
let cachedCarbonTexture: THREE.CanvasTexture | null = null;
let cachedContactShadow: THREE.CanvasTexture | null = null;
let cachedAsphaltColor: THREE.CanvasTexture | null = null;
let cachedAsphaltNormal: THREE.CanvasTexture | null = null;
let cachedLampPoolTexture: THREE.CanvasTexture | null = null;
let cachedHeadlightConeTexture: THREE.CanvasTexture | null = null;

export function getMicroFlakeNormalMap(): THREE.CanvasTexture {
  if (cachedFlakeNormal) return cachedFlakeNormal;
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const rand = seededRand(48271);

  for (let i = 0; i < size * size; i++) {
    const nx = (rand() - 0.5) * 0.7;
    const ny = (rand() - 0.5) * 0.7;
    const nz = Math.sqrt(Math.max(0.05, 1 - nx * nx - ny * ny));
    const o = i * 4;
    img.data[o] = Math.round((nx * 0.5 + 0.5) * 255);
    img.data[o + 1] = Math.round((ny * 0.5 + 0.5) * 255);
    img.data[o + 2] = Math.round((nz * 0.5 + 0.5) * 255);
    img.data[o + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(8, 8);
  tex.needsUpdate = true;
  cachedFlakeNormal = tex;
  return tex;
}

export function getCarbonWeaveTexture(): THREE.CanvasTexture {
  if (cachedCarbonTexture) return cachedCarbonTexture;
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#14171d';
  ctx.fillRect(0, 0, size, size);

  const step = 8;
  for (let y = 0; y < size; y += step) {
    for (let x = 0; x < size; x += step) {
      const diag = ((x / step) + (y / step)) % 2 === 0;
      const g = ctx.createLinearGradient(x, y, x + step, y + step);
      if (diag) {
        g.addColorStop(0, '#1e222b');
        g.addColorStop(0.5, '#2d3340');
        g.addColorStop(1, '#101318');
      } else {
        g.addColorStop(0, '#12151b');
        g.addColorStop(0.5, '#1b1f27');
        g.addColorStop(1, '#262b36');
      }
      ctx.fillStyle = g;
      ctx.fillRect(x, y, step, step);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(8, 8);
  tex.needsUpdate = true;
  cachedCarbonTexture = tex;
  return tex;
}

export function getContactShadowTexture(): THREE.CanvasTexture {
  if (cachedContactShadow) return cachedContactShadow;
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, size, size);

  ctx.save();
  ctx.translate(size / 2, size / 2);
  ctx.scale(0.68, 1.0);
  const grad = ctx.createRadialGradient(0, 0, 14, 0, 0, size * 0.45);
  grad.addColorStop(0, 'rgba(0, 0, 0, 0.92)');
  grad.addColorStop(0.52, 'rgba(0, 0, 0, 0.6)');
  grad.addColorStop(0.84, 'rgba(0, 0, 0, 0.16)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0.0)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(0, 0, size * 0.46, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  cachedContactShadow = tex;
  return tex;
}

// Soft radial baked streetlamp ground glow decal (avoids spawning dozens of real-time PointLights)
export function getLampPoolTexture(): THREE.CanvasTexture {
  if (cachedLampPoolTexture) return cachedLampPoolTexture;
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(size / 2, size / 2, 2, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(255, 224, 172, 0.56)');
  grad.addColorStop(0.32, 'rgba(255, 188, 112, 0.24)');
  grad.addColorStop(0.68, 'rgba(255, 156, 78, 0.06)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  cachedLampPoolTexture = tex;
  return tex;
}

export function getHeadlightConeTexture(): THREE.CanvasTexture {
  if (cachedHeadlightConeTexture) return cachedHeadlightConeTexture;
  const w = 128;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, w, h);

  // Draw tapered feathered beam starting narrow at bottom (car headlight, y=h) fading toward top (far road, y=0)
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(w * 0.42, h);
  ctx.lineTo(w * 0.58, h);
  ctx.lineTo(w * 0.96, 0);
  ctx.lineTo(w * 0.04, 0);
  ctx.closePath();
  ctx.clip();

  const vGrad = ctx.createLinearGradient(0, h, 0, 0);
  vGrad.addColorStop(0, 'rgba(245, 250, 255, 0.24)');
  vGrad.addColorStop(0.32, 'rgba(220, 238, 255, 0.1)');
  vGrad.addColorStop(0.7, 'rgba(200, 226, 255, 0.03)');
  vGrad.addColorStop(1, 'rgba(200, 226, 255, 0.0)');
  ctx.fillStyle = vGrad;
  ctx.fillRect(0, 0, w, h);
  ctx.restore();

  // Horizontal edge feathering so cone sides dissolve smoothly into the dark asphalt
  ctx.globalCompositeOperation = 'destination-in';
  const hGrad = ctx.createLinearGradient(0, 0, w, 0);
  hGrad.addColorStop(0, 'rgba(0,0,0,0)');
  hGrad.addColorStop(0.28, 'rgba(0,0,0,1)');
  hGrad.addColorStop(0.5, 'rgba(0,0,0,1)');
  hGrad.addColorStop(0.72, 'rgba(0,0,0,1)');
  hGrad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = hGrad;
  ctx.fillRect(0, 0, w, h);
  ctx.globalCompositeOperation = 'source-over';

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  cachedHeadlightConeTexture = tex;
  return tex;
}

let cachedUnderglowTexture: THREE.CanvasTexture | null = null;
export function getUnderglowTexture(): THREE.CanvasTexture {
  if (cachedUnderglowTexture) return cachedUnderglowTexture;
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, size, size);

  ctx.save();
  ctx.translate(size / 2, size / 2);
  ctx.scale(0.62, 1.0);
  const grad = ctx.createRadialGradient(0, 0, 12, 0, 0, size * 0.48);
  grad.addColorStop(0, 'rgba(255, 255, 255, 0.95)');
  grad.addColorStop(0.38, 'rgba(255, 255, 255, 0.55)');
  grad.addColorStop(0.72, 'rgba(255, 255, 255, 0.14)');
  grad.addColorStop(1, 'rgba(255, 255, 255, 0.0)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(0, 0, size * 0.48, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  cachedUnderglowTexture = tex;
  return tex;
}

export function getProceduralAsphaltColorMap(): THREE.CanvasTexture {
  if (cachedAsphaltColor) return cachedAsphaltColor;
  const w = 512;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  const rand = seededRand(99371);

  ctx.fillStyle = '#1b1e25';
  ctx.fillRect(0, 0, w, h);

  const laneCenters = [64, 192, 320, 448];
  for (const cx of laneCenters) {
    for (const trackOffset of [-22, 22]) {
      const grad = ctx.createLinearGradient(cx + trackOffset - 16, 0, cx + trackOffset + 16, 0);
      grad.addColorStop(0, 'rgba(8,10,14,0)');
      grad.addColorStop(0.5, 'rgba(8,10,14,0.34)');
      grad.addColorStop(1, 'rgba(8,10,14,0)');
      ctx.fillStyle = grad;
      ctx.fillRect(cx + trackOffset - 16, 0, 32, h);
    }
  }

  const img = ctx.getImageData(0, 0, w, h);
  for (let i = 0; i < w * h; i++) {
    const n = (rand() - 0.5) * 20;
    const o = i * 4;
    img.data[o] = THREE.MathUtils.clamp(img.data[o] + n, 10, 74);
    img.data[o + 1] = THREE.MathUtils.clamp(img.data[o + 1] + n, 11, 76);
    img.data[o + 2] = THREE.MathUtils.clamp(img.data[o + 2] + n, 14, 82);
  }
  ctx.putImageData(img, 0, 0);

  // Outer solid white shoulder edge lines
  ctx.fillStyle = 'rgba(226, 232, 240, 0.9)';
  ctx.fillRect(14, 0, 6, h);
  ctx.fillRect(w - 20, 0, 6, h);

  // Center double amber divider
  ctx.fillStyle = 'rgba(245, 168, 52, 0.92)';
  ctx.fillRect(w / 2 - 7, 0, 4, h);
  ctx.fillRect(w / 2 + 3, 0, 4, h);

  // Dashed lane separators
  ctx.fillStyle = 'rgba(220, 228, 238, 0.78)';
  for (const lx of [128, 384]) {
    for (let y = 24; y < h; y += 128) {
      ctx.fillRect(lx - 2, y, 4, 62);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 16;
  tex.needsUpdate = true;
  cachedAsphaltColor = tex;
  return tex;
}

export function getProceduralAsphaltNormalMap(): THREE.CanvasTexture {
  if (cachedAsphaltNormal) return cachedAsphaltNormal;
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const rand = seededRand(13379);

  const height = new Float32Array(size * size);
  for (let i = 0; i < height.length; i++) {
    height[i] = rand();
  }

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const hL = height[y * size + ((x - 1 + size) % size)];
      const hR = height[y * size + ((x + 1) % size)];
      const hD = height[((y - 1 + size) % size) * size + x];
      const hU = height[((y + 1) % size) * size + x];
      const nx = (hL - hR) * 1.4;
      const ny = (hD - hU) * 1.4;
      const nz = 1.0;
      const len = Math.hypot(nx, ny, nz);
      const o = (y * size + x) * 4;
      img.data[o] = Math.round(((nx / len) * 0.5 + 0.5) * 255);
      img.data[o + 1] = Math.round(((ny / len) * 0.5 + 0.5) * 255);
      img.data[o + 2] = Math.round(((nz / len) * 0.5 + 0.5) * 255);
      img.data[o + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 16;
  tex.needsUpdate = true;
  cachedAsphaltNormal = tex;
  return tex;
}

// Section 3.1 & 3.2: TSL MeshPhysicalNodeMaterial car paint with velocity-coupled
// scrolling overhead light-strip reflections & Fresnel modulation in emissiveNode.
export function createCarPaintNodeMaterial(
  profile: PaintProfile,
  enableVelocityBands = true
): THREE.MeshPhysicalNodeMaterial {
  const u = getSharedVelocityUniforms();
  const mat = new THREE.MeshPhysicalNodeMaterial();
  mat.color.copy(hslToThreeColor(profile.h, profile.s, profile.l));
  mat.clearcoat = 1.0;
  mat.clearcoatRoughness = 0.05;
  mat.metalness = 0.85;
  mat.roughness = 0.18;
  mat.envMapIntensity = 1.85;

  if (enableVelocityBands) {
    const velocityReflection = Fn(() => {
      const N = normalize(normalWorld);
      const V = normalize(cameraPosition.sub(positionWorld));
      const R = reflect(V.negate(), N);

      // Fresnel term: bright horizon and tunnel strips glide cleanly over curved fenders/hood
      const ndv = abs(dot(N, V));
      const fresnel = pow(clamp(float(1.0).sub(ndv), 0.0, 1.0), float(3.2));

      // Scrolling overhead light strips along reflected Z and Y bands driven by uDist
      const speedNorm = clamp(u.uSpeed.div(78.0), 0.0, 1.25);
      const scrollPhase = u.uDist.mul(0.24).add(time.mul(0.35));

      const zBand = smoothstep(
        0.58,
        0.96,
        sin(R.z.mul(14.0).add(scrollPhase))
      );
      const yBand = smoothstep(
        0.2,
        0.92,
        sin(R.y.mul(9.0).sub(scrollPhase.mul(0.65)).add(R.x.mul(3.5)))
      );
      const upwardMask = smoothstep(-0.15, 0.55, R.y);

      const bandIntensity = zBand
        .mul(0.75)
        .add(yBand.mul(0.45))
        .mul(upwardMask);

      // Base sheen keeps showcase looking sleek at rest; intensifies sharply with speed & tunnel
      const envBoost = float(0.24)
        .add(speedNorm.mul(0.85))
        .add(u.uTunnelMix.mul(1.75));

      const skyStripColor = mix(
        vec3(0.92, 0.96, 1.0),
        u.uAccentColor,
        u.uTunnelMix.mul(0.72).add(0.18)
      );

      const rimGlow = fresnel.mul(float(0.12).add(u.uTunnelMix.mul(0.28)));
      return skyStripColor.mul(fresnel.mul(bandIntensity).mul(envBoost).add(rimGlow));
    });

    mat.emissiveNode = velocityReflection();
  }

  return mat;
}

export function applyProfileToNodeMaterial(
  mat: THREE.MeshPhysicalNodeMaterial,
  profile: PaintProfile
): void {
  hslToThreeColor(profile.h, profile.s, profile.l, mat.color);
  mat.metalness = profile.metalness;
  mat.roughness = profile.roughness;
  mat.clearcoat = profile.clearcoat;
  mat.clearcoatRoughness = 0.05;
  mat.iridescence = profile.iridescence;
  mat.iridescenceIOR = profile.iridescenceIOR || 1.5;
  mat.needsUpdate = true;
}

// Section 3.3: TSL wet asphalt highway material with road_color.jpg + road_normal.jpg,
// procedural tire-lane polish bands along U, and uRainWetness roughness modulation (0.74 -> 0.14).
export function createWetAsphaltNodeMaterial(
  colorTex: THREE.Texture,
  normalTex: THREE.Texture
): THREE.MeshStandardNodeMaterial {
  const u = getSharedVelocityUniforms();
  const mat = new THREE.MeshStandardNodeMaterial();
  mat.metalness = 0.24;
  mat.envMapIntensity = 1.65;

  const uvNode = uv();
  const colorSample = texture(colorTex, uvNode);
  mat.colorNode = colorSample.rgb.mul(mix(float(1.0), float(0.68), u.uRainWetness));
  mat.normalNode = normalMap(texture(normalTex, uvNode), vec2(0.85, 0.85));

  // Procedural tire-lane polish bands across the 4 highway lanes (U = 0..1)
  const asphaltRoughness = Fn(() => {
    const ux = uvNode.x;
    const uy = uvNode.y;

    // 4-lane tire tracks slightly polished smoother than center mineral asphalt
    const trackPattern = abs(sin(ux.mul(Math.PI * 8.0)));
    const tirePolish = float(1.0).sub(smoothstep(0.08, 0.65, trackPattern));

    // Puddle patch variation along road length
    const puddleWave = sin(uy.mul(0.85).add(ux.mul(5.2)))
      .mul(sin(uy.mul(0.37).sub(ux.mul(8.6))))
      .mul(0.5)
      .add(0.5);
    const puddleMask = smoothstep(0.45, 0.85, puddleWave).mul(u.uRainWetness);

    const dryRough = mix(float(0.74), float(0.56), tirePolish);
    const wetRough = mix(float(0.28), float(0.14), clamp(tirePolish.mul(0.55).add(puddleMask.mul(0.75)), 0.0, 1.0));
    return mix(dryRough, wetRough, u.uRainWetness);
  });

  mat.roughnessNode = asphaltRoughness();

  // Subtle wet tunnel reflection strip boost inside Neon Downtown Tunnel
  const roadTunnelSheen = Fn(() => {
    const V = normalize(cameraPosition.sub(positionWorld));
    const N = normalize(normalWorld);
    const fres = pow(clamp(float(1.0).sub(abs(dot(N, V))), 0.0, 1.0), float(2.8));
    const strip = smoothstep(0.45, 0.95, sin(positionWorld.x.mul(0.24).add(positionWorld.z.mul(0.24))));
    const laneGlow = mix(float(0.08), float(0.42), u.uRainWetness).mul(u.uTunnelMix);
    return color('#00e5ff').mul(fres.mul(strip).mul(laneGlow));
  });
  mat.emissiveNode = roadTunnelSheen();

  return mat;
}

export function createSmokedGlassMaterial(): THREE.MeshPhysicalNodeMaterial {
  const mat = new THREE.MeshPhysicalNodeMaterial();
  mat.color.set('#080b10');
  mat.metalness = 0.92;
  mat.roughness = 0.06;
  mat.opacity = 0.88;
  mat.transparent = true;
  mat.clearcoat = 1.0;
  mat.clearcoatRoughness = 0.03;
  mat.envMapIntensity = 2.2;
  return mat;
}

export function createCarbonFiberMaterial(): THREE.MeshPhysicalNodeMaterial {
  const mat = new THREE.MeshPhysicalNodeMaterial();
  mat.color.set('#ffffff');
  mat.map = getCarbonWeaveTexture();
  mat.metalness = 0.25;
  mat.roughness = 0.34;
  mat.clearcoat = 0.85;
  mat.clearcoatRoughness = 0.08;
  mat.envMapIntensity = 1.45;
  return mat;
}

export function createTrimCarbonMaterial(): THREE.MeshStandardNodeMaterial {
  const mat = new THREE.MeshStandardNodeMaterial();
  mat.color.set('#141820');
  mat.metalness = 0.35;
  mat.roughness = 0.56;
  mat.envMapIntensity = 1.1;
  return mat;
}

export function createChromeMaterial(): THREE.MeshStandardNodeMaterial {
  const mat = new THREE.MeshStandardNodeMaterial();
  mat.color.set('#dbe2ea');
  mat.metalness = 0.96;
  mat.roughness = 0.08;
  mat.envMapIntensity = 2.2;
  return mat;
}

export interface EnemyMeltMaterialHandle {
  material: THREE.MeshStandardNodeMaterial;
  uMeltPoint: { value: THREE.Vector3 };
  uMeltIntensity: { value: number };
  uScorchMix: { value: number };
}

// Section 2.3: TSL Thermal Metal Melting on struck Lamborghini body panels:
// White-hot core -> orange magma -> blackened slag + downward Y-axis vertex droop & ripple sag.
export function createEnemyMeltNodeMaterial(
  baseHex: string,
  metalness: number,
  roughness: number
): EnemyMeltMaterialHandle {
  const uMeltPoint = uniform(new THREE.Vector3(0, -100, 0));
  const uMeltIntensity = uniform(0);
  const uScorchMix = uniform(0);

  const mat = new THREE.MeshStandardNodeMaterial();
  mat.color.set(baseHex);
  mat.metalness = metalness;
  mat.roughness = roughness;
  mat.envMapIntensity = 1.65;

  const distToHit = positionWorld.sub(uMeltPoint).length();
  const heatMask = smoothstep(float(1.65), float(0.08), distToHit).mul(uMeltIntensity);
  const slagMask = smoothstep(float(2.2), float(0.25), distToHit).mul(uScorchMix);

  // Subtle noise-rippled sagging droop on melted panel vertices (localized around hit point)
  const ripple = sin(positionWorld.x.mul(18.0).add(time.mul(6.0)))
    .mul(sin(positionWorld.z.mul(16.0).sub(time.mul(4.5))))
    .mul(0.055);
  const droopAmount = heatMask.mul(0.28).add(heatMask.mul(ripple));
  mat.positionNode = positionLocal.sub(vec3(float(0.0), droopAmount, float(0.0)));

  mat.emissiveNode = Fn(() => {
    const slagCol = vec3(0.04, 0.03, 0.03);
    const orangeMagma = vec3(2.2, 0.52, 0.06);
    const whiteHot = vec3(3.8, 3.0, 1.9);
    const hotGrad = mix(orangeMagma, whiteHot, smoothstep(float(0.35), float(0.92), heatMask));
    return mix(slagCol, hotGrad, clamp(heatMask.mul(1.25), 0.0, 1.0)).mul(
      clamp(heatMask.add(slagMask.mul(0.18)), 0.0, 1.0)
    );
  })();

  mat.colorNode = Fn(() => {
    const baseCol = color(baseHex);
    const charred = vec3(0.06, 0.05, 0.05);
    return mix(baseCol, charred, clamp(slagMask.mul(0.88).add(heatMask.mul(0.45)), 0.0, 0.94));
  })();

  return { material: mat, uMeltPoint, uMeltIntensity, uScorchMix };
}

