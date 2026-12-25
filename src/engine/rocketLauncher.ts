// Pure headless 6-Rocket Launcher + 4-Part Articulated Robotic Reload Arm state machine
// Shared Single-Source-of-Truth between Live Gameplay Slot 3 AND Act 3 Cinematic!
// Zero Three.js or DOM imports so unit tests run directly via node:test.

export const ROCKET_TUBE_COUNT = 6;
export const ROCKET_SALVO_SIZE = 2; // Fires 2 rockets simultaneously per trigger pull (3 salvos = 6 rockets)
export const ROCKET_RELOAD_CYCLE_S = 0.8; // 0.8s per pair across 3 cycles = 2.4s total reload!
export const ROCKET_RELOAD_TOTAL_S = ROCKET_RELOAD_CYCLE_S * 3; // 2.4s
export const ROCKET_SALVO_COOLDOWN_S = 0.52;
export const ROCKET_EXTREME_RECOIL_PITCH = -0.145; // nose pitches sharply up on blast!
export const ROCKET_EXTREME_REAR_SQUAT = -0.24; // rear suspension slams deeply toward asphalt!
export const ROCKET_LAUNCH_TRAUMA = 0.65;
export const ROCKET_LAUNCH_HAPTIC_MS = 75;
export const ROCKET_RELOAD_CLUNK_HAPTIC_MS = 25;

// Tube layout inside armored 6-tube rack:
// Pair 0 (Top): Tubes 0 & 1 | Pair 1 (Mid): Tubes 2 & 3 | Pair 2 (Bot): Tubes 4 & 5
export const ROCKET_TUBE_LOCAL_OFFSETS: ReadonlyArray<readonly [number, number, number]> = [
  [-0.19, 0.16, 0.34], // 0 Top-Left
  [0.19, 0.16, 0.34],  // 1 Top-Right
  [-0.19, 0.0, 0.34],  // 2 Mid-Left
  [0.19, 0.0, 0.34],   // 3 Mid-Right
  [-0.19, -0.16, 0.34],// 4 Bot-Left
  [0.19, -0.16, 0.34], // 5 Bot-Right
];

export interface RocketLauncherState {
  tubesLoaded: [boolean, boolean, boolean, boolean, boolean, boolean];
  ammo: number;
  salvoCooldown: number;
  reloading: boolean;
  reloadElapsed: number; // 0..2.4s
  activeReloadPair: number; // -1 none, 0 top, 1 mid, 2 bot
  lastClunkPair: number;
  tubeSmoke: [number, number, number, number, number, number];
}

export function createRocketLauncherState(): RocketLauncherState {
  return {
    tubesLoaded: [true, true, true, true, true, true],
    ammo: 6,
    salvoCooldown: 0,
    reloading: false,
    reloadElapsed: 0,
    activeReloadPair: -1,
    lastClunkPair: -1,
    tubeSmoke: [0, 0, 0, 0, 0, 0],
  };
}

export const ROCKET_OVERDRIVE_HOLD_S = 0.55;
export const ROCKET_OVERDRIVE_STAGGER_S = 0.025; // 25 ms per rocket across all 6 tubes!
export const ROCKET_OVERDRIVE_TRAUMA = 0.95;

export function computeOverdriveLaunchSchedule(tubeIndices: number[]): Array<{ tube: number; delayS: number }> {
  return tubeIndices.map((tube, idx) => ({ tube, delayS: idx * ROCKET_OVERDRIVE_STAGGER_S }));
}

export function fireAllSixRockets(state: RocketLauncherState): {
  fired: boolean;
  tubes: number[];
  triggeredReload: boolean;
} {
  if (state.reloading || state.ammo <= 0) {
    return { fired: false, tubes: [], triggeredReload: false };
  }
  const firedTubes: number[] = [];
  for (let i = 0; i < ROCKET_TUBE_COUNT; i++) {
    if (state.tubesLoaded[i]) {
      state.tubesLoaded[i] = false;
      state.tubeSmoke[i] = 1.0;
      firedTubes.push(i);
    }
  }
  if (firedTubes.length === 0) return { fired: false, tubes: [], triggeredReload: false };
  state.ammo = 0;
  state.salvoCooldown = ROCKET_SALVO_COOLDOWN_S;
  state.reloading = true;
  state.reloadElapsed = 0;
  state.activeReloadPair = 0;
  state.lastClunkPair = -1;
  return { fired: true, tubes: firedTubes, triggeredReload: true };
}

export function fireRocketSalvo(state: RocketLauncherState): {
  fired: boolean;
  tubes: number[];
  pairIndex: number;
  triggeredReload: boolean;
} {
  if (state.reloading || state.salvoCooldown > 0 || state.ammo <= 0) {
    return { fired: false, tubes: [], pairIndex: -1, triggeredReload: false };
  }
  // Fire next loaded pair in strict order: Top (0,1) -> Mid (2,3) -> Bot (4,5)
  let pairIndex = -1;
  for (let p = 0; p < 3; p++) {
    if (state.tubesLoaded[p * 2] || state.tubesLoaded[p * 2 + 1]) {
      pairIndex = p;
      break;
    }
  }
  if (pairIndex < 0) return { fired: false, tubes: [], pairIndex: -1, triggeredReload: false };

  const firedTubes: number[] = [];
  for (const idx of [pairIndex * 2, pairIndex * 2 + 1]) {
    if (state.tubesLoaded[idx]) {
      state.tubesLoaded[idx] = false;
      state.tubeSmoke[idx] = 1.0;
      state.ammo = Math.max(0, state.ammo - 1);
      firedTubes.push(idx);
    }
  }
  state.salvoCooldown = ROCKET_SALVO_COOLDOWN_S;

  let triggeredReload = false;
  if (state.ammo <= 0) {
    state.reloading = true;
    state.reloadElapsed = 0;
    state.activeReloadPair = 0;
    state.lastClunkPair = -1;
    triggeredReload = true;
  }
  return { fired: true, tubes: firedTubes, pairIndex, triggeredReload };
}

