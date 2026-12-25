// Unified Destruction Engine combining:
// 1) Central Palace 12 marble pillars (3x6x3 lazy voxels each), 4 dropping Golden Chandeliers,
//    and 92m Super-Dome vertical crush after a 3.0s warning window.
// 2) City building lazy Floor-by-Floor pixelation (8x3x8 hollow perimeter + high-HP corner steel pillars,
//    empty at startup, max 2 active pixelated floors per building, 1,800-voxel shared InstancedMesh budget).
// 3) 4 lightweight sub-quadrant ground colliders (NE, NW, SE, SW) per pixelated floor, removing any
//    quadrant's collider the instant its surviving solid pixels drop below 20%.
// 4) Clipped upperMacroMesh state & kinematicPositionBased Rapier upper body transform.

export const SHARED_VOXEL_BUDGET = 1800;
export const MAX_ACTIVE_FLOORS_PER_BUILDING = 2;

export const FLOOR_GRID_X = 8;
export const FLOOR_GRID_Y = 3;
export const FLOOR_GRID_Z = 8;
export const FLOOR_VOXEL_COUNT = FLOOR_GRID_X * FLOOR_GRID_Y * FLOOR_GRID_Z; // 192

export const PILLAR_GRID_X = 3;
export const PILLAR_GRID_Y = 6;
export const PILLAR_GRID_Z = 3;
export const PILLAR_VOXEL_COUNT = PILLAR_GRID_X * PILLAR_GRID_Y * PILLAR_GRID_Z; // 54

export const PALACE_PILLAR_COUNT = 12;
export const PALACE_CHANDELIER_COUNT = 4;
export const PALACE_DOME_COLLAPSE_PILLAR_THRESHOLD = 4; // collapses when <= 4 intact (or >= 8 destroyed)
export const PALACE_DOME_WARNING_SEC = 3.0;
export const PALACE_DOME_PEAK_Y = 92;

export type QuadrantKey = 'NE' | 'NW' | 'SE' | 'SW';

export interface QuadrantColliderState {
  NE: boolean;
  NW: boolean;
  SE: boolean;
  SW: boolean;
}

export interface LazyFloorState {
  floorIndex: number;
  // 0 = empty/destroyed, 1..255 = remaining voxel HP (steel corners start higher)
  hpGrid: Uint8Array;
  initialSolidCount: number;
  initialQuadrantSolid: Record<QuadrantKey, number>;
  survivingSolidCount: number;
  survivingQuadrantSolid: Record<QuadrantKey, number>;
  quadrantsActive: QuadrantColliderState;
}

export interface UnifiedBuildingState {
  id: string;
  centerX: number;
  centerZ: number;
  width: number;
  depth: number;
  totalFloors: number;
  floorHeight: number;
  lowestIntactFloor: number;
  activeFloors: Map<number, LazyFloorState>;
  upperDropY: number;
  upperVelY: number;
  upperTiltX: number;
  upperTiltZ: number;
  upperVelTiltX: number;
  upperVelTiltZ: number;
  collapsing: boolean;
  collapsed: boolean;
}

export interface PalacePillarState {
  index: number;
  x: number;
  z: number;
  hpGrid: Uint8Array | null; // lazily allocated only when struck
  survivingVoxels: number;
  collapsed: boolean;
}

export interface ChandelierState {
  index: number;
  x: number;
  y: number;
  z: number;
  vy: number;
  dropped: boolean;
  landed: boolean;
}

export interface PalaceState {
  pillars: PalacePillarState[];
  chandeliers: ChandelierState[];
  warningTimerSec: number;
  domeCollapsing: boolean;
  domeCollapsed: boolean;
  domeDropY: number;
  domeVelY: number;
}

function floorIdx(x: number, y: number, z: number): number {
  return x + FLOOR_GRID_X * (z + FLOOR_GRID_Z * y);
}

function getQuadrant(x: number, z: number): QuadrantKey {
  const east = x >= FLOOR_GRID_X * 0.5;
  const north = z >= FLOOR_GRID_Z * 0.5;
  if (north && east) return 'NE';
  if (north && !east) return 'NW';
  if (!north && east) return 'SE';
  return 'SW';
}

function isCornerSteelPillar(x: number, z: number): boolean {
  return (x === 0 || x === FLOOR_GRID_X - 1) && (z === 0 || z === FLOOR_GRID_Z - 1);
}

function isPerimeterVoxel(x: number, z: number): boolean {
  return x === 0 || x === FLOOR_GRID_X - 1 || z === 0 || z === FLOOR_GRID_Z - 1;
}

