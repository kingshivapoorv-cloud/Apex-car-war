// Pure headless 4-Quadrant Structural Building Destruction state machine
// Models reinforced load-bearing ground-floor supports (NE, NW, SE, SW):
// - Vulcan bullets shatter glass facade panes & chip concrete (low structural wear)
// - Missiles, Railgun blasts & Juggernaut rams severely damage specific quadrants
// - Stage 1 (1-2 adjacent supports destroyed): tremor shake (0.7s) + structural tilt (6°..14°)
// - Stage 2 (total ground-floor failure): directional sideways topple (45°->85°) if tilted >= 4°,
//   or heavy vertical pancake collapse if destroyed evenly!
// Zero Three.js or DOM imports so unit tests run directly via node:test.

export type SupportQuadrant = 'NE' | 'NW' | 'SE' | 'SW';

export type BuildingStructuralStage =
  | 'INTACT'
  | 'SHAKING_TILT'
  | 'TOPPLE_COLLAPSING'
  | 'PANCAKE_COLLAPSING'
  | 'COLLAPSED';

export interface BuildingStructuralState {
  id: string;
  x: number;
  z: number;
  w: number;
  d: number;
  h: number;
  supports: Record<SupportQuadrant, number>; // 0..100 each
  maxSupportHp: number;
  glassIntegrity: number; // 0..1 (shatters from Vulcan bullets!)
  stage: BuildingStructuralStage;
  shakeTimer: number; // 0.7s violent horizontal shudder on Stage 1 trigger
  targetTiltRad: number; // 6°..14° once weak side fails
  currentTiltRad: number; // animated tilt or topple angle (up to ~1.48 rad = 85°)
  tiltDirX: number; // normalized world lean direction X
  tiltDirZ: number; // normalized world lean direction Z
  collapseDropY: number; // vertical pancake drop distance (positive downward)
  collapseProgress: number; // 0..1
  colliderRemoved: boolean;
  debrisSpawned: boolean;
  crushChecked: boolean;
}

export const TREMOR_DURATION_S = 0.7;
export const MAX_COLLAPSE_DEBRIS_POOL = 80;
export const DEBRIS_PER_COLLAPSE_MIN = 16;
export const DEBRIS_PER_COLLAPSE_MAX = 24;
export const TILT_THRESHOLD_DEG = 4.0;
export const TOPPLE_FINAL_RAD = (85 * Math.PI) / 180;
export const GRAVITY_TOPPLE = 1.65;

export function createBuildingStructuralState(
  id: string,
  x: number,
  z: number,
  w: number,
  d: number,
  h: number,
  maxSupportHp = 100
): BuildingStructuralState {
  return {
    id,
    x,
    z,
    w,
    d,
    h,
    supports: { NE: maxSupportHp, NW: maxSupportHp, SE: maxSupportHp, SW: maxSupportHp },
    maxSupportHp,
    glassIntegrity: 1.0,
    stage: 'INTACT',
    shakeTimer: 0,
    targetTiltRad: 0,
    currentTiltRad: 0,
    tiltDirX: 1,
    tiltDirZ: 0,
    collapseDropY: 0,
    collapseProgress: 0,
    colliderRemoved: false,
    debrisSpawned: false,
    crushChecked: false,
  };
}

export function classifySupportQuadrant(
  hitX: number,
  hitZ: number,
  buildingX: number,
  buildingZ: number
): SupportQuadrant {
  const east = hitX >= buildingX;
  const north = hitZ < buildingZ;
  if (north && east) return 'NE';
  if (north && !east) return 'NW';
  if (!north && east) return 'SE';
  return 'SW';
}

// Compute lean vector from remaining intact supports toward the destroyed weak side
function computeWeakSideLean(s: BuildingStructuralState): {
  dirX: number;
  dirZ: number;
  tiltDeg: number;
  destroyedCount: number;
} {
  const hp = s.supports;
  const destroyedCount =
    (hp.NE <= 0 ? 1 : 0) +
    (hp.NW <= 0 ? 1 : 0) +
    (hp.SE <= 0 ? 1 : 0) +
    (hp.SW <= 0 ? 1 : 0);

  // Pull vector points from surviving heavy mass toward missing/weak quadrants
  const wNE = 1 - hp.NE / s.maxSupportHp;
  const wNW = 1 - hp.NW / s.maxSupportHp;
  const wSE = 1 - hp.SE / s.maxSupportHp;
  const wSW = 1 - hp.SW / s.maxSupportHp;

  const vx = (wNE + wSE) - (wNW + wSW);
  const vz = (wSE + wSW) - (wNE + wNW);
  const mag = Math.hypot(vx, vz);

  if (mag < 0.15) {
    return { dirX: 0, dirZ: 0, tiltDeg: 0, destroyedCount };
  }
  const tiltDeg = Math.min(14, Math.max(0, destroyedCount === 1 ? 7.5 : 12.5 * Math.min(1, mag)));
  return {
    dirX: vx / mag,
    dirZ: vz / mag,
    tiltDeg,
    destroyedCount,
  };
}

export type StructuralWeaponKind = 'vulcan' | 'glass' | 'blast' | 'thermal' | 'ram';

export interface StructuralHitResult {
  quadrant: SupportQuadrant;
  enteredTilt: boolean;
  enteredCollapse: boolean;
  collapseKind: 'none' | 'topple' | 'pancake';
  shatteredGlass: boolean;
}

