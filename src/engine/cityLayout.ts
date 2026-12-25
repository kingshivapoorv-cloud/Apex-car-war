// 10x Expanded Open-World City Layout: 2400 x 2400 world units (x: -1200..+1200, z: -1200..+1200)
// Core Rules:
// - Central 260 x 260 core (-130..+130) reserved EXCLUSIVELY for Imperial Marble & Gold Grand Central Palace
// - Diverse Districts outside Palace:
//   * Multi-Design Skyscraper Downtown (North & West) — 6 distinct architectural templates!
//   * Hospital & Medical Campus (Northwest) — Ambulance canopy, red cross, atrium walkways, helipad
//   * School & University Campus (Southwest) — Brick clock tower, arched halls, basketball court
//   * Residential Communities (West & SW) — 4-7 story apartment blocks w/ balconies & corner cafes
//   * Sprawling Luxury Villa District (South & SW) — 6 distinct villa designs + turquoise pools!
//   * Expanded F1 Grand Prix Stunt Arena (East / SE)
// - STRICT ZERO-PADDING FLUSH COLLIDERS (margin = 0.00): collider bounds match visible facade 1:1!
// - 240-unit Spatial Sector streaming helper for locked 60 FPS mobile budgets.

import { F1_ARENA, PALACE_CORE_HALF } from './arenaLayout';

export type DistrictId =
  | 'palace'
  | 'downtown'
  | 'hospital'
  | 'university'
  | 'residential'
  | 'villas'
  | 'f1';

export type BuildingArchetype =
  // 6 distinct Downtown Skyscraper templates
  | 'tower-spire'
  | 'tower-artdeco'
  | 'tower-cantilever'
  | 'tower-twinbridge'
  | 'tower-cylinder'
  | 'tower-exoskeleton'
  // Civic, Educational, Residential
  | 'hospital-main'
  | 'hospital-wing'
  | 'university-hall'
  | 'university-clock'
  | 'residential-mid'
  // 6 distinct Luxury Villa designs
  | 'villa-modern'
  | 'villa-mediterranean'
  | 'villa-neoclassical'
  | 'villa-hillside'
  | 'villa-zen'
  | 'villa-dome'
  // Motorsport Paddock
  | 'f1-paddock';

export type FacadeType =
  | 'glass-interior'
  | 'artdeco-stone'
  | 'steel-truss'
  | 'hospital-white'
  | 'university-brick'
  | 'residential-stucco'
  | 'villa-luxury'
  | 'f1-paddock';

export interface CityBlock {
  id: string;
  district: DistrictId;
  archetype: BuildingArchetype;
  facadeType: FacadeType;
  x: number;
  z: number;
  w: number; // EXACT visible width along X (collider half-extent = w * 0.5, margin = 0.00!)
  d: number; // EXACT visible depth along Z (collider half-extent = d * 0.5, margin = 0.00!)
  h: number; // EXACT visible height
  podiumH: number;
  accentColor: string;
  bodyColor: string;
  yaw: number;
  sidewalkX: number;
  sidewalkZ: number;
  sidewalkW: number;
  sidewalkD: number;
  hasPool: boolean;
  hasHelipad: boolean;
  hasNeonSign: boolean;
  hasBalconies: boolean;
  hasBasketballCourt: boolean;
  isDestructible: boolean;
  sectorKey: string;
  floors: number;
}

export interface CityRegistryEntry {
  id: string;
  district: DistrictId;
  archetype: BuildingArchetype;
  centerPosition: [number, number, number];
  halfExtents: [number, number, number];
  facadeType: FacadeType;
}

export interface SidewalkPad {
  id: string;
  district: DistrictId;
  x: number;
  z: number;
  w: number;
  d: number;
}

export interface RoadStripDef {
  id: string;
  axis: 'x' | 'z';
  coord: number;
  width: number;
  isAvenue: boolean;
}

export interface IntersectionDef {
  id: string;
  x: number;
  z: number;
  wX: number;
  wZ: number;
  district: DistrictId;
}

