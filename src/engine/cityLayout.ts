export type DistrictId = 'nexus' | 'shinjuku' | 'foundry' | 'coast';

export type BuildingArchetype =
  | 'glass-spire'
  | 'brutalist-truss'
  | 'cyber-market'
  | 'reactor-complex'
  | 'coastal-terrace';

export type FacadeType =
  | 'glass-curtain'
  | 'brutalist-concrete'
  | 'cyber-market'
  | 'reactor-plating'
  | 'coastal-terrace';

export interface CityBlock {
  id: string;
  district: DistrictId;
  archetype: BuildingArchetype;
  facadeType: FacadeType;
  x: number;
  z: number;
  w: number; // full building footprint width along X
  d: number; // full building footprint depth along Z
  h: number; // main tower height
  podiumH: number;
  accentColor: string;
  yaw: number;
  // Sidewalk slab dimensions (Layer C at y = 0.22)
  sidewalkX: number;
  sidewalkZ: number;
  sidewalkW: number;
  sidewalkD: number;
  // Optional flags for district props
  hasPipeBridge: boolean;
  hasNeonSign: boolean;
  hasHelipad: boolean;
}

// Clean registry stored in memory so Sprint 2 can attach shattering glass, fire & blackout effects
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
  coord: number; // center Z (for axis='x') or center X (for axis='z')
  width: number; // 22u avenue or 16u cross-street
  isAvenue: boolean;
}

export interface IntersectionDef {
  id: string;
  x: number;
  z: number;
  wX: number; // width of crossing Z-road
  wZ: number; // width of crossing X-road
  district: DistrictId;
}