export function allocateLazyFloor(floorIndex: number): LazyFloorState {
  const hpGrid = new Uint8Array(FLOOR_VOXEL_COUNT);
  let initialSolid = 0;
  const initialQuad: Record<QuadrantKey, number> = { NE: 0, NW: 0, SE: 0, SW: 0 };

  for (let y = 0; y < FLOOR_GRID_Y; y++) {
    for (let z = 0; z < FLOOR_GRID_Z; z++) {
      for (let x = 0; x < FLOOR_GRID_X; x++) {
        if (!isPerimeterVoxel(x, z)) continue; // hollow interior
        const hp = isCornerSteelPillar(x, z) ? 180 : 55;
        hpGrid[floorIdx(x, y, z)] = hp;
        initialSolid++;
        initialQuad[getQuadrant(x, z)]++;
      }
    }
  }

  return {
    floorIndex,
    hpGrid,
    initialSolidCount: initialSolid,
    initialQuadrantSolid: initialQuad,
    survivingSolidCount: initialSolid,
    survivingQuadrantSolid: { ...initialQuad },
    quadrantsActive: { NE: true, NW: true, SE: true, SW: true },
  };
}

export function updateFloorQuadrantColliders(floor: LazyFloorState): void {
  const keys: QuadrantKey[] = ['NE', 'NW', 'SE', 'SW'];
  for (const k of keys) {
    const init = Math.max(1, floor.initialQuadrantSolid[k]);
    const frac = floor.survivingQuadrantSolid[k] / init;
    floor.quadrantsActive[k] = frac >= 0.2;
  }
}

export function allocatePalacePillarGrid(): Uint8Array {
  const arr = new Uint8Array(PILLAR_VOXEL_COUNT);
  arr.fill(60);
  return arr;
}

export class UnifiedDestructionEngine {
  public readonly buildings = new Map<string, UnifiedBuildingState>();
  public readonly palace: PalaceState;
  private activeVoxelCount = 0;

  constructor(pillarPositions?: Array<{ x: number; z: number }>) {
    const pillars: PalacePillarState[] = [];
    for (let i = 0; i < PALACE_PILLAR_COUNT; i++) {
      const ang = (i / PALACE_PILLAR_COUNT) * Math.PI * 2;
      const p = pillarPositions?.[i] ?? { x: Math.cos(ang) * 48, z: Math.sin(ang) * 48 };
      pillars.push({
        index: i,
        x: p.x,
        z: p.z,
        hpGrid: null,
        survivingVoxels: PILLAR_VOXEL_COUNT,
        collapsed: false,
      });
    }

    const chandeliers: ChandelierState[] = [0, 1, 2, 3].map((i) => {
      const ang = (i / 4) * Math.PI * 2 + Math.PI * 0.25;
      return {
        index: i,
        x: Math.cos(ang) * 28,
        y: 34,
        z: Math.sin(ang) * 28,
        vy: 0,
        dropped: false,
        landed: false,
      };
    });

    this.palace = {
      pillars,
      chandeliers,
      warningTimerSec: 0,
      domeCollapsing: false,
      domeCollapsed: false,
      domeDropY: 0,
      domeVelY: 0,
    };
  }

  public registerBuilding(spec: {
    id: string;
    centerX: number;
    centerZ: number;
    width: number;
    depth: number;
    totalFloors: number;
    floorHeight?: number;
  }): UnifiedBuildingState {
    const b: UnifiedBuildingState = {
      id: spec.id,
      centerX: spec.centerX,
      centerZ: spec.centerZ,
      width: spec.width,
      depth: spec.depth,
      totalFloors: Math.max(2, spec.totalFloors),
      floorHeight: spec.floorHeight ?? 4.2,
      lowestIntactFloor: 0,
      activeFloors: new Map(),
      upperDropY: 0,
      upperVelY: 0,
      upperTiltX: 0,
      upperTiltZ: 0,
      upperVelTiltX: 0,
      upperVelTiltZ: 0,
      collapsing: false,
      collapsed: false,
    };
    this.buildings.set(b.id, b);
    return b;
  }

  public getAllocatedVoxelBudget(): number {
    return this.activeVoxelCount;
  }