export interface StreetPropDef {
  x: number;
  z: number;
  yaw: number;
  kind: 'lamp' | 'signal' | 'kiosk' | 'bollard' | 'tree' | 'bench';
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

export interface DistrictInfo {
  id: DistrictId;
  name: string;
  shortName: string;
  accent: string;
}

export const CITY_SIZE = 2400; // 10x area expansion! x: -1200..+1200, z: -1200..+1200
export const CITY_HALF = CITY_SIZE / 2; // 1200
export const CELL_PITCH = 160; // Wide sweeping boulevards & estate plots
export const AVENUE_WIDTH = 30; // Grand multi-lane boulevards
export const CROSS_STREET_WIDTH = 22;
export const SIDEWALK_HEIGHT = 0.06; // Curbless smooth street transitions!
export const PLAZA_HALF = PALACE_CORE_HALF + 30; // 160m ceremonial perimeter around 260x260 Palace
export const SECTOR_SIZE = 240; // Spatial sector streaming cell radius
export const ACTIVE_SECTOR_RADIUS = 240; // Full interior-glass buildings + active colliders inside 240u!
export const COAST_WATERLINE_X = 1140;
export const COAST_WATERLINE_Z = 1140;

// Road grid centerlines spanning -1200 .. +1200 (multi-lane grand avenues every 320u)
export const ROAD_COORDS = [
  -1120, -960, -800, -640, -480, -320, -160, 0, 160, 320, 480, 640, 800, 960, 1120,
] as const;

export const BLOCK_CENTERS = [
  -1040, -880, -720, -560, -400, -240, -80, 80, 240, 400, 560, 720, 880, 1040,
] as const;

export function getRoadWidthAt(coord: number): number {
  return Math.abs(coord) % 320 === 0 ? AVENUE_WIDTH : CROSS_STREET_WIDTH;
}

export const DISTRICTS: Record<DistrictId, DistrictInfo> = {
  palace: { id: 'palace', name: 'Imperial Grand Central Palace', shortName: 'GRAND PALACE', accent: '#FACC15' },
  downtown: { id: 'downtown', name: 'Apex Skyscraper Downtown', shortName: 'DOWNTOWN', accent: '#38BDF8' },
  hospital: { id: 'hospital', name: 'Apex Medical Campus', shortName: 'HOSPITAL', accent: '#F43F5E' },
  university: { id: 'university', name: 'Imperial University Campus', shortName: 'UNIVERSITY', accent: '#F59E0B' },
  residential: { id: 'residential', name: 'Westside Residential', shortName: 'RESIDENTIAL', accent: '#34D399' },
  villas: { id: 'villas', name: 'Luxury Villa Boulevard', shortName: 'VILLA ESTATES', accent: '#2DD4BF' },
  f1: { id: 'f1', name: 'F1 Grand Prix Stunt Arena', shortName: 'F1 ARENA', accent: '#EF4444' },
};

export function getDistrictAt(x: number, z: number): DistrictInfo {
  if (Math.abs(x) <= PLAZA_HALF && Math.abs(z) <= PLAZA_HALF) return DISTRICTS.palace;
  if (
    Math.abs(x - F1_ARENA.centerX) <= F1_ARENA.halfW + 30 &&
    Math.abs(z - F1_ARENA.centerZ) <= F1_ARENA.halfD + 30
  ) {
    return DISTRICTS.f1;
  }
  // Northwest: Hospital & Medical Campus
  if (x <= -320 && z <= -320 && x >= -800 && z >= -800) return DISTRICTS.hospital;
  // Southwest: University & School Campus
  if (x <= -320 && z >= 180 && x >= -800 && z <= 560) return DISTRICTS.university;
  // South & South-West Scenic Sector: Sprawling Luxury Villa District
  if (z >= 480 && x <= 320 && x >= -1080) return DISTRICTS.villas;
  // West residential neighborhoods
  if (x <= -320 && z > -320 && z < 480) return DISTRICTS.residential;
  return DISTRICTS.downtown;
}

export function getSectorKey(x: number, z: number): string {
  const sx = Math.floor(x / SECTOR_SIZE);
  const sz = Math.floor(z / SECTOR_SIZE);
  return `${sx},${sz}`;
}

export function isBlockInActiveRadius(
  b: Pick<CityBlock, 'x' | 'z' | 'w' | 'd'>,
  camX: number,
  camZ: number,
  radius = ACTIVE_SECTOR_RADIUS
): boolean {
  const dx = Math.abs(b.x - camX) - b.w * 0.5;
  const dz = Math.abs(b.z - camZ) - b.d * 0.5;
  return dx <= radius && dz <= radius;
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
  registry: CityRegistryEntry[];
  sidewalks: SidewalkPad[];
  roads: RoadStripDef[];
  intersections: IntersectionDef[];
  props: StreetPropDef[];
  repairPads: RepairPadDef[];
  ramps: JumpRampDef[];
  monorailY: number;
  worldBounds: { minX: number; maxX: number; minZ: number; maxZ: number };
}

const SKYSCRAPER_TEMPLATES: BuildingArchetype[] = [
  'tower-spire',
  'tower-artdeco',
  'tower-cantilever',
  'tower-twinbridge',
  'tower-cylinder',
  'tower-exoskeleton',
];

const VILLA_TEMPLATES: BuildingArchetype[] = [
  'villa-modern',
  'villa-mediterranean',
  'villa-neoclassical',
  'villa-hillside',
  'villa-zen',
  'villa-dome',
];

const VILLA_PALETTE: Record<string, { body: string; accent: string }> = {
  'villa-modern': { body: '#f1f5f9', accent: '#22d3ee' },
  'villa-mediterranean': { body: '#ead2b5', accent: '#c2410c' },
  'villa-neoclassical': { body: '#f8f5ee', accent: '#d4a84f' },
  'villa-hillside': { body: '#473c35', accent: '#f59e0b' },
  'villa-zen': { body: '#d6d3cd', accent: '#10b981' },
  'villa-dome': { body: '#cbd5e1', accent: '#38bdf8' },
};

export function createCityLayout(): CityLayout {
  const rand = seededRand(20261225);
  const blocks: CityBlock[] = [];
  const registry: CityRegistryEntry[] = [];
  const sidewalks: SidewalkPad[] = [];
  const props: StreetPropDef[] = [];

  const roads: RoadStripDef[] = [];
  for (const c of ROAD_COORDS) {
    const w = getRoadWidthAt(c);
    roads.push({ id: `rx-${c}`, axis: 'x', coord: c, width: w, isAvenue: w === AVENUE_WIDTH });
    roads.push({ id: `rz-${c}`, axis: 'z', coord: c, width: w, isAvenue: w === AVENUE_WIDTH });
  }

  const intersections: IntersectionDef[] = [];
  for (const ix of ROAD_COORDS) {
    for (const iz of ROAD_COORDS) {
      if (Math.abs(ix) >= 1120 || Math.abs(iz) >= 1120) continue;
      if (Math.abs(ix) < PLAZA_HALF && Math.abs(iz) < PLAZA_HALF) continue;
      if (isInsideF1Skip(ix, iz, 20)) continue;
      if (ix > COAST_WATERLINE_X - 20 && iz > COAST_WATERLINE_Z - 20) continue;
      intersections.push({
        id: `int-${ix}-${iz}`,
        x: ix,
        z: iz,
        wX: getRoadWidthAt(ix),
        wZ: getRoadWidthAt(iz),
        district: getDistrictAt(ix, iz).id,
      });
    }
  }

  let blkIdx = 0;
  let towerCycle = 0;
  let villaCycle = 0;
  let hospitalMainPlaced = false;
  let univClockPlaced = false;

  for (let gx = 0; gx < BLOCK_CENTERS.length; gx++) {
    for (let gz = 0; gz < BLOCK_CENTERS.length; gz++) {
      const cx = BLOCK_CENTERS[gx];
      const cz = BLOCK_CENTERS[gz];

      // Carve open central 320x320 ceremonial zone strictly for the 260x260 Grand Central Palace + ramps!
      if (Math.abs(cx) < PLAZA_HALF + 20 && Math.abs(cz) < PLAZA_HALF + 20) continue;

      // Carve open wide East grand launch corridor straight out of the Palace East Arch!
      if (cx > 0 && cx <= 260 && Math.abs(cz) <= 45) continue;

      // Carve open the entire expanded F1 Grand Prix Stunt Arena footprint
      if (isInsideF1Skip(cx, cz, 45)) continue;

      // Open SE Ocean Bay
      if (cx > COAST_WATERLINE_X - 40 && cz > COAST_WATERLINE_Z - 40) continue;

      const westW = getRoadWidthAt(cx - CELL_PITCH * 0.5) * 0.5;
      const eastW = getRoadWidthAt(cx + CELL_PITCH * 0.5) * 0.5;
      const northW = getRoadWidthAt(cz - CELL_PITCH * 0.5) * 0.5;
      const southW = getRoadWidthAt(cz + CELL_PITCH * 0.5) * 0.5;

      const swMinX = cx - CELL_PITCH * 0.5 + westW;
      const swMaxX = cx + CELL_PITCH * 0.5 - eastW;
      const swMinZ = cz - CELL_PITCH * 0.5 + northW;
      const swMaxZ = cz + CELL_PITCH * 0.5 - southW;
      const swW = swMaxX - swMinX;
      const swD = swMaxZ - swMinZ;
      const swCx = (swMinX + swMaxX) * 0.5;
      const swCz = (swMinZ + swMaxZ) * 0.5;

      const district = getDistrictAt(cx, cz).id;

      sidewalks.push({
        id: `sw-${gx}-${gz}`,
        district,
        x: swCx,
        z: swCz,
        w: swW,
        d: swD,
      });

      // Keep street props lightly distributed along wide outer sidewalk edge (never blocking driveways!)
      const pInset = 2.2;
      if ((gx + gz) % 2 === 0) {
        props.push({ x: swMinX + pInset, z: swMinZ + pInset, yaw: Math.PI * 0.25, kind: 'lamp' });
        props.push({ x: swMaxX - pInset, z: swMaxZ - pInset, yaw: -Math.PI * 0.75, kind: 'lamp' });
      }
      if ((gx + gz) % 3 === 0) {
        props.push({ x: swMaxX - pInset, z: swMinZ + pInset, yaw: -Math.PI * 0.25, kind: 'signal' });
      }
      if (district === 'villas' || district === 'university' || district === 'residential') {
        props.push({ x: swMinX + 6, z: swMinZ + 4, yaw: 0, kind: 'tree' });
        props.push({ x: swMaxX - 6, z: swMaxZ - 4, yaw: 0, kind: 'tree' });
      }

      // Skip sparse outer rim blocks randomly to leave breathing avenues & parks
      if (Math.abs(cx) === 1040 && Math.abs(cz) === 1040 && rand() > 0.45) continue;

      if (district === 'villas') {
        // Subdivide each luxury estate block into 2 unique side-by-side private villas with driveways & pools!
        for (let slot = 0; slot < 2; slot++) {
          const tpl = VILLA_TEMPLATES[(villaCycle++) % VILLA_TEMPLATES.length];
          const pal = VILLA_PALETTE[tpl];
          const offX = slot === 0 ? -swW * 0.24 : swW * 0.24;
          const vx = swCx + offX;
          const vz = swCz + (rand() - 0.5) * 14;
          const vw = 28 + rand() * 10;
          const vd = 26 + rand() * 10;
          const vh = tpl === 'villa-dome' ? 14 : tpl === 'villa-neoclassical' ? 16 : 9 + rand() * 5;
          const id = `bld-${blkIdx++}`;
          const b: CityBlock = {
            id,
            district,
            archetype: tpl,
            facadeType: 'villa-luxury',
            x: vx,
            z: vz,
            w: vw,
            d: vd,
            h: vh,
            podiumH: 0,
            accentColor: pal.accent,
            bodyColor: pal.body,
            yaw: slot === 0 ? 0 : Math.PI,
            sidewalkX: swCx,
            sidewalkZ: swCz,
            sidewalkW: swW,
            sidewalkD: swD,
            hasPool: true,
            hasHelipad: false,
            hasNeonSign: false,
            hasBalconies: tpl === 'villa-mediterranean',
            hasBasketballCourt: false,
            isDestructible: true,
            sectorKey: getSectorKey(vx, vz),
            floors: Math.max(2, Math.round(vh / 4.2)),
          };
          blocks.push(b);
          registry.push({
            id,
            district,
            archetype: tpl,
            centerPosition: [vx, vh * 0.5, vz],
            halfExtents: [vw * 0.5, vh * 0.5, vd * 0.5],
            facadeType: 'villa-luxury',
          });
        }
        continue;
      }

      // Single hero building or campus structure per non-villa cell
      const padMargin = district === 'hospital' || district === 'university' ? 22 : 18 + rand() * 8;
      const bw = Math.max(38, swW - padMargin * 2);
      const bd = Math.max(38, swD - padMargin * 2);

      let archetype: BuildingArchetype;
      let facadeType: FacadeType;
      let h = 64;
      let bodyColor = '#334155';
      let accentColor = '#38BDF8';
      let hasHelipad = false;
      let hasNeonSign = false;
      let hasBalconies = false;
      let hasBasketballCourt = false;

      if (district === 'hospital') {
        const isMain = !hospitalMainPlaced && cx === -560 && cz === -560;
        if (isMain) hospitalMainPlaced = true;
        archetype = isMain ? 'hospital-main' : 'hospital-wing';
        facadeType = 'hospital-white';
        h = isMain ? 44 : 28 + rand() * 14;
        bodyColor = '#f1f5f9';
        accentColor = '#0d9488';
        hasHelipad = isMain;
      } else if (district === 'university') {
        const isClock = !univClockPlaced && cx === -560 && cz === 400;
        if (isClock) univClockPlaced = true;
        archetype = isClock ? 'university-clock' : 'university-hall';
        facadeType = 'university-brick';
        h = isClock ? 42 : 18 + rand() * 10;
        bodyColor = '#b45309';
        accentColor = '#fde68a';
        hasBasketballCourt = !isClock && (gx + gz) % 2 === 0;
      } else if (district === 'residential') {
        archetype = 'residential-mid';
        facadeType = 'residential-stucco';
        h = 18 + rand() * 16; // 4-7 stories
        const stuccos = ['#cbd5e1', '#e7d5c0', '#c9b7a2', '#b8c7d4'];
        bodyColor = stuccos[(gx * 7 + gz) % stuccos.length];
        accentColor = rand() > 0.5 ? '#f59e0b' : '#34d399';
        hasBalconies = true;
      } else if (cx >= 340 && Math.abs(cz - F1_ARENA.centerZ) <= F1_ARENA.halfD + 160 && Math.abs(cx - F1_ARENA.centerX) <= F1_ARENA.halfW + 160) {
        archetype = 'f1-paddock';
        facadeType = 'f1-paddock';
        h = 26 + rand() * 16;
        bodyColor = '#e2e8f0';
        accentColor = '#ef4444';
      } else {
        // 6 distinct Downtown Skyscraper templates!
        archetype = SKYSCRAPER_TEMPLATES[(towerCycle++) % SKYSCRAPER_TEMPLATES.length];
        if (archetype === 'tower-artdeco') {
          facadeType = 'artdeco-stone';
          bodyColor = '#d6cbb8';
          accentColor = '#d4a84f';
        } else if (archetype === 'tower-exoskeleton' || archetype === 'tower-cantilever') {
          facadeType = 'steel-truss';
          bodyColor = '#475569';
          accentColor = '#38bdf8';
        } else {
          facadeType = 'glass-interior';
          bodyColor = archetype === 'tower-cylinder' ? '#1e293b' : '#254261';
          accentColor = archetype === 'tower-spire' ? '#00e5ff' : '#38bdf8';
        }
        h = 56 + rand() * 88;
        hasHelipad = archetype === 'tower-twinbridge' || archetype === 'tower-cantilever';
        hasNeonSign = rand() > 0.65;
      }

      const id = `bld-${blkIdx++}`;
      const block: CityBlock = {
        id,
        district,
        archetype,
        facadeType,
        x: swCx,
        z: swCz,
        w: bw,
        d: bd,
        h,
        podiumH: 0, // zero extra hidden height offset!
        accentColor,
        bodyColor,
        yaw: 0, // axis-aligned for exact 1:1 margin=0.00 flush Rapier CuboidCollider match!
        sidewalkX: swCx,
        sidewalkZ: swCz,
        sidewalkW: swW,
        sidewalkD: swD,
        hasPool: false,
        hasHelipad,
        hasNeonSign,
        hasBalconies,
        hasBasketballCourt,
        isDestructible: true,
        sectorKey: getSectorKey(swCx, swCz),
        floors: Math.max(3, Math.round(h / 4.5)),
      };
      blocks.push(block);

      registry.push({
        id,
        district,
        archetype,
        centerPosition: [swCx, h * 0.5, swCz],
        halfExtents: [bw * 0.5, h * 0.5, bd * 0.5],
        facadeType,
      });
    }
  }

  const repairPads: RepairPadDef[] = [
    { id: 'pad-palace', x: 0, z: 0, radius: 15, district: 'palace' },
    { id: 'pad-downtown', x: 0, z: -480, radius: 12, district: 'downtown' },
    { id: 'pad-hospital', x: -560, z: -480, radius: 12, district: 'hospital' },
    { id: 'pad-villas', x: -320, z: 640, radius: 12, district: 'villas' },
    { id: 'pad-f1-pit', x: F1_ARENA.pitLane.x, z: F1_ARENA.pitLane.z, radius: 12, district: 'f1' },
  ];

  // Approach jump ramps flanking the Palace's grand outer plazas
  const ramps: JumpRampDef[] = [
    { id: 'ramp-palace-n', x: -72, z: -162, w: 12, len: 20, height: 3.4, yaw: Math.PI, district: 'palace' },
    { id: 'ramp-palace-s', x: 72, z: 162, w: 12, len: 20, height: 3.4, yaw: 0, district: 'palace' },
  ];

  return {
    blocks,
    registry,
    sidewalks,
    roads,
    intersections,
    props,
    repairPads,
    ramps,
    monorailY: 19.5,
    worldBounds: {
      minX: -CITY_HALF + 20,
      maxX: CITY_HALF - 20,
      minZ: -CITY_HALF + 20,
      maxZ: CITY_HALF - 20,
    },
  };
}

function isInsideF1Skip(x: number, z: number, pad: number): boolean {
  return (
    Math.abs(x - F1_ARENA.centerX) <= F1_ARENA.halfW + pad &&
    Math.abs(z - F1_ARENA.centerZ) <= F1_ARENA.halfD + pad
  );
}

let cachedLayout: CityLayout | null = null;
export function getSharedCityLayout(): CityLayout {
  if (!cachedLayout) cachedLayout = createCityLayout();
  return cachedLayout;
}

// Strict ZERO-PADDING 2D circle-vs-AABB city block pushout (margin = 0.00!)
export function resolveCityCollision(
  layout: CityLayout,
  x: number,
  z: number,
  radius: number,
  collapsedIds?: Set<string>
): { x: number; z: number; collided: boolean; nx: number; nz: number } {
  let rx = x;
  let rz = z;
  let collided = false;
  let outNx = 0;
  let outNz = 0;

  for (let i = 0; i < layout.blocks.length; i++) {
    const b = layout.blocks[i];
    if (collapsedIds?.has(b.id)) continue;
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

  const { minX, maxX, minZ, maxZ } = layout.worldBounds;
  if (rx < minX) { rx = minX; collided = true; outNx = 1; }
  if (rx > maxX) { rx = maxX; collided = true; outNx = -1; }
  if (rz < minZ) { rz = minZ; collided = true; outNz = 1; }
  if (rz > maxZ) { rz = maxZ; collided = true; outNz = -1; }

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

export function raycastCityBuildings(
  layout: CityLayout,
  ox: number,
  oz: number,
  dx: number,
  dz: number,
  maxDist: number,
  collapsedIds?: Set<string>
): { hit: boolean; dist: number; x: number; z: number; buildingId: string | null } {
  let closest = maxDist;
  let hit = false;
  let hitId: string | null = null;

  const invX = Math.abs(dx) > 1e-6 ? 1 / dx : 1e9;
  const invZ = Math.abs(dz) > 1e-6 ? 1 / dz : 1e9;

  for (let i = 0; i < layout.blocks.length; i++) {
    const b = layout.blocks[i];
    if (collapsedIds?.has(b.id)) continue;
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
      hitId = b.id;
    }
  }

  return {
    hit,
    dist: closest,
    x: ox + dx * closest,
    z: oz + dz * closest,
    buildingId: hitId,
  };
}

export function getNearestStreetPoint(x: number, z: number): { x: number; z: number } {
  const lanes = [-960, -640, -320, 0, 320, 640, 960];
  let bestX = 0;
  let bestDX = Infinity;
  let bestZ = 0;
  let bestDZ = Infinity;
  for (const c of lanes) {
    const dx = Math.abs(x - c);
    if (dx < bestDX) { bestDX = dx; bestX = c; }
    const dz = Math.abs(z - c);
    if (dz < bestDZ) { bestDZ = dz; bestZ = c; }
  }
  return { x: bestX, z: bestZ };
}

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
  return { x: 0, z: -180 };
}
