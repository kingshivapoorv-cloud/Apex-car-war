// Pure headless math for the 1.65s Any-Moment Dynamic Portal Deploy Transition.
// Zero Three.js or DOM imports so unit tests run directly via node:test.

export const PORTAL_TRANSITION_DURATION_S = 1.65;
export const PORTAL_SPAWN_DISTANCE = 18.0; // units straight ahead of hero car
export const PORTAL_WIDTH = 7.2;
export const PORTAL_HEIGHT = 4.8;
export const PORTAL_EXIT_SPEED_KMH = 115.0;
export const PORTAL_EXIT_SPEED_MS = PORTAL_EXIT_SPEED_KMH / 3.6; // ~31.94 m/s

export type PortalPhaseId = 'OPENING' | 'ACCELERATING' | 'BREACH_FLASH' | 'EXIT_BURST' | 'COMPLETE';

export interface PortalTransitionSample {
  phase: PortalPhaseId;
  elapsed: number;
  entryPortalScale: number; // 0 -> 1
  exitPortalScale: number; // 1 -> 0 collapse
  carAdvanceDist: number; // distance moved along forward heading toward portal
  carPitchSquatRad: number; // sharp rear squat during full-throttle acceleration
  afterburnerIntensity: number; // 0..1 twin blue-orange exhaust flames
  headlightBoost: number; // 1 -> 2.8 blazing headlights
  fov: number; // 54 -> 84 -> 62
  warpFlashAlpha: number; // 220ms cyan-white breach flash (1.15 -> 1.38)
  warpSpeedLinesAlpha: number; // subtle radial warp streaks
  shouldResetWorld: boolean; // true once when crossing t = 1.15s
  widescreenBarSlide: number; // 0 (closed) -> 1 (off-screen)
  hudRevealAlpha: number; // 0 -> 1
}

function clamp01(x: number): number {
  return Math.max(0, Math.min(1, x));
}

function smoothstep(a: number, b: number, x: number): number {
  const u = clamp01((x - a) / Math.max(1e-5, b - a));
  return u * u * (3 - 2 * u);
}

export function samplePortalTransition(rawElapsed: number): PortalTransitionSample {
  const t = Math.max(0, Math.min(PORTAL_TRANSITION_DURATION_S, rawElapsed));

  let phase: PortalPhaseId = 'OPENING';
  if (t >= PORTAL_TRANSITION_DURATION_S) phase = 'COMPLETE';
  else if (t >= 1.38) phase = 'EXIT_BURST';
  else if (t >= 1.15) phase = 'BREACH_FLASH';
  else if (t >= 0.35) phase = 'ACCELERATING';

  // 0.00 - 0.50: Entry portal tears open from 0 -> 1 with slight elastic snap
  const openU = smoothstep(0.0, 0.38, t);
  const entryPortalScale = t < 0.5 ? openU * (1.0 + Math.sin(openU * Math.PI) * 0.14) : t < 1.38 ? 1.0 : 0.0;

  // 0.35 - 1.15: Full-throttle acceleration straight forward 0 -> 19.5u through portal
  const accelU = clamp01((t - 0.35) / (1.15 - 0.35));
  const carAdvanceDist = accelU * accelU * 19.5;
  const carPitchSquatRad = t >= 0.35 && t < 1.38 ? -0.055 * smoothstep(0.35, 0.55, t) : -0.03 * (1 - smoothstep(1.38, 1.65, t));
  const afterburnerIntensity = t >= 0.32 ? smoothstep(0.32, 0.48, t) * (t > 1.38 ? 1.0 - smoothstep(1.42, 1.65, t) * 0.55 : 1.0) : 0;
  const headlightBoost = 1.0 + 1.8 * smoothstep(0.28, 0.48, t);

  // FOV ramp: 54 -> 84 on portal dive, settle cleanly to 62 on exit burst
  let fov = 54;
  if (t < 1.15) {
    fov = 54 + 30 * smoothstep(0.25, 1.15, t);
  } else if (t < 1.38) {
    fov = 84;
  } else {
    fov = 84 + (62 - 84) * smoothstep(1.38, 1.65, t);
  }

  // 1.15 - 1.38: Crisp 220ms luminous cyan-white dimensional breach flash
  let warpFlashAlpha = 0;
  if (t >= 1.15 && t <= 1.38) {
    const fU = (t - 1.15) / 0.23;
    warpFlashAlpha = fU < 0.28 ? fU / 0.28 : 1.0 - (fU - 0.28) / 0.72;
  }

  // Radial warp speed-lines ramp during acceleration & exit
  const warpSpeedLinesAlpha =
    t < 0.35 ? 0 : t < 1.15 ? smoothstep(0.35, 0.95, t) * 0.85 : t < 1.38 ? 1.0 : (1 - smoothstep(1.38, 1.65, t)) * 0.75;

  // Exit portal shrinks and collapses behind the car during 1.38 -> 1.65
  const exitPortalScale = t >= 1.15 ? Math.max(0, 1.0 - smoothstep(1.4, 1.65, t)) : 0;

  // Slide 2.39:1 bars smoothly off-screen during exit burst
  const widescreenBarSlide = smoothstep(1.22, 1.65, t);
  const hudRevealAlpha = smoothstep(1.38, 1.65, t);

  return {
    phase,
    elapsed: t,
    entryPortalScale,
    exitPortalScale,
    carAdvanceDist,
    carPitchSquatRad,
    afterburnerIntensity,
    headlightBoost,
    fov,
    warpFlashAlpha: clamp01(warpFlashAlpha),
    warpSpeedLinesAlpha: clamp01(warpSpeedLinesAlpha),
    shouldResetWorld: t >= 1.15,
    widescreenBarSlide,
    hudRevealAlpha,
  };
}