export interface StreetPropDef {
  x: number;
  z: number;
  yaw: number;
  kind: 'lamp' | 'signal' | 'kiosk' | 'bollard' | 'transformer';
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

export const CITY_SIZE = 960;
export const CITY_HALF = CITY_SIZE / 2; // 480
export const CELL_PITCH = 120; // 8 x 8 city-block grid across 960 m
export const AVENUE_WIDTH = 22;
export const CROSS_STREET_WIDTH = 16;
export const SIDEWALK_HEIGHT = 0.22;
export const PLAZA_HALF = 112; // Center 2 x 2 blocks open hexagonal combat plaza
export const COAST_WATERLINE_X = 270;
export const COAST_WATERLINE_Z = 270;

// Road centerlines along X and Z (9 lines defining 8 x 8 city blocks!)
export const ROAD_COORDS = [-480, -360, -240, -120, 0, 120, 240, 360, 480] as const;
export const BLOCK_CENTERS = [-420, -300, -180, -60, 60, 180, 300, 420] as const;

export function getRoadWidthAt(coord: number): number {
  return Math.abs(coord) % 240 === 0 ? AVENUE_WIDTH : CROSS_STREET_WIDTH;
}

export const DISTRICTS: Record<DistrictId, DistrictInfo> = {
  nexus: {
    id: 'nexus',
    name: 'Central Nexus Plaza',
    shortName: 'NEXUS PLAZA',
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
    name: 'Waterfront Promenade',
    shortName: 'WATERFRONT',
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
  return x < -120 ? DISTRICTS.foundry : DISTRICTS.shinjuku;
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

export function createCityLayout(): CityLayout {
  const rand = seededRand(202612);
  const blocks: CityBlock[] = [];
  const registry: CityRegistryEntry[] = [];
  const sidewalks: SidewalkPad[] = [];
  const props: StreetPropDef[] = [];

  // Build crisp road strip definitions (22u avenues + 16u cross-streets)
  const roads: RoadStripDef[] = [];
  for (const c of ROAD_COORDS) {
    const w = getRoadWidthAt(c);
    const isAv = w === AVENUE_WIDTH;
    roads.push({ id: `rx-${c}`, axis: 'x', coord: c, width: w, isAvenue: isAv });
    roads.push({ id: `rz-${c}`, axis: 'z', coord: c, width: w, isAvenue: isAv });
  }

  // Build interior intersection definitions
  const intersections: IntersectionDef[] = [];
  for (const ix of ROAD_COORDS) {
    for (const iz of ROAD_COORDS) {
      if (Math.abs(ix) >= 480 || Math.abs(iz) >= 480) continue;
      if (ix > COAST_WATERLINE_X - 10 && iz > COAST_WATERLINE_Z - 10) continue;
      if (Math.abs(ix) === 0 && Math.abs(iz) === 0) continue; // open Nexus plaza core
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

  // Construct 8 x 8 city-block urban grid (64 total cells)
  let blkIdx = 0;
  for (let gx = 0; gx < BLOCK_CENTERS.length; gx++) {
    for (let gz = 0; gz < BLOCK_CENTERS.length; gz++) {
      const cx = BLOCK_CENTERS[gx];
      const cz = BLOCK_CENTERS[gz];

      // Center 2 x 2 blocks carved open for Central Nexus Plaza!
      if (Math.abs(cx) === 60 && Math.abs(cz) === 60) continue;

      // South-East Waterfront open ocean bay past seawall
      if (cx > COAST_WATERLINE_X && cz > COAST_WATERLINE_Z) continue;

      // Determine exact sidewalk bounds between bordering road edges
      const westRoadW = getRoadWidthAt(cx - CELL_PITCH * 0.5) * 0.5;
      const eastRoadW = getRoadWidthAt(cx + CELL_PITCH * 0.5) * 0.5;
      const northRoadW = getRoadWidthAt(cz - CELL_PITCH * 0.5) * 0.5;
      const southRoadW = getRoadWidthAt(cz + CELL_PITCH * 0.5) * 0.5;

      const swMinX = cx - CELL_PITCH * 0.5 + westRoadW;
      const swMaxX = cx + CELL_PITCH * 0.5 - eastRoadW;
      const swMinZ = cz - CELL_PITCH * 0.5 + northRoadW;
      const swMaxZ = cz + CELL_PITCH * 0.5 - southRoadW;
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

      // Street furniture along sidewalk perimeter (streetlamps, bollards, kiosks, transformers, signals)
      const inset = 2.6;
      const corners: Array<[number, number, number]> = [
        [swMinX + inset, swMinZ + inset, Math.PI * 0.25],
        [swMaxX - inset, swMinZ + inset, -Math.PI * 0.25],
        [swMaxX - inset, swMaxZ - inset, -Math.PI * 0.75],
        [swMinX + inset, swMaxZ - inset, Math.PI * 0.75],
      ];
      corners.forEach(([px, pz, pyaw], ci) => {
        if ((gx + gz + ci) % 2 === 0) {
          props.push({ x: px, z: pz, yaw: pyaw, kind: 'lamp' });
        } else {
          props.push({ x: px, z: pz, yaw: pyaw, kind: 'signal' });
        }
        // Compact bollards flanking corner
        props.push({ x: px + (ci < 2 ? 2.4 : -2.4), z: pz, yaw: 0, kind: 'bollard' });
      });

      // Illuminated bus-stop kiosk & transformer boxes along mid-sidewalks
      if ((gx + gz) % 2 === 0) {
        props.push({ x: swCx, z: swMinZ + 2.4, yaw: 0, kind: 'kiosk' });
      }
      if ((gx * 3 + gz) % 3 === 0) {
        props.push({ x: swMaxX - 3.2, z: swCz, yaw: Math.PI / 2, kind: 'transformer' });
      }

      // Building footprint leaves wide pedestrian sidewalk margin (7-10m) around building
      const margin = 12 + rand() * 5;
      const bw = Math.max(36, swW - margin * 2);
      const bd = Math.max(36, swD - margin * 2);

      // Assign diverse archetype & matching procedural facade per district!
      let archetype: BuildingArchetype;
      let facadeType: FacadeType;
      let h = 58;
      let podiumH = 10;
      let accentColor = '#00E5FF';
      let hasPipeBridge = false;
      let hasNeonSign = false;
      let hasHelipad = false;

      const roll = rand();
      const ringNearPlaza = Math.abs(cx) <= 180 && Math.abs(cz) <= 180;

      if (district === 'coast' && (cx >= 180 || cz >= 180)) {
        archetype = roll > 0.25 ? 'coastal-terrace' : 'glass-spire';
        facadeType = archetype === 'coastal-terrace' ? 'coastal-terrace' : 'glass-curtain';
        h = 44 + rand() * 48;
        podiumH = 9;
        accentColor = '#22D3EE';
        hasHelipad = roll > 0.6;
      } else if (district === 'foundry') {
        archetype = roll > 0.3 ? 'reactor-complex' : 'brutalist-truss';
        facadeType = archetype === 'reactor-complex' ? 'reactor-plating' : 'brutalist-concrete';
        h = archetype === 'reactor-complex' ? 36 + rand() * 28 : 54 + rand() * 42;
        podiumH = 8;
        accentColor = '#F59E0B';
        hasPipeBridge = archetype === 'reactor-complex' && roll > 0.55;
      } else if (district === 'shinjuku') {
        if (roll > 0.42) {
          archetype = 'cyber-market';
          facadeType = 'cyber-market';
          h = 48 + rand() * 52;
          accentColor = rand() > 0.5 ? '#FF2E93' : '#00E5FF';
          hasNeonSign = true;
        } else if (roll > 0.2) {
          archetype = 'glass-spire';
          facadeType = 'glass-curtain';
          h = 74 + rand() * 68;
          accentColor = '#38BDF8';
          hasHelipad = true;
        } else {
          archetype = 'brutalist-truss';
          facadeType = 'brutalist-concrete';
          h = 62 + rand() * 46;
          accentColor = '#A855F7';
        }
      } else {
        // Nexus ring mixes gleaming Glass Spires + Brutalist Truss towers
        archetype = roll > 0.38 ? 'glass-spire' : 'brutalist-truss';
        facadeType = archetype === 'glass-spire' ? 'glass-curtain' : 'brutalist-concrete';
        h = ringNearPlaza ? 82 + rand() * 72 : 66 + rand() * 60;
        podiumH = 12;
        accentColor = '#00E5FF';
        hasHelipad = archetype === 'glass-spire' && roll > 0.55;
      }

      const id = `bld-${blkIdx++}`;
      const yaw = (gx + gz) % 4 === 0 ? 0 : Math.PI * 0.5 * ((gx + gz) % 4);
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
        podiumH,
        accentColor,
        yaw,
        sidewalkX: swCx,
        sidewalkZ: swCz,
        sidewalkW: swW,
        sidewalkD: swD,
        hasPipeBridge,
        hasNeonSign,
        hasHelipad,
      };
      blocks.push(block);

      registry.push({
        id,
        district,
        archetype,
        centerPosition: [swCx, (podiumH + h) * 0.5, swCz],
        halfExtents: [bw * 0.5, (podiumH + h) * 0.5, bd * 0.5],
        facadeType,
      });
    }
  }

  // Glowing Nanite Repair Pads
  const repairPads: RepairPadDef[] = [
    { id: 'pad-nexus', x: 0, z: 0, radius: 13.5, district: 'nexus' },
    { id: 'pad-shinjuku', x: 240, z: -240, radius: 10.5, district: 'shinjuku' },
    { id: 'pad-foundry', x: -240, z: 240, radius: 10.5, district: 'foundry' },
    { id: 'pad-coast', x: 180, z: 240, radius: 10.5, district: 'coast' },
  ];

  // Dual jump ramps flanking Central Nexus Plaza
  const ramps: JumpRampDef[] = [
    { id: 'ramp-nexus-n', x: -46, z: -72, w: 11, len: 18, height: 3.1, yaw: Math.PI, district: 'nexus' },
    { id: 'ramp-nexus-s', x: 46, z: 72, w: 11, len: 18, height: 3.1, yaw: 0, district: 'nexus' },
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
    monorailY: 16.5,
    worldBounds: {
      minX: -CITY_HALF + 20,
      maxX: CITY_HALF - 20,
      minZ: -CITY_HALF + 20,
      maxZ: CITY_HALF - 20,
    },
  };
}

let cachedLayout: CityLayout | null = null;
export function getSharedCityLayout(): CityLayout {
  if (!cachedLayout) cachedLayout = createCityLayout();
  return cachedLayout;
}

// Fast 2D circle-vs-AABB city block pushout so cars & tracers respect solid skyscrapers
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

  const { minX, maxX, minZ, maxZ } = layout.worldBounds;
  if (rx < minX) { rx = minX; collided = true; outNx = 1; }
  if (rx > maxX) { rx = maxX; collided = true; outNx = -1; }
  if (rz < minZ) { rz = minZ; collided = true; outNz = 1; }
  if (rz > maxZ) { rz = maxZ; collided = true; outNz = -1; }

  // Clamp west/north of SE Waterfront ocean seawall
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

// Analytical 2D slab raycast against all skyscraper AABBs for tracers & cover
export function raycastCityBuildings(
  layout: CityLayout,
  ox: number,
  oz: number,
  dx: number,
  dz: number,
  maxDist: number
): { hit: boolean; dist: number; x: number; z: number; buildingId: string | null } {
  let closest = maxDist;
  let hit = false;
  let hitId: string | null = null;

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

// Pick nearest open street lane intersection/centerline point for patrolling target cars
export function getNearestStreetPoint(x: number, z: number): { x: number; z: number } {
  const lanes = [-360, -240, -120, 0, 120, 240, 360];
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
  return { x: 0, z: -48 };
}
