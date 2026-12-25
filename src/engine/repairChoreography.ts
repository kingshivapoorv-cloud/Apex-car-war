// Pure headless 6-DOF Cyber-Surgeon Repair Hand choreography solver.
// Exact 5-stage timeline over 5.0 seconds (p = 0.00 -> 1.00):
//   Stage 1 (0.00-0.12): Unfold & Holographic Damage Scan (hatch 0->105 deg, 180 deg wrist flourish)
//   Stage 2 (0.12-0.36): Front Hood Precision Weld (micro-stitch x = sin(p*75)*0.32, z: 1.15->1.68)
//   Stage 3 (0.36-0.60): Right Fender & Headlight Restoration (3 rhythmic zap-zap-zap bursts)
//   Stage 4 (0.60-0.84): Roof Ridge & Left Flank Nanite Seal (electric-cyan body wave)
//   Stage 5 (0.84-1.00): Final Flourish & Flush Stow (reverse 180 deg spin, hatch slam shut)
// Enforces hard clearance: elbowY >= ROOF_Y + 0.38 so arm NEVER clips roof or windshield!

export type RepairStageId =
  | 'STOWED'
  | 'STAGE_1_UNFOLD_SCAN'
  | 'STAGE_2_HOOD_WELD'
  | 'STAGE_3_RIGHT_FENDER'
  | 'STAGE_4_ROOF_LEFT_NANITE'
  | 'STAGE_5_FLOURISH_STOW';

export const REPAIR_TOTAL_SECONDS = 5.0;
export const REPAIR_BAY_LOCAL = { x: -0.38, y: 0.88, z: -0.78 } as const;
export const REPAIR_UPPER_LEN = 0.85;
export const REPAIR_FOREARM_LEN = 0.95;
export const REPAIR_ROOF_Y = 1.18;
export const REPAIR_MIN_ELBOW_CLEARANCE = 0.56;
export const REPAIR_MIN_ELBOW_Y = REPAIR_ROOF_Y + REPAIR_MIN_ELBOW_CLEARANCE; // 1.74
export const REPAIR_INTERRUPT_SPEED_MULT = 3.5; // retracts cleanly in ~0.22s

export interface RepairHandPose {
  stage: RepairStageId;
  hatchAngleRad: number; // 0 -> 105 deg
  armVisible: boolean;
  shoulderYaw: number;
  shoulderPitch: number;
  elbowY: number; // guaranteed >= REPAIR_MIN_ELBOW_Y while deployed between panels
  tipX: number;
  tipY: number;
  tipZ: number;
  wristSpinRad: number;
  fingerSpread: number; // 0..1
  headSpinRad: number;
  scanActive: boolean;
  scanProgress: number; // 0..1 nose-to-tail scan fan
  arcActive: boolean;
  arcIntensity: number; // 0..1
  naniteWaveProgress: number; // 0..1 body wave in Stage 4
  headlightRestored: boolean;
  hoodSmokeScale: number; // 1 -> 0 extinguished in Stage 2
}

