// Pure single-source-of-truth weapon spring recoil, 4-tier thermal-plasma laser spec,
// and real downward gravity wreck physics shared by Live Gameplay and Entry Cinematic.
// Zero Three.js or browser dependencies so unit tests run directly via node:test.

export const VULCAN_SPRING = {
  stiffness: 190,
  damping: 18,
  barrelKickZ: -0.34,
  cradleKickZ: -0.08,
  cradlePitchRad: 0.05,
  spinImpulseRadS: 32,
  chassisPitchImpulse: 0.018,
  chassisRollImpulse: 0.012,
  muzzleFlashDurationS: 0.05,
  tracerSpeed: 135,
  tracerLength: 2.6,
  tracerRadius: 0.06,
  tracerPoolSize: 48,
  shellPoolSize: 32,
} as const;

export interface Spring1D {
  pos: number;
  vel: number;
}

export function stepSpring1D(
  s: Spring1D,
  target: number,
  stiffness: number,
  damping: number,
  dt: number
): number {
  const safeDt = Math.min(Math.max(dt, 0), 0.05);
  const sub = 2;
  const h = safeDt / sub;
  for (let i = 0; i < sub; i++) {
    const accel = (target - s.pos) * stiffness - s.vel * damping;
    s.vel += accel * h;
    s.pos += s.vel * h;
  }
  if (Math.abs(s.pos - target) < 1e-4 && Math.abs(s.vel) < 1e-4) {
    s.pos = target;
    s.vel = 0;
  }
  return s.pos;
}

// ── 4-TIER THERMAL-PLASMA LASER SPECIFICATION ──
export type LaserTierNumber = 1 | 2 | 3 | 4;

export interface LaserTierSpec {
  tier: LaserTierNumber;
  label: string;
  coreHex: string;
  outerHex: string;
  outerSecondaryHex: string;
  mistHex: string;
  coreRadius: number;
  outerRadius: number;
  carriageRecoilZ: number;
  lightIntensity: number;
  showHelixVortex: boolean;
  showSwirlingMist: boolean;
  shroudSpread: number; // +0.0 .. +0.14 outward motorized heat-sink expansion
  sparkHex: string;
}

export const LASER_TIER_SPECS: readonly LaserTierSpec[] = [
  {
    tier: 1,
    label: 'HOT RED',
    coreHex: '#ffcccc',
    outerHex: '#ff1a24',
    outerSecondaryHex: '#ff4d2e',
    mistHex: '#ff5555',
    coreRadius: 0.075,
    outerRadius: 0.15,
    carriageRecoilZ: -0.12,
    lightIntensity: 10,
    showHelixVortex: false,
    showSwirlingMist: false,
    shroudSpread: 0.04,
    sparkHex: '#ff6644',
  },
  {
    tier: 2,
    label: 'INCANDESCENT YELLOW',
    coreHex: '#ffffff',
    outerHex: '#ffd426',
    outerSecondaryHex: '#ff9d00',
    mistHex: '#ffe666',
    coreRadius: 0.14,
    outerRadius: 0.28,
    carriageRecoilZ: -0.22,
    lightIntensity: 14,
    showHelixVortex: false,
    showSwirlingMist: false,
    shroudSpread: 0.075,
    sparkHex: '#ffe04d',
  },
  {
    tier: 3,
    label: 'IONIZED PURPLE',
    coreHex: '#f4dcff',
    outerHex: '#a824ff',
    outerSecondaryHex: '#6d28d9',
    mistHex: '#c084fc',
    coreRadius: 0.22,
    outerRadius: 0.44,
    carriageRecoilZ: -0.34,
    lightIntensity: 18,
    showHelixVortex: false,
    showSwirlingMist: false,
    shroudSpread: 0.11,
    sparkHex: '#d8a6ff',
  },
  {
    tier: 4,
    label: 'ELECTRIC BLUE VORTEX',
    coreHex: '#f0fbff',
    outerHex: '#0077ff',
    outerSecondaryHex: '#00e5ff',
    mistHex: '#4de1ff',
    coreRadius: 0.58,
    outerRadius: 1.05,
    carriageRecoilZ: -0.48,
    lightIntensity: 22,
    showHelixVortex: true,
    showSwirlingMist: true,
    shroudSpread: 0.14,
    sparkHex: '#4de1ff',
  },
] as const;

export const LASER_HELIX_SPEC = {
  turns: 6,
  baseRadius: 1.25,
  spinOuterRadS: 22.0,
  spinInnerRadS: -16.0,
  mistPoolSize: 32,
  mistOpacity: 0.55,
  muzzleTrauma: 0.85,
  muzzleHapticMs: 130,
} as const;

export function getLaserTierSpec(chargeIntensity: number): LaserTierSpec {
  const c = Number.isFinite(chargeIntensity) ? Math.max(0, Math.min(1, chargeIntensity)) : 0;
  if (c < 0.25) return LASER_TIER_SPECS[0];
  if (c < 0.55) return LASER_TIER_SPECS[1];
  if (c < 0.85) return LASER_TIER_SPECS[2];
  return LASER_TIER_SPECS[3];
}

// ── REAL GRAVITY WRECK TRAJECTORY (NO HELIUM FLOATING!) ──
export const WRECK_GRAVITY = -24.0;
export const WRECK_BOUNCE_DAMPING = 0.32;

export interface WreckStepResult {
  y: number;
  vy: number;
  bounced: boolean;
}

export function stepWreckGravity(
  y: number,
  vy: number,
  floorY: number,
  dt: number
): WreckStepResult {
  const safeDt = Math.min(Math.max(dt, 0), 0.05);
  let nextVy = vy + WRECK_GRAVITY * safeDt;
  let nextY = y + nextVy * safeDt;
  let bounced = false;
  if (nextY <= floorY) {
    nextY = floorY;
    if (nextVy < -1.8) {
      nextVy = -nextVy * WRECK_BOUNCE_DAMPING;
      bounced = true;
    } else {
      nextVy = 0;
    }
  }
  return { y: nextY, vy: nextVy, bounced };
}
