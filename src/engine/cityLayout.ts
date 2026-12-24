export type DistrictId = 'nexus' | 'shinjuku' | 'foundry' | 'coast';

export interface CityBlock {
  id: string;
  district: DistrictId;
  x: number;
  z: number;
  w: number; // full width along X
  d: number; // full depth along Z
  h: number; // main tower height
  podiumH: number;
  archetype: number; // 0..3 per district for instanced styling
  accentColor: string;
  hasSpire: boolean;
  hasHelipad: boolean;
  hasNeonSign: boolean;
  hasSilo: boolean;
}

export interface RepairPadDef {
  id: string;
  x: number;
  z: number;
  radius: number;
  district: DistrictId;
}

export interface JumpRampDef {
  id: string;
  x: number;
  z: number;
  w: number;
  len: number;
  height: number;
  yaw: number;
  district: DistrictId;
}

export interface BridgeDef {
  id: string;
  x: number;
  z: number;
  w: number;
  len: number;
  y: number;
  yaw: number;
}

export interface DistrictInfo {
  id: DistrictId;
  name: string;
  shortName: string;
  accent: string;
}

export const CITY_SIZE = 1100;
export const CITY_HALF = CITY_SIZE / 2; // 550
export const MAIN_BOULEVARD_WIDTH = 26;
export const CROSS_STREET_WIDTH = 18;
export const PLAZA_HALF = 135; // Central open hexagonal Nexus Battle Plaza
export const COAST_WATERLINE_X = 330; // Ocean stretches east of seawall in SE coast quadrant
export const COAST_WATERLINE_Z = 330;

export const DISTRICTS: Record<DistrictId, DistrictInfo> = {
  nexus: {
    id: 'nexus',
    name: 'Nexus Core Plaza',
    shortName: 'NEXUS CORE',
    accent: '#00E5FF',
  },
  shinjuku: {
    id: 'shinjuku',
    name: 'Neon Shinjuku',
    shortName: 'SHINJUKU',
    accent: '#FF2E93',
  },
  foundry: {
    id: 'foundry',
    name: 'Reactor Foundry',
    shortName: 'FOUNDRY',
    accent: '#F59E0B',
  },
  coast: {
    id: 'coast',
    name: 'Biomechanical Coastline',
    shortName: 'BIO-COAST',
    accent: '#22D3EE',
  },
};

export function getDistrictAt(x: number, z: number): DistrictInfo {
  if (Math.abs(x) <= PLAZA_HALF && Math.abs(z) <= PLAZA_HALF) {
    return DISTRICTS.nexus;
  }
  if (x >= 0 && z < 0) return DISTRICTS.shinjuku;
  if (x < 0 && z >= 0) return DISTRICTS.foundry;
  if (x >= 0 && z >= 0) return DISTRICTS.coast;
  // North-West blends Nexus Corporate towers into Neon Shinjuku corridor
  return x < -140 ? DISTRICTS.foundry : DISTRICTS.shinjuku;
}