function smoothstep(a: number, b: number, x: number): number {
  const u = Math.max(0, Math.min(1, (x - a) / Math.max(1e-5, b - a)));
  return u * u * (3 - 2 * u);
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

const MAX_HATCH_RAD = (105 * Math.PI) / 180;

export function solveRepairHandPose(rawP: number, active: boolean): RepairHandPose {
  if (!active || rawP <= 0.0005) {
    return {
      stage: 'STOWED',
      hatchAngleRad: 0,
      armVisible: false,
      shoulderYaw: 0,
      shoulderPitch: 0,
      elbowY: REPAIR_BAY_LOCAL.y,
      tipX: REPAIR_BAY_LOCAL.x,
      tipY: REPAIR_BAY_LOCAL.y,
      tipZ: REPAIR_BAY_LOCAL.z,
      wristSpinRad: 0,
      fingerSpread: 0,
      headSpinRad: 0,
      scanActive: false,
      scanProgress: 0,
      arcActive: false,
      arcIntensity: 0,
      naniteWaveProgress: 0,
      headlightRestored: false,
      hoodSmokeScale: 1,
    };
  }

  const p = Math.max(0, Math.min(1, rawP));

  // Default bay coords
  const bayX = REPAIR_BAY_LOCAL.x;
  const bayY = REPAIR_BAY_LOCAL.y;
  const bayZ = REPAIR_BAY_LOCAL.z;

  if (p < 0.12) {
    // STAGE 1: Stylish unfold & holographic damage scan (0.00 -> 0.12)
    const u = smoothstep(0.0, 0.12, p);
    const hatchU = smoothstep(0.0, 0.04, p);
    const tipX = lerp(bayX, 0.0, u);
    const tipY = lerp(bayY + 0.05, 1.58, u);
    const tipZ = lerp(bayZ, 0.15, u);
    const elbowY = Math.max(REPAIR_MIN_ELBOW_Y, lerp(bayY + 0.15, 1.88, u));
    const scanU = smoothstep(0.04, 0.12, p);
    return {
      stage: 'STAGE_1_UNFOLD_SCAN',
      hatchAngleRad: hatchU * MAX_HATCH_RAD,
      armVisible: p > 0.015,
      shoulderYaw: lerp(0, 0.28, u),
      shoulderPitch: lerp(-0.2, 0.85, u),
      elbowY: u > 0.3 ? elbowY : Math.max(bayY + 0.1, elbowY),
      tipX,
      tipY,
      tipZ,
      wristSpinRad: u * Math.PI, // sleek 180° axial flourish spin
      fingerSpread: u, // flare wide to 1.0
      headSpinRad: u * 2.5,
      scanActive: p >= 0.04,
      scanProgress: scanU,
      arcActive: false,
      arcIntensity: 0,
      naniteWaveProgress: 0,
      headlightRestored: false,
      hoodSmokeScale: 1.0,
    };
  }

  if (p < 0.36) {
    // STAGE 2: Front metallic hood precision weld (0.12 -> 0.36) — clear of windshield glass!
    const u = (p - 0.12) / 0.24;
    const enter = smoothstep(0, 0.18, u);
    const stitchX = Math.sin(p * 75) * 0.28;
    const tipX = lerp(0, stitchX, enter);
    const tipZ = lerp(1.38, 1.56 + u * (2.02 - 1.56), enter);
    const tipY = lerp(1.42, 0.75, enter);
    const elbowY = Math.max(REPAIR_MIN_ELBOW_Y, 1.94 + Math.sin(u * Math.PI) * 0.12);
    const flicker = 0.78 + Math.abs(Math.sin(p * 190)) * 0.22;
    return {
      stage: 'STAGE_2_HOOD_WELD',
      hatchAngleRad: MAX_HATCH_RAD,
      armVisible: true,
      shoulderYaw: Math.atan2(tipX - bayX, tipZ - bayZ),
      shoulderPitch: 0.95,
      elbowY,
      tipX,
      tipY,
      tipZ,
      wristSpinRad: Math.PI + u * 0.8,
      fingerSpread: lerp(1.0, 0.25, Math.min(1, u * 3)),
      headSpinRad: p * 18,
      scanActive: false,
      scanProgress: 1,
      arcActive: true,
      arcIntensity: flicker,
      naniteWaveProgress: 0,
      headlightRestored: false,
      hoodSmokeScale: Math.max(0, 1 - u * 1.15), // visibly extinguishes hood smoke to 0%!
    };
  }

  if (p < 0.6) {
    // STAGE 3: Right fender & headlight restoration — 3 rhythmic zap-zap-zap bursts!
    const u = (p - 0.36) / 0.24;
    const tipX = lerp(0.24, 0.78, smoothstep(0, 0.2, u));
    const tipZ = lerp(1.28, 0.18, smoothstep(0.08, 1.0, u));
    const tipY = lerp(0.96, 0.82, smoothstep(0, 0.25, u));
    const elbowY = Math.max(REPAIR_MIN_ELBOW_Y, 1.76 + Math.sin(u * Math.PI * 3) * 0.08);
    // 3 crisp rhythmic pulse bursts
    const burstPhase = (u * 3) % 1;
    const zapOn = burstPhase < 0.62;
    return {
      stage: 'STAGE_3_RIGHT_FENDER',
      hatchAngleRad: MAX_HATCH_RAD,
      armVisible: true,
      shoulderYaw: Math.atan2(tipX - bayX, tipZ - bayZ),
      shoulderPitch: 0.82,
      elbowY,
      tipX,
      tipY,
      tipZ,
      wristSpinRad: Math.PI + 0.8 + u * 1.6,
      fingerSpread: zapOn ? 0.22 : 0.45,
      headSpinRad: p * 22,
      scanActive: false,
      scanProgress: 1,
      arcActive: zapOn,
      arcIntensity: zapOn ? 0.92 + Math.sin(p * 210) * 0.08 : 0.1,
      naniteWaveProgress: 0,
      headlightRestored: u > 0.45, // snaps right headlight solidly back to white!
      hoodSmokeScale: 0,
    };
  }

  if (p < 0.84) {
    // STAGE 4: Roof ridge & left flank nanite seal
    const u = (p - 0.6) / 0.24;
    const tipX = lerp(0.78, -0.78, smoothstep(0, 0.52, u));
    const tipZ = lerp(0.55, -0.55, smoothstep(0.15, 1.0, u));
    const tipY = u < 0.45 ? lerp(0.88, 1.32, Math.sin((u / 0.45) * Math.PI)) : lerp(1.22, 0.86, (u - 0.45) / 0.55);
    const elbowY = Math.max(REPAIR_MIN_ELBOW_Y, 1.84 + Math.sin(u * Math.PI) * 0.1);
    return {
      stage: 'STAGE_4_ROOF_LEFT_NANITE',
      hatchAngleRad: MAX_HATCH_RAD,
      armVisible: true,
      shoulderYaw: Math.atan2(tipX - bayX, tipZ - bayZ),
      shoulderPitch: 0.55,
      elbowY,
      tipX,
      tipY,
      tipZ,
      wristSpinRad: Math.PI + 2.4 + u * 2.2,
      fingerSpread: 0.35 + Math.sin(u * Math.PI) * 0.25,
      headSpinRad: p * 26,
      scanActive: false,
      scanProgress: 1,
      arcActive: true,
      arcIntensity: 0.68,
      naniteWaveProgress: u, // shimmering cyan nanite grid wave nose-to-tail!
      headlightRestored: true,
      hoodSmokeScale: 0,
    };
  }

  // STAGE 5: Final flourish & flush stow (0.84 -> 1.00)
  const u = (p - 0.84) / 0.16;
  const flashOn = u < 0.16;
  const foldU = smoothstep(0.12, 0.82, u);
  const hatchCloseU = smoothstep(0.7, 0.95, u);
  const tipX = lerp(-0.78, bayX, foldU);
  const tipY = lerp(0.95, bayY, foldU);
  const tipZ = lerp(-0.45, bayZ, foldU);
  const elbowY = foldU < 0.5 ? Math.max(REPAIR_MIN_ELBOW_Y, lerp(1.82, 1.62, foldU * 2)) : lerp(1.62, bayY + 0.08, (foldU - 0.5) * 2);

  return {
    stage: 'STAGE_5_FLOURISH_STOW',
    hatchAngleRad: (1 - hatchCloseU) * MAX_HATCH_RAD,
    armVisible: hatchCloseU < 0.96,
    shoulderYaw: lerp(-0.6, 0, foldU),
    shoulderPitch: lerp(0.5, -0.25, foldU),
    elbowY,
    tipX,
    tipY,
    tipZ,
    wristSpinRad: lerp(Math.PI * 2, Math.PI, foldU), // sharp reverse 180° lock-spin
    fingerSpread: lerp(0.45, 0.0, smoothstep(0.1, 0.55, u)), // snap shut to 0.0
    headSpinRad: (1 - foldU) * 14,
    scanActive: false,
    scanProgress: 1,
    arcActive: flashOn,
    arcIntensity: flashOn ? 1.0 : 0,
    naniteWaveProgress: 1.0,
    headlightRestored: true,
    hoodSmokeScale: 0,
  };
}
