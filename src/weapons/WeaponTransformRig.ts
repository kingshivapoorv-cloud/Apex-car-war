// Clean 2-Phase 4-Way Weapon Transform State Machine:
// RETRACTING (0.28s) -> DEPLOYING (0.34s) -> ACTIVE
// Includes ordered 48-part InstancedMesh cuboid railgun bloom interpolation
// (vulcanPose -> midBloomPose -> cuboidRailgunPose with staggered wave timing).

export type WeaponModeId = 'vulcan' | 'missile' | 'laser' | 'shock';
export type WeaponTransformPhase = 'ACTIVE' | 'RETRACTING' | 'DEPLOYING';

export const WEAPON_RETRACT_DURATION_S = 0.28;
export const WEAPON_DEPLOY_DURATION_S = 0.34;
export const RAILGUN_BLOOM_PART_COUNT = 48;

export interface WeaponTransformState {
  currentWeapon: WeaponModeId;
  targetWeapon: WeaponModeId;
  phase: WeaponTransformPhase;
  phaseElapsedS: number;
  retractProgress: number; // 0 = deployed, 1 = fully stowed
  deployProgress: number; // 0 = stowed, 1 = fully deployed
  railgunBloom: number; // 0 = vulcanPose, 0.5 = midBloomPose, 1 = cuboidRailgunPose
}

export function createWeaponTransformState(initial: WeaponModeId = 'vulcan'): WeaponTransformState {
  return {
    currentWeapon: initial,
    targetWeapon: initial,
    phase: 'ACTIVE',
    phaseElapsedS: 0,
    retractProgress: 0,
    deployProgress: 1,
    railgunBloom: initial === 'laser' ? 1 : 0,
  };
}

export function requestWeaponSwitch(state: WeaponTransformState, next: WeaponModeId): void {
  if (next === state.targetWeapon && state.phase !== 'RETRACTING') return;
  if (next === state.currentWeapon && state.phase === 'ACTIVE') return;
  state.targetWeapon = next;
  state.phase = 'RETRACTING';
  state.phaseElapsedS = 0;
}

function smoothstep01(u: number): number {
  const c = Math.max(0, Math.min(1, u));
  return c * c * (3 - 2 * c);
}

export function stepWeaponTransformState(state: WeaponTransformState, dt: number): WeaponTransformState {
  const cDt = Math.max(0, Math.min(0.05, dt));
  if (state.phase === 'ACTIVE') {
    state.retractProgress = 0;
    state.deployProgress = 1;
    state.railgunBloom = state.currentWeapon === 'laser' ? 1 : 0;
    return state;
  }

  state.phaseElapsedS += cDt;

  if (state.phase === 'RETRACTING') {
    const u = Math.min(1, state.phaseElapsedS / WEAPON_RETRACT_DURATION_S);
    state.retractProgress = smoothstep01(u);
    state.deployProgress = 1 - state.retractProgress;
    if (state.currentWeapon === 'laser') {
      state.railgunBloom = 1 - state.retractProgress;
    }
    if (u >= 1) {
      state.currentWeapon = state.targetWeapon;
      state.phase = 'DEPLOYING';
      state.phaseElapsedS = 0;
      state.retractProgress = 1;
      state.deployProgress = 0;
    }
  } else if (state.phase === 'DEPLOYING') {
    const u = Math.min(1, state.phaseElapsedS / WEAPON_DEPLOY_DURATION_S);
    state.deployProgress = smoothstep01(u);
    state.retractProgress = 1 - state.deployProgress;
    if (state.currentWeapon === 'laser') {
      state.railgunBloom = state.deployProgress;
    } else {
      state.railgunBloom = 0;
    }
    if (u >= 1) {
      state.phase = 'ACTIVE';
      state.phaseElapsedS = 0;
      state.retractProgress = 0;
      state.deployProgress = 1;
      state.railgunBloom = state.currentWeapon === 'laser' ? 1 : 0;
    }
  }

  return state;
}

export interface BloomPartPose {
  x: number;
  y: number;
  z: number;
  scaleX: number;
  scaleY: number;
  scaleZ: number;
}

// Staggered wave pose for each of the 48 ordered cuboid railgun parts
export function sampleRailgunBloomPartPose(partIndex: number, globalBloom01: number): BloomPartPose {
  const row = Math.floor(partIndex / 4); // 0..11 along barrel length
  const quad = partIndex % 4; // 0..3 top-left, top-right, bottom-left, bottom-right
  const sx = quad === 0 || quad === 2 ? -1 : 1;
  const sy = quad === 0 || quad === 1 ? 1 : -1;

  // Ordered staggered wave from breech (row 0) to muzzle (row 11)
  const delay = (row / 11) * 0.36;
  const localU = Math.max(0, Math.min(1, (globalBloom01 - delay) / (1 - delay)));
  const e = smoothstep01(localU);

  // Mid-bloom expands dramatically outward before snapping into sleek cuboid railgun rails
  const midBurst = Math.sin(e * Math.PI) * 0.14;

  const x = sx * (0.045 + e * 0.135 + midBurst);
  const y = sy * (0.035 + e * 0.085 + midBurst * 0.7);
  const z = -0.18 + row * (0.068 + e * 0.045);

  const scaleX = 0.06 + e * 0.055;
  const scaleY = 0.045 + e * 0.04;
  const scaleZ = 0.075 + e * 0.09;

  return { x, y, z, scaleX, scaleY, scaleZ };
}