export function applyStructuralDamage(
  s: BuildingStructuralState,
  hitX: number,
  hitZ: number,
  kind: StructuralWeaponKind,
  rawDamage?: number
): StructuralHitResult {
  const quadrant = classifySupportQuadrant(hitX, hitZ, s.x, s.z);
  const result: StructuralHitResult = {
    quadrant,
    enteredTilt: false,
    enteredCollapse: false,
    collapseKind: 'none',
    shatteredGlass: false,
  };

  if (s.stage === 'TOPPLE_COLLAPSING' || s.stage === 'PANCAKE_COLLAPSING' || s.stage === 'COLLAPSED') {
    return result;
  }

  // Vulcan bullets shatter glass facade panels heavily while inflicting minor support wear!
  if (kind === 'vulcan' || kind === 'glass') {
    if (s.glassIntegrity > 0) {
      s.glassIntegrity = Math.max(0, s.glassIntegrity - 0.18);
      result.shatteredGlass = true;
    }
    const wear = rawDamage ?? 5;
    s.supports[quadrant] = Math.max(0, s.supports[quadrant] - wear);
  } else {
    // Heavy missiles, railgun blasts & Juggernaut rams smash load-bearing quadrants!
    const dmg = rawDamage ?? (kind === 'thermal' ? 72 : kind === 'ram' ? 60 : 58);
    s.supports[quadrant] = Math.max(0, s.supports[quadrant] - dmg);
    // Splash bleed to adjacent quadrant on heavy ordnance
    const adj: Record<SupportQuadrant, SupportQuadrant> = {
      NE: 'SE',
      SE: 'NE',
      NW: 'SW',
      SW: 'NW',
    };
    s.supports[adj[quadrant]] = Math.max(0, s.supports[adj[quadrant]] - dmg * 0.28);
    if (s.glassIntegrity > 0) {
      s.glassIntegrity = Math.max(0, s.glassIntegrity - 0.45);
      result.shatteredGlass = true;
    }
  }

  const prevStage = s.stage;
  const lean = computeWeakSideLean(s);
  const totalHp = s.supports.NE + s.supports.NW + s.supports.SE + s.supports.SW;

  // Stage 2: Total ground-floor failure
  if (totalHp <= 0 || lean.destroyedCount >= 3) {
    const tiltDeg = Math.max((s.currentTiltRad * 180) / Math.PI, (s.targetTiltRad * 180) / Math.PI);
    s.colliderRemoved = true;
    if (tiltDeg >= TILT_THRESHOLD_DEG && Math.hypot(s.tiltDirX, s.tiltDirZ) > 0.1) {
      s.stage = 'TOPPLE_COLLAPSING';
      result.collapseKind = 'topple';
    } else if (lean.tiltDeg >= TILT_THRESHOLD_DEG && Math.hypot(lean.dirX, lean.dirZ) > 0.1) {
      s.tiltDirX = lean.dirX;
      s.tiltDirZ = lean.dirZ;
      s.stage = 'TOPPLE_COLLAPSING';
      result.collapseKind = 'topple';
    } else {
      s.stage = 'PANCAKE_COLLAPSING';
      result.collapseKind = 'pancake';
    }
    result.enteredCollapse = true;
    return result;
  }

  // Stage 1: Partial damage (1 or 2 adjacent supports destroyed -> shake & tilt!)
  if (lean.destroyedCount >= 1 && lean.tiltDeg >= TILT_THRESHOLD_DEG) {
    s.tiltDirX = lean.dirX;
    s.tiltDirZ = lean.dirZ;
    s.targetTiltRad = (lean.tiltDeg * Math.PI) / 180;
    if (prevStage === 'INTACT') {
      s.stage = 'SHAKING_TILT';
      s.shakeTimer = TREMOR_DURATION_S;
      result.enteredTilt = true;
    }
  }

  return result;
}

export function stepBuildingStructuralState(
  s: BuildingStructuralState,
  dt: number
): { shakeOffsetX: number; shakeOffsetZ: number; justFinishedCollapse: boolean } {
  let shakeOffsetX = 0;
  let shakeOffsetZ = 0;
  let justFinishedCollapse = false;

  if (s.shakeTimer > 0) {
    s.shakeTimer = Math.max(0, s.shakeTimer - dt);
    const amp = 0.55 * (s.shakeTimer / TREMOR_DURATION_S);
    shakeOffsetX = Math.sin(s.shakeTimer * 48) * amp;
    shakeOffsetZ = Math.cos(s.shakeTimer * 42) * amp * 0.8;
  }

  if (s.stage === 'SHAKING_TILT') {
    const rate = 1 - Math.exp(-3.4 * dt);
    s.currentTiltRad += (s.targetTiltRad - s.currentTiltRad) * rate;
  } else if (s.stage === 'TOPPLE_COLLAPSING') {
    s.collapseProgress = Math.min(1, s.collapseProgress + dt * 0.42);
    // Gravity-accelerated angular topple past 45° -> 85°!
    const accel = 0.35 + GRAVITY_TOPPLE * s.collapseProgress * s.collapseProgress;
    s.currentTiltRad = Math.min(TOPPLE_FINAL_RAD, s.currentTiltRad + accel * dt * 1.15);
    if (s.currentTiltRad >= TOPPLE_FINAL_RAD - 0.01) {
      s.stage = 'COLLAPSED';
      s.collapseProgress = 1;
      justFinishedCollapse = true;
    }
  } else if (s.stage === 'PANCAKE_COLLAPSING') {
    s.collapseProgress = Math.min(1, s.collapseProgress + dt * 0.52);
    const eased = s.collapseProgress * s.collapseProgress;
    s.collapseDropY = eased * Math.max(4, s.h - 2.6);
    if (s.collapseProgress >= 1) {
      s.stage = 'COLLAPSED';
      justFinishedCollapse = true;
    }
  }

  return { shakeOffsetX, shakeOffsetZ, justFinishedCollapse };
}