  public damageBuildingAt(
    buildingId: string,
    worldX: number,
    worldY: number,
    worldZ: number,
    radius: number,
    damage: number
  ): { destroyedVoxels: number; newlyDisabledQuadrants: QuadrantKey[]; triggeredCollapse: boolean } {
    const b = this.buildings.get(buildingId);
    if (!b || b.collapsed) {
      return { destroyedVoxels: 0, newlyDisabledQuadrants: [], triggeredCollapse: false };
    }

    const floorIndex = Math.max(
      0,
      Math.min(b.totalFloors - 1, Math.floor(Math.max(0, worldY) / b.floorHeight))
    );

    let floor = b.activeFloors.get(floorIndex);
    if (!floor) {
      // Enforce max 2 active pixelated floors per building + shared 1800-voxel budget
      if (b.activeFloors.size >= MAX_ACTIVE_FLOORS_PER_BUILDING) {
        const oldestKey = b.activeFloors.keys().next().value as number | undefined;
        if (oldestKey !== undefined) {
          const evicted = b.activeFloors.get(oldestKey);
          if (evicted) this.activeVoxelCount = Math.max(0, this.activeVoxelCount - evicted.survivingSolidCount);
          b.activeFloors.delete(oldestKey);
        }
      }
      const needed = 84; // perimeter hollow floor voxels (28 * 3)
      if (this.activeVoxelCount + needed > SHARED_VOXEL_BUDGET) {
        return { destroyedVoxels: 0, newlyDisabledQuadrants: [], triggeredCollapse: false };
      }
      floor = allocateLazyFloor(floorIndex);
      b.activeFloors.set(floorIndex, floor);
      this.activeVoxelCount += floor.survivingSolidCount;
      b.lowestIntactFloor = Math.max(b.lowestIntactFloor, floorIndex + 1);
    }

    const beforeQuad = { ...floor.quadrantsActive };
    const halfW = b.width * 0.5;
    const halfD = b.depth * 0.5;
    const cellW = b.width / FLOOR_GRID_X;
    const cellH = b.floorHeight / FLOOR_GRID_Y;
    const cellD = b.depth / FLOOR_GRID_Z;
    let destroyed = 0;

    for (let vy = 0; vy < FLOOR_GRID_Y; vy++) {
      const cy = floorIndex * b.floorHeight + (vy + 0.5) * cellH;
      for (let vz = 0; vz < FLOOR_GRID_Z; vz++) {
        const cz = b.centerZ - halfD + (vz + 0.5) * cellD;
        for (let vx = 0; vx < FLOOR_GRID_X; vx++) {
          const idx = floorIdx(vx, vy, vz);
          const curHp = floor.hpGrid[idx];
          if (curHp === 0) continue;
          const cx = b.centerX - halfW + (vx + 0.5) * cellW;
          const dist = Math.hypot(cx - worldX, cy - worldY, cz - worldZ);
          if (dist > radius + Math.max(cellW, cellD) * 0.45) continue;
          const falloff = Math.max(0.25, 1.0 - dist / (radius + 2.0));
          const nextHp = Math.max(0, Math.round(curHp - damage * falloff));
          floor.hpGrid[idx] = nextHp;
          if (nextHp === 0) {
            destroyed++;
            floor.survivingSolidCount--;
            floor.survivingQuadrantSolid[getQuadrant(vx, vz)]--;
            this.activeVoxelCount = Math.max(0, this.activeVoxelCount - 1);
          }
        }
      }
    }

    updateFloorQuadrantColliders(floor);
    const newlyDisabledQuadrants: QuadrantKey[] = [];
    (['NE', 'NW', 'SE', 'SW'] as QuadrantKey[]).forEach((k) => {
      if (beforeQuad[k] && !floor!.quadrantsActive[k]) newlyDisabledQuadrants.push(k);
    });

    // Asymmetric tilt / collapse when surviving solid pixels drop below 45% or >= 2 quadrants fail
    const disabledCount = (['NE', 'NW', 'SE', 'SW'] as QuadrantKey[]).filter(
      (k) => !floor!.quadrantsActive[k]
    ).length;
    let triggeredCollapse = false;
    if (!b.collapsing && (floor.survivingSolidCount / Math.max(1, floor.initialSolidCount) < 0.45 || disabledCount >= 2)) {
      b.collapsing = true;
      const tiltBiasX = (floor.quadrantsActive.NE && floor.quadrantsActive.SE ? 0 : 1) - (floor.quadrantsActive.NW && floor.quadrantsActive.SW ? 0 : 1);
      const tiltBiasZ = (floor.quadrantsActive.NE && floor.quadrantsActive.NW ? 0 : 1) - (floor.quadrantsActive.SE && floor.quadrantsActive.SW ? 0 : 1);
      b.upperVelTiltZ = -tiltBiasX * 0.35;
      b.upperVelTiltX = tiltBiasZ * 0.35;
      triggeredCollapse = true;
    }

    return { destroyedVoxels: destroyed, newlyDisabledQuadrants, triggeredCollapse };
  }