export function stepRocketLauncher(
  state: RocketLauncherState,
  dt: number
): { clunkPairIndex: number; finishedReload: boolean } {
  state.salvoCooldown = Math.max(0, state.salvoCooldown - dt);
  for (let i = 0; i < 6; i++) {
    if (state.tubeSmoke[i] > 0) {
      state.tubeSmoke[i] = Math.max(0, state.tubeSmoke[i] - dt * 0.28);
    }
  }

  let clunkPairIndex = -1;
  let finishedReload = false;

  if (state.reloading) {
    state.reloadElapsed = Math.min(ROCKET_RELOAD_TOTAL_S, state.reloadElapsed + dt);
    const pairIdx = Math.min(2, Math.floor(state.reloadElapsed / ROCKET_RELOAD_CYCLE_S));
    const pairLocalU = (state.reloadElapsed - pairIdx * ROCKET_RELOAD_CYCLE_S) / ROCKET_RELOAD_CYCLE_S;
    state.activeReloadPair = pairIdx;

    // Ram rockets into pair at u >= 0.78 -> CLUNK!
    if (pairLocalU >= 0.78 && state.lastClunkPair < pairIdx) {
      state.lastClunkPair = pairIdx;
      state.tubesLoaded[pairIdx * 2] = true;
      state.tubesLoaded[pairIdx * 2 + 1] = true;
      state.tubeSmoke[pairIdx * 2] = 0;
      state.tubeSmoke[pairIdx * 2 + 1] = 0;
      state.ammo = Math.min(6, state.ammo + 2);
      clunkPairIndex = pairIdx;
    }

    if (state.reloadElapsed >= ROCKET_RELOAD_TOTAL_S) {
      state.tubesLoaded = [true, true, true, true, true, true];
      state.ammo = 6;
      state.reloading = false;
      state.activeReloadPair = -1;
      state.reloadElapsed = 0;
      finishedReload = true;
    }
  }

  return { clunkPairIndex, finishedReload };
}

export interface ReloadArmPose {
  visible: boolean;
  armPitchX: number; // shoulder swing: dipping into mag bay -> lifting behind tube pair
  forearmPitchX: number; // elbow angle
  ramOffsetZ: number; // pushes twin fresh rockets forward straight into tubes
  holdingRockets: boolean;
  pairIndex: number;
  targetTubeY: number;
}

export function sampleReloadArmPose(reloading: boolean, reloadElapsedS: number): ReloadArmPose {
  if (!reloading) {
    return {
      visible: false,
      armPitchX: 1.15,
      forearmPitchX: -1.4,
      ramOffsetZ: -0.35,
      holdingRockets: false,
      pairIndex: -1,
      targetTubeY: 0,
    };
  }
  const t = Math.max(0, Math.min(ROCKET_RELOAD_TOTAL_S, reloadElapsedS));
  const pairIndex = Math.min(2, Math.floor(t / ROCKET_RELOAD_CYCLE_S));
  const u = (t - pairIndex * ROCKET_RELOAD_CYCLE_S) / ROCKET_RELOAD_CYCLE_S;
  const pairY = pairIndex === 0 ? 0.16 : pairIndex === 1 ? 0.0 : -0.16;

  // 0.00..0.30: Dip into glowing ammo magazine bay & grip 2 crimson rockets
  // 0.30..0.62: Lift behind exact empty tube pair
  // 0.62..0.84: Ram forward straight into hollow tubes until nosecones pop out front!
  // 0.84..1.00: Retract claw ready for next pair
  let armPitchX = 0;
  let forearmPitchX = 0;
  let ramOffsetZ = -0.32;
  let holdingRockets = false;

  if (u < 0.3) {
    const k = u / 0.3;
    const e = k * k * (3 - 2 * k);
    armPitchX = 0.85 * e;
    forearmPitchX = -1.25 * e;
    ramOffsetZ = -0.36;
    holdingRockets = u > 0.16;
  } else if (u < 0.62) {
    const k = (u - 0.3) / 0.32;
    const e = k * k * (3 - 2 * k);
    armPitchX = 0.85 * (1 - e) - pairIndex * 0.14 * e;
    forearmPitchX = -1.25 * (1 - e) + 0.15 * e;
    ramOffsetZ = -0.36 + 0.08 * e;
    holdingRockets = true;
  } else if (u < 0.84) {
    const k = (u - 0.62) / 0.22;
    const e = k * k * (3 - 2 * k);
    armPitchX = -pairIndex * 0.14;
    forearmPitchX = 0.15 * (1 - e);
    ramOffsetZ = -0.28 + 0.48 * e; // rams forward into tubes!
    holdingRockets = u < 0.78;
  } else {
    const k = (u - 0.84) / 0.16;
    const e = k * k * (3 - 2 * k);
    armPitchX = -pairIndex * 0.14 * (1 - e);
    forearmPitchX = -0.35 * e;
    ramOffsetZ = 0.2 - 0.56 * e;
    holdingRockets = false;
  }

  return {
    visible: true,
    armPitchX,
    forearmPitchX,
    ramOffsetZ,
    holdingRockets,
    pairIndex,
    targetTubeY: pairY,
  };
}
