// Pure single-source-of-truth Camera Trauma & Hard-Cut Preset system.
// Shared identically by Live Gameplay Chase Cam and Entry Cinematic Director.
// ZERO idle/continuous shake or wobble: trauma stays strictly 0.0 until a real
// weapon blast, monument crack/rupture, collision, or heavy landing occurs.

export type CameraCutPresetId =
  | 'WIDE_ESTABLISHING'
  | 'LOW_ASPHALT_SPEED'
  | 'MACRO_WEAPON_CLOSEUP'
  | 'WHEEL_DRIFT_CLOSEUP'
  | 'LOW_BELLY_PASS'
  | 'WIDE_ACTION_TRACK';

export interface CameraCutPreset {
  id: CameraCutPresetId;
  defaultFov: number;
  maxPosShake: number;
  maxRotShake: number;
}

export const CAMERA_CUT_PRESETS: Record<CameraCutPresetId, CameraCutPreset> = {
  WIDE_ESTABLISHING: {
    id: 'WIDE_ESTABLISHING',
    defaultFov: 50,
    maxPosShake: 0.42,
    maxRotShake: 0.018,
  },
  LOW_ASPHALT_SPEED: {
    id: 'LOW_ASPHALT_SPEED',
    defaultFov: 74,
    maxPosShake: 0.56,
    maxRotShake: 0.025,
  },
  MACRO_WEAPON_CLOSEUP: {
    id: 'MACRO_WEAPON_CLOSEUP',
    defaultFov: 34,
    maxPosShake: 0.14,
    maxRotShake: 0.012,
  },
  WHEEL_DRIFT_CLOSEUP: {
    id: 'WHEEL_DRIFT_CLOSEUP',
    defaultFov: 42,
    maxPosShake: 0.22,
    maxRotShake: 0.014,
  },
  LOW_BELLY_PASS: {
    id: 'LOW_BELLY_PASS',
    defaultFov: 62,
    maxPosShake: 0.34,
    maxRotShake: 0.018,
  },
  WIDE_ACTION_TRACK: {
    id: 'WIDE_ACTION_TRACK',
    defaultFov: 54,
    maxPosShake: 0.48,
    maxRotShake: 0.022,
  },
};

export interface CameraTraumaState {
  trauma: number; // Strictly 0.0 .. 1.0
  seedTime: number;
}

export const TRAUMA_DECAY_PER_SEC = 4.2;

export function createCameraTraumaState(): CameraTraumaState {
  return { trauma: 0.0, seedTime: 0.0 };
}

export function addImpactTrauma(state: CameraTraumaState, amount: number): number {
  if (!Number.isFinite(amount) || amount <= 0) return state.trauma;
  state.trauma = Math.min(1.0, state.trauma + amount);
  return state.trauma;
}

export function stepCameraTrauma(state: CameraTraumaState, dt: number): number {
  const safeDt = Number.isFinite(dt) && dt > 0 ? Math.min(dt, 0.1) : 0;
  state.trauma = Math.max(0.0, state.trauma - safeDt * TRAUMA_DECAY_PER_SEC);
  if (state.trauma > 0.0) {
    state.seedTime += safeDt;
  }
  return state.trauma * state.trauma;
}

export function resetCameraTrauma(state: CameraTraumaState): void {
  state.trauma = 0.0;
  state.seedTime = 0.0;
}

export interface TraumaOffset {
  ox: number;
  oy: number;
  oz: number;
  roll: number;
}

// Writes deterministic high-frequency impact vibration into `out` (zero allocations in useFrame).
// When trauma === 0.0, EVERY offset is strictly 0.0 (zero camera wobble/float).
export function sampleTraumaOffset(
  state: CameraTraumaState,
  preset: CameraCutPreset,
  out: TraumaOffset
): TraumaOffset {
  const shake = state.trauma * state.trauma;
  if (shake <= 1e-6) {
    out.ox = 0;
    out.oy = 0;
    out.oz = 0;
    out.roll = 0;
    return out;
  }
  const t = state.seedTime;
  const amp = shake * preset.maxPosShake;
  out.ox = Math.sin(t * 73.1) * amp;
  out.oy = Math.cos(t * 89.3 + 1.1) * amp * 0.85;
  out.oz = Math.sin(t * 61.7 + 2.4) * amp * 0.45;
  out.roll = Math.sin(t * 97.4 + 0.7) * shake * preset.maxRotShake;
  return out;
}