  public damagePalacePillar(
    pillarIndex: number,
    damage: number
  ): { collapsedNow: boolean; chandelierDropped: number | null; warningStarted: boolean } {
    const p = this.palace.pillars[pillarIndex];
    if (!p || p.collapsed) {
      return { collapsedNow: false, chandelierDropped: null, warningStarted: false };
    }
    if (!p.hpGrid) {
      p.hpGrid = allocatePalacePillarGrid();
    }
    let left = 0;
    let hits = 0;
    for (let i = 0; i < p.hpGrid.length; i++) {
      if (p.hpGrid[i] === 0) continue;
      if (hits < 24) {
        p.hpGrid[i] = Math.max(0, p.hpGrid[i] - Math.round(damage));
        hits++;
      }
      if (p.hpGrid[i] > 0) left++;
    }
    p.survivingVoxels = left;

    let collapsedNow = false;
    let chandelierDropped: number | null = null;
    let warningStarted = false;
    if (left <= Math.round(PILLAR_VOXEL_COUNT * 0.25)) {
      p.collapsed = true;
      collapsedNow = true;
      const chIdx = Math.floor(pillarIndex / 3) % PALACE_CHANDELIER_COUNT;
      if (!this.palace.chandeliers[chIdx].dropped) {
        this.palace.chandeliers[chIdx].dropped = true;
        chandelierDropped = chIdx;
      }
      const intact = this.getIntactPalacePillarCount();
      if (intact <= PALACE_DOME_COLLAPSE_PILLAR_THRESHOLD && !this.palace.domeCollapsing && this.palace.warningTimerSec === 0) {
        this.palace.warningTimerSec = PALACE_DOME_WARNING_SEC;
        warningStarted = true;
      }
    }
    return { collapsedNow, chandelierDropped, warningStarted };
  }

  public getIntactPalacePillarCount(): number {
    let n = 0;
    for (let i = 0; i < this.palace.pillars.length; i++) {
      if (!this.palace.pillars[i].collapsed) n++;
    }
    return n;
  }

  public step(dt: number): void {
    const cDt = Math.min(0.05, Math.max(0, dt));

    // Step collapsing buildings (drives clipped upperMacroMesh & kinematicPositionBased Rapier collider)
    for (const b of this.buildings.values()) {
      if (!b.collapsing || b.collapsed) continue;
      b.upperVelY -= 9.81 * 0.92 * cDt;
      b.upperDropY += b.upperVelY * cDt;
      b.upperTiltX = Math.max(-0.55, Math.min(0.55, b.upperTiltX + b.upperVelTiltX * cDt));
      b.upperTiltZ = Math.max(-0.55, Math.min(0.55, b.upperTiltZ + b.upperVelTiltZ * cDt));

      const maxDrop = b.lowestIntactFloor * b.floorHeight;
      if (Math.abs(b.upperDropY) >= maxDrop) {
        b.upperDropY = -maxDrop;
        b.upperVelY = 0;
        b.collapsed = true;
      }
    }

    // Step Palace Chandeliers
    for (const ch of this.palace.chandeliers) {
      if (!ch.dropped || ch.landed) continue;
      ch.vy -= 9.81 * 1.15 * cDt;
      ch.y += ch.vy * cDt;
      if (ch.y <= 1.2) {
        ch.y = 1.2;
        ch.vy = 0;
        ch.landed = true;
      }
    }

    // Step Palace Dome 3.0s warning -> vertical crush
    if (this.palace.warningTimerSec > 0 && !this.palace.domeCollapsing) {
      this.palace.warningTimerSec = Math.max(0, this.palace.warningTimerSec - cDt);
      if (this.palace.warningTimerSec === 0) {
        this.palace.domeCollapsing = true;
      }
    }
    if (this.palace.domeCollapsing && !this.palace.domeCollapsed) {
      this.palace.domeVelY -= 9.81 * 0.78 * cDt;
      this.palace.domeDropY += this.palace.domeVelY * cDt;
      if (Math.abs(this.palace.domeDropY) >= PALACE_DOME_PEAK_Y * 0.58) {
        this.palace.domeDropY = -PALACE_DOME_PEAK_Y * 0.58;
        this.palace.domeVelY = 0;
        this.palace.domeCollapsed = true;
      }
    }
  }
}