function seededRand(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export interface CityLayout {
  blocks: CityBlock[];
  repairPads: RepairPadDef[];
  ramps: JumpRampDef[];
  bridges: BridgeDef[];
  worldBounds: { minX: number; maxX: number; minZ: number; maxZ: number };
}

export function createCityLayout(): CityLayout {
  const rand = seededRand(202607);
  const blocks: CityBlock[] = [];

  // Open multi-avenue city grid centered around (0,0) with wide 24-26u main boulevards & 18u cross streets
  // Block centers arranged in concentric rings outside the huge central hexagonal Nexus Core Arena Plaza!
  const gridCoords = [-420, -295, -185, 185, 295, 420];
  let idx = 0;

  for (const bx of gridCoords) {
    for (const bz of gridCoords) {
      // Keep massive open central Combat Arena Plaza completely clear + cross boulevards wide open
      if (Math.abs(bx) < 160 && Math.abs(bz) < 160) continue;

      // Leave waterfront open ocean bay in South-East corner past seawall
      if (bx > 350 && bz > 180) continue;
      if (bx > 180 && bz > 350) continue;

      const distFromCenter = Math.hypot(bx, bz);
      const districtInfo = getDistrictAt(bx, bz);
      const district = districtInfo.id;

      // Leave occasional corner sightlines / pocket plazas for flanking & ramps
      const isRampPocket =
        (bx === -295 && bz === 295) ||
        (bx === 295 && bz === 295) ||
        (bx === 295 && bz === -295);
      if (isRampPocket) continue;

      let w = 44 + rand() * 20;
      let d = 44 + rand() * 20;
      let h = 42;
      let podiumH = 9;
      let archetype = 0;
      let accentColor = districtInfo.accent;
      let hasSpire = false;
      let hasHelipad = false;
      let hasNeonSign = false;
      let hasSilo = false;

      if (district === 'nexus') {
        // Tall gleaming corporate glass skyscrapers framing the plaza
        h = 74 + rand() * 78;
        podiumH = 12;
        archetype = idx % 2;
        accentColor = rand() > 0.35 ? '#00E5FF' : '#38BDF8';
        hasSpire = rand() > 0.35;
        hasHelipad = !hasSpire && rand() > 0.4;
      } else if (district === 'shinjuku') {
        // Dense mid-rise cyberpunk towers with vertical neon signboards
        h = 46 + rand() * 68;
        w = 42 + rand() * 18;
        d = 42 + rand() * 18;
        podiumH = 10;
        archetype = idx % 2;
        accentColor = rand() > 0.48 ? '#FF2E93' : rand() > 0.3 ? '#00E5FF' : '#A855F7';
        hasNeonSign = true;
        hasSpire = rand() > 0.65;
      } else if (district === 'foundry') {
        // Heavy industrial metal complexes, plasma silos & cooling towers
        h = 30 + rand() * 38;
        w = 48 + rand() * 18;
        d = 48 + rand() * 18;
        podiumH = 8;
        archetype = idx % 2;
        accentColor = rand() > 0.4 ? '#F59E0B' : '#FB7185';
        hasSilo = rand() > 0.3;
      } else {
        // Biomechanical Coastline: sleek terraced glass towers stepping toward ocean
        const coastScale = Math.max(0.55, 1.15 - distFromCenter / 900);
        h = (36 + rand() * 52) * coastScale;
        w = 42 + rand() * 16;
        d = 40 + rand() * 16;
        podiumH = 9;
        archetype = idx % 2;
        accentColor = '#22D3EE';
        hasHelipad = rand() > 0.55;
      }

      blocks.push({
        id: `blk-${idx++}`,
        district,
        x: bx,
        z: bz,
        w,
        d,
        h,
        podiumH,
        archetype,
        accentColor,
        hasSpire,
        hasHelipad,
        hasNeonSign,
        hasSilo,
      });
    }
  }

  // Ring of 4 majestic Nexus Core corner anchor towers framing the central plaza entrance boulevards
  const plazaAnchors: Array<[number, number, string]> = [
    [-128, -128, '#00E5FF'],
    [128, -128, '#FF2E93'],
    [-128, 128, '#F59E0B'],
    [128, 128, '#22D3EE'],
  ];
  plazaAnchors.forEach(([ax, az, col], i) => {
    blocks.push({
      id: `anchor-${i}`,
      district: 'nexus',
      x: ax,
      z: az,
      w: 38,
      d: 38,
      h: 98 + (i % 2) * 28,
      podiumH: 14,
      archetype: i % 2,
      accentColor: col,
      hasSpire: true,
      hasHelipad: false,
      hasNeonSign: i === 1,
      hasSilo: false,
    });
  });

  // 5 Glowing Nanite Repair Pads (center arena + each of the 4 districts!)
  const repairPads: RepairPadDef[] = [
    { id: 'pad-nexus', x: 0, z: 0, radius: 13.5, district: 'nexus' },
    { id: 'pad-shinjuku', x: 240, z: -240, radius: 11.5, district: 'shinjuku' },
    { id: 'pad-foundry', x: -240, z: 240, radius: 11.5, district: 'foundry' },
    { id: 'pad-coast', x: 240, z: 240, radius: 11.5, district: 'coast' },
    { id: 'pad-nw', x: -240, z: -240, radius: 11.5, district: 'shinjuku' },
  ];

  // Wide stunt jump ramps across Foundry, Plaza edges, and Waterfront
  const ramps: JumpRampDef[] = [
    { id: 'ramp-nexus-n', x: 0, z: -82, w: 12, len: 18, height: 3.4, yaw: Math.PI, district: 'nexus' },
    { id: 'ramp-nexus-s', x: 0, z: 82, w: 12, len: 18, height: 3.4, yaw: 0, district: 'nexus' },
    { id: 'ramp-foundry-1', x: -295, z: 295, w: 14, len: 22, height: 4.4, yaw: Math.PI * 0.25, district: 'foundry' },
    { id: 'ramp-coast-1', x: 295, z: 295, w: 14, len: 22, height: 4.0, yaw: -Math.PI * 0.25, district: 'coast' },
    { id: 'ramp-shinjuku-1', x: 295, z: -295, w: 14, len: 20, height: 3.8, yaw: Math.PI * 0.75, district: 'shinjuku' },
  ];

  // Elevated sky-bridge overpasses spanning the main north/south/east/west boulevards
  const bridges: BridgeDef[] = [
    { id: 'br-shinjuku', x: 240, z: -130, w: 10, len: 56, y: 15, yaw: 0 },
    { id: 'br-foundry', x: -240, z: 130, w: 12, len: 62, y: 13, yaw: Math.PI / 2 },
    { id: 'br-nexus-e', x: 130, z: 0, w: 8, len: 190, y: 20, yaw: 0 },
    { id: 'br-nexus-w', x: -130, z: 0, w: 8, len: 190, y: 20, yaw: 0 },
  ];

  return {
    blocks,
    repairPads,
    ramps,
    bridges,
    worldBounds: {
      minX: -CITY_HALF + 28,
      maxX: CITY_HALF - 28,
      minZ: -CITY_HALF + 28,
      maxZ: CITY_HALF - 28,
    },
  };
}

let cachedLayout: CityLayout | null = null;
export function getSharedCityLayout(): CityLayout {
  if (!cachedLayout) cachedLayout = createCityLayout();
  return cachedLayout;
}

// Fast 2D circle-vs-AABB city block pushout so AI cars & projectiles never clip through skyscrapers
export function resolveCityCollision(
  layout: CityLayout,
  x: number,
  z: number,
  radius: number
): { x: number; z: number; collided: boolean; nx: number; nz: number } {
  let rx = x;
  let rz = z;
  let collided = false;
  let outNx = 0;
  let outNz = 0;

  for (let i = 0; i < layout.blocks.length; i++) {
    const b = layout.blocks[i];
    const hw = b.w * 0.5 + radius;
    const hd = b.d * 0.5 + radius;
    const dx = rx - b.x;
    const dz = rz - b.z;
    if (Math.abs(dx) < hw && Math.abs(dz) < hd) {
      const penX = hw - Math.abs(dx);
      const penZ = hd - Math.abs(dz);
      if (penX < penZ) {
        const s = dx >= 0 ? 1 : -1;
        rx = b.x + s * hw;
        outNx = s;
        outNz = 0;
      } else {
        const s = dz >= 0 ? 1 : -1;
        rz = b.z + s * hd;
        outNx = 0;
        outNz = s;
      }
      collided = true;
    }
  }

  // Clamp inside seawall ocean edge (SE bay) and outer metropolis perimeter
  const { minX, maxX, minZ, maxZ } = layout.worldBounds;
  if (rx < minX) { rx = minX; collided = true; outNx = 1; }
  if (rx > maxX) { rx = maxX; collided = true; outNx = -1; }
  if (rz < minZ) { rz = minZ; collided = true; outNz = 1; }
  if (rz > maxZ) { rz = maxZ; collided = true; outNz = -1; }

  // Keep drivable cars west/north of the coastline seawall water basin
  if (rx > COAST_WATERLINE_X - radius && rz > COAST_WATERLINE_Z - radius) {
    const penX = rx - (COAST_WATERLINE_X - radius);
    const penZ = rz - (COAST_WATERLINE_Z - radius);
    if (penX < penZ) {
      rx = COAST_WATERLINE_X - radius;
      outNx = -1;
    } else {
      rz = COAST_WATERLINE_Z - radius;
      outNz = -1;
    }
    collided = true;
  }

  return { x: rx, z: rz, collided, nx: outNx, nz: outNz };
}

// Analytical 2D slab raycast against all skyscraper AABBs so laser beams stop cleanly on building cover
export function raycastCityBuildings(
  layout: CityLayout,
  ox: number,
  oz: number,
  dx: number,
  dz: number,
  maxDist: number
): { hit: boolean; dist: number; x: number; z: number } {
  let closest = maxDist;
  let hit = false;

  const invX = Math.abs(dx) > 1e-6 ? 1 / dx : 1e9;
  const invZ = Math.abs(dz) > 1e-6 ? 1 / dz : 1e9;

  for (let i = 0; i < layout.blocks.length; i++) {
    const b = layout.blocks[i];
    const minX = b.x - b.w * 0.5;
    const maxX = b.x + b.w * 0.5;
    const minZ = b.z - b.d * 0.5;
    const maxZ = b.z + b.d * 0.5;

    const tx1 = (minX - ox) * invX;
    const tx2 = (maxX - ox) * invX;
    const tminX = Math.min(tx1, tx2);
    const tmaxX = Math.max(tx1, tx2);

    const tz1 = (minZ - oz) * invZ;
    const tz2 = (maxZ - oz) * invZ;
    const tminZ = Math.min(tz1, tz2);
    const tmaxZ = Math.max(tz1, tz2);

    const tEnter = Math.max(tminX, tminZ);
    const tExit = Math.min(tmaxX, tmaxZ);

    if (tExit >= Math.max(0, tEnter) && tEnter >= 0 && tEnter < closest) {
      closest = tEnter;
      hit = true;
    }
  }

  return {
    hit,
    dist: closest,
    x: ox + dx * closest,
    z: oz + dz * closest,
  };
}

// Find a guaranteed unobstructed road/plaza spawn coordinate at a comfortable combat ring around player
export function findOpenSpawnPoint(
  layout: CityLayout,
  cx: number,
  cz: number,
  minR: number,
  maxR: number,
  seedOffset = 0
): { x: number; z: number } {
  for (let attempt = 0; attempt < 24; attempt++) {
    const ang = ((attempt * 1.618 + seedOffset) % 1) * Math.PI * 2;
    const r = minR + ((attempt * 0.37) % 1) * (maxR - minR);
    const tx = cx + Math.cos(ang) * r;
    const tz = cz + Math.sin(ang) * r;
    const res = resolveCityCollision(layout, tx, tz, 4.8);
    if (!res.collided) {
      return { x: res.x, z: res.z };
    }
  }
  // Safe fallback inside open Nexus Core plaza
  return { x: 0, z: -48 };
}
