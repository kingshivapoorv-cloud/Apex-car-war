// Pure, headless Sprint 2 Destruction, Weapon Balance & Ring-Buffer Pool Logic
// Zero browser/Three.js dependencies so all rules are unit-testable via tsx --test.

export const MAX_DAMAGED_BUILDINGS = 6;
export const MAX_DEBRIS_BODIES = 24;
export const MAX_ACTIVE_PATROLS = 5;
export const SHOCK_CHAIN_RADIUS = 16;
export const SHOCK_CHAIN_MAX_TARGETS = 2;
export const SHOCK_STUN_SECONDS = 2.2;
export const BLACKOUT_STROBE_SECONDS = 0.6;
export const BLACKOUT_DARK_SECONDS = 8.0;
export const THERMAL_FIRE_SECONDS = 10.0;
export const HITSTOP_SECONDS = 0.065;
export const SLOWMO_SECONDS = 0.45;
export const SLOWMO_SCALE = 0.35;

export const VULCAN_FIRE_INTERVAL = 1 / 14; // 14 rounds per second
export const VULCAN_SPREAD_DEG = 1.2;
export const MISSILE_RELOAD_SECONDS = 0.85;
export const MISSILE_SALVO_COUNT = 2;
export const MISSILE_SOFTLOCK_DEG = 7.0;
export const SHOCK_FIRE_INTERVAL = 0.55;
export const THERMAL_HEAT_RATE = 0.34; // full overheat in ~2.9s continuous hold
export const THERMAL_COOL_RATE = 0.56; // cools rapidly when released
export const ENEMY_LASER_TELEGRAPH_S = 0.75;

export type CarDetachZone =
  | 'FrontBumper'
  | 'Hood'
  | 'LeftDoor'
  | 'RightDoor'
  | 'RearDeck'
  | 'Spoiler';

export type TireCorner = 'FL' | 'FR' | 'RL' | 'RR';

export interface RingPoolState {
  capacity: number;
  cursor: number;
  activeCount: number;
}

export function createRingPoolState(capacity: number): RingPoolState {
  return { capacity: Math.max(1, capacity), cursor: 0, activeCount: 0 };
}

export function allocateRingSlot(state: RingPoolState): number {
  const slot = state.cursor;
  state.cursor = (state.cursor + 1) % state.capacity;
  if (state.activeCount < state.capacity) state.activeCount += 1;
  return slot;
}

export interface HitZoneResult {
  zone: CarDetachZone;
  tireCorner: TireCorner | null;
}

/**
 * Classifies a hit point expressed in the target car's local coordinates
 * (car faces +Z, left = +X, up = +Y, wheels around y = 0..0.65).
 */
export function detectCarHitZone(lx: number, ly: number, lz: number): HitZoneResult {
  let tireCorner: TireCorner | null = null;
  if (ly < 0.72 && Math.abs(lx) > 0.42 && Math.abs(lz) > 0.55) {
    if (lz >= 0) tireCorner = lx >= 0 ? 'FL' : 'FR';
    else tireCorner = lx >= 0 ? 'RL' : 'RR';
  }

  let zone: CarDetachZone;
  if (lz > 1.55) {
    zone = 'FrontBumper';
  } else if (lz > 0.42) {
    zone = 'Hood';
  } else if (lz < -1.45 && ly > 0.86) {
    zone = 'Spoiler';
  } else if (lz < -0.7) {
    zone = 'RearDeck';
  } else {
    zone = lx >= 0 ? 'LeftDoor' : 'RightDoor';
  }

  return { zone, tireCorner };
}

export interface ShockCandidate {
  id: number;
  x: number;
  z: number;
  alive: boolean;
}

/**
 * Selects up to SHOCK_CHAIN_MAX_TARGETS (2) nearest alive hostile cars
 * within SHOCK_CHAIN_RADIUS (16 units) of an electrified impact point.
 */
export function findShockChainTargets(
  originX: number,
  originZ: number,
  candidates: ShockCandidate[],
  excludeId: number | null = null,
  radius = SHOCK_CHAIN_RADIUS,
  maxTargets = SHOCK_CHAIN_MAX_TARGETS
): number[] {
  const scored: Array<{ id: number; dist: number }> = [];
  for (let i = 0; i < candidates.length; i++) {
    const c = candidates[i];
    if (!c.alive || (excludeId !== null && c.id === excludeId)) continue;
    const dist = Math.hypot(c.x - originX, c.z - originZ);
    if (dist <= radius) {
      scored.push({ id: c.id, dist });
    }
  }
  scored.sort((a, b) => a.dist - b.dist);
  return scored.slice(0, maxTargets).map((s) => s.id);
}

/**
 * Computes which facade face of an axis-aligned building box was struck so
 * shattered-glass decals, blast craters, scorch marks & climbing fires align flush.
 */
export function computeBuildingFaceNormal(
  hitX: number,
  hitZ: number,
  centerX: number,
  centerZ: number,
  halfW: number,
  halfD: number
): { nx: number; nz: number; faceX: number; faceZ: number; faceWidth: number; rotY: number } {
  const dx = (hitX - centerX) / Math.max(0.5, halfW);
  const dz = (hitZ - centerZ) / Math.max(0.5, halfD);
  if (Math.abs(dx) >= Math.abs(dz)) {
    const sign = dx >= 0 ? 1 : -1;
    return {
      nx: sign,
      nz: 0,
      faceX: centerX + sign * (halfW + 0.14),
      faceZ: hitZ,
      faceWidth: halfD * 2,
      rotY: sign > 0 ? Math.PI * 0.5 : -Math.PI * 0.5,
    };
  }
  const sign = dz >= 0 ? 1 : -1;
  return {
    nx: 0,
    nz: sign,
    faceX: hitX,
    faceZ: centerZ + sign * (halfD + 0.14),
    faceWidth: halfW * 2,
    rotY: sign > 0 ? 0 : Math.PI,
  };
}

export function stepThermalHeat(
  currentHeat: number,
  overheated: boolean,
  firing: boolean,
  dt: number
): { heat: number; overheated: boolean; canFire: boolean } {
  if (firing && !overheated) {
    const next = Math.min(1, currentHeat + THERMAL_HEAT_RATE * dt);
    const hitLimit = next >= 1;
    return { heat: next, overheated: hitLimit, canFire: !hitLimit };
  }
  const next = Math.max(0, currentHeat - THERMAL_COOL_RATE * dt);
  const stillLocked = overheated && next > 0.25;
  return { heat: next, overheated: stillLocked, canFire: !stillLocked };
}

export function stepHitstopAndSlowmo(
  hitstopTimer: number,
  slowmoTimer: number,
  realDt: number
): { hitstopTimer: number; slowmoTimer: number; timeScale: number } {
  if (hitstopTimer > 0) {
    if (realDt < hitstopTimer) {
      return {
        hitstopTimer: hitstopTimer - realDt,
        slowmoTimer,
        timeScale: 0,
      };
    }
    const rem = realDt - hitstopTimer;
    const nextSlow = Math.max(0, slowmoTimer - rem);
    return {
      hitstopTimer: 0,
      slowmoTimer: nextSlow,
      timeScale: nextSlow > 0 ? SLOWMO_SCALE : 1.0,
    };
  }
  if (slowmoTimer > 0) {
    return {
      hitstopTimer: 0,
      slowmoTimer: Math.max(0, slowmoTimer - realDt),
      timeScale: SLOWMO_SCALE,
    };
  }
  return { hitstopTimer: 0, slowmoTimer: 0, timeScale: 1.0 };
}
