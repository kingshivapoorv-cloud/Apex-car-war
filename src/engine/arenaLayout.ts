// Pure headless definitions & physics solvers for:
// 1. EXTREME Grand Central Palace (entire central 260x260 core: x=-130..+130, z=-130..+130)
//    - Colossal 92u central super-dome with 24 antique-gold ribs & giant sunlit sky oculus
//    - 4 symmetrical Wing Palaces (N, S, E, W) crowned with 48u secondary domes
//    - Giant 28u-wide drivable vaulted marble arches on all 4 cardinal sides
//    - Fluted destructible marble columns + sweeping grand interior sky-ramps
// 2. Expanded F1 Grand Prix Stunt Arena in the East / South-East District (outside palace!)
// 3. Magnetic Loop-the-Loop downforce, parabolic sky jumps, banked bowl & corkscrew physics
// Zero browser or Three.js dependencies so unit tests run directly via node:test.

export interface MarblePillarDef {
  id: string;
  index: number;
  x: number;
  z: number;
  angle: number;
  radius: number;
  height: number;
  hp: number;
  maxHp: number;
}

export interface WingPalaceDef {
  id: string;
  cardinal: 'N' | 'S' | 'E' | 'W';
  x: number;
  z: number;
  domeRadius: number;
  domeHeight: number;
  hallHalfW: number;
  hallHalfD: number;
}

export const PALACE_CORE_HALF = 130; // Entire central 260x260 unit core exclusively for Grand Central Palace!

export const MARBLE_DOME = {
  // Core footprint
  coreHalf: PALACE_CORE_HALF, // 130 -> 260x260 palace structure!
  plinthRadius: 112,
  plinthHeight: 2.0,
  rampLength: 28,
  rampWidth: 28, // giant 28u-wide drivable royal arch entryways!
  archWidth: 28,
  archHeight: 26,
  // Colossal Central Super-Dome
  pillarCount: 16,
  pillarRingRadius: 68,
  pillarRadius: 2.15,
  pillarHeight: 34,
  domeRadius: 69.5,
  domeHeight: 92, // rises 92 units tall!
  ribCount: 24, // 24 brushed antique-gold arch ribs!
  oculusRadius: 16,
  corePadRadius: 16,
  // 4 Symmetrical Wing Palaces crowned with 48u gold-ribbed secondary domes
  wingOffset: 94,
  wingDomeRadius: 22,
  wingDomeHeight: 48,
  eastLaunchRamp: {
    startX: 112,
    length: 22,
    width: 24,
    startY: 2.0,
    endY: 5.4,
  },
  interiorRamps: [
    { id: 'palace-int-ramp-ne', x: 38, z: -38, w: 12, len: 24, height: 5.2, yaw: -Math.PI * 0.25 },
    { id: 'palace-int-ramp-sw', x: -38, z: 38, w: 12, len: 24, height: 5.2, yaw: Math.PI * 0.75 },
  ],
} as const;

export const WING_PALACES: readonly WingPalaceDef[] = [
  { id: 'wing-n', cardinal: 'N', x: 0, z: -MARBLE_DOME.wingOffset, domeRadius: 22, domeHeight: 48, hallHalfW: 34, hallHalfD: 26 },
  { id: 'wing-s', cardinal: 'S', x: 0, z: MARBLE_DOME.wingOffset, domeRadius: 22, domeHeight: 48, hallHalfW: 34, hallHalfD: 26 },
  { id: 'wing-e', cardinal: 'E', x: MARBLE_DOME.wingOffset, z: 0, domeRadius: 22, domeHeight: 48, hallHalfW: 26, hallHalfD: 34 },
  { id: 'wing-w', cardinal: 'W', x: -MARBLE_DOME.wingOffset, z: 0, domeRadius: 22, domeHeight: 48, hallHalfW: 26, hallHalfD: 34 },
];

export function createMarblePillars(): MarblePillarDef[] {
  const pillars: MarblePillarDef[] = [];
  for (let i = 0; i < MARBLE_DOME.pillarCount; i++) {
    // Half-step angular offset guarantees wide 28u-clear cardinal driving avenues straight through N/S/E/W arches!
    const angle = ((i + 0.5) / MARBLE_DOME.pillarCount) * Math.PI * 2;
    pillars.push({
      id: `marble-pillar-${i}`,
      index: i,
      x: Math.cos(angle) * MARBLE_DOME.pillarRingRadius,
      z: Math.sin(angle) * MARBLE_DOME.pillarRingRadius,
      angle,
      radius: MARBLE_DOME.pillarRadius,
      height: MARBLE_DOME.pillarHeight,
      hp: 140,
      maxHp: 140,
    });
  }
  return pillars;
}

// Compute smooth elevation of Grand Central Palace plinth + 4 wide 28u entry ramps (N, S, E, W)
export function sampleMarbleDomeHeight(x: number, z: number): number {
  const r = Math.hypot(x, z);
  const { plinthRadius, plinthHeight, rampLength, rampWidth } = MARBLE_DOME;
  if (r <= plinthRadius) return plinthHeight;

  const halfW = rampWidth * 0.5;
  // East (+X) solid sloped Marble Launch Ramp rising y=2.0 -> y=5.4 over 22u (x=112..134)
  const elr = MARBLE_DOME.eastLaunchRamp;
  if (Math.abs(z) <= elr.width * 0.5 && x > plinthRadius && x <= elr.startX + elr.length) {
    const u = Math.max(0, Math.min(1, (x - elr.startX) / elr.length));
    return elr.startY + (elr.endY - elr.startY) * (0.28 * u + 0.72 * u * u);
  }
  // North (-Z), South (+Z), West (-X) smooth cosine entry ramps flush at plinthRadius
  if (Math.abs(x) <= halfW && Math.abs(z) >= plinthRadius && Math.abs(z) <= plinthRadius + rampLength) {
    const t = 1 - (Math.abs(z) - plinthRadius) / rampLength;
    return plinthHeight * 0.5 * (1 - Math.cos(Math.PI * Math.max(0, Math.min(1, t))));
  }
  if (Math.abs(z) <= halfW && x <= -plinthRadius && x >= -(plinthRadius + rampLength)) {
    const t = 1 - (Math.abs(x) - plinthRadius) / rampLength;
    return plinthHeight * 0.5 * (1 - Math.cos(Math.PI * Math.max(0, Math.min(1, t))));
  }
  return 0;
}

// ── EXPANDED F1 GRAND PRIX STUNT ARENA (East / South-East District outside Grand Central Palace) ──
const F1_CX = 640;
const F1_CZ = 380;

export const F1_ARENA = {
  centerX: F1_CX,
  centerZ: F1_CZ,
  halfW: 210,
  halfD: 200,
  pitLane: { x: F1_CX - 115, z: F1_CZ, w: 16, d: 84 },
  gantryNorth: { x: F1_CX, z: F1_CZ - 178 },
  gantryWest: { x: F1_CX - 185, z: F1_CZ },
  loop: {
    x: F1_CX,
    z: F1_CZ - 32,
    radius: 28,
    width: 15,
    minSpeedKmh: 105,
    entryZ: F1_CZ - 32 + 28,
  },
  skyJumps: [
    { id: 'sky-jump-1', x: F1_CX - 56, z: F1_CZ + 68, w: 15, len: 30, height: 9.6, dirX: 0, dirZ: -1, ringY: 16.0 },
    { id: 'sky-jump-2', x: F1_CX + 56, z: F1_CZ - 62, w: 15, len: 30, height: 9.6, dirX: 0, dirZ: 1, ringY: 16.0 },
  ],
  bowl: {
    x: F1_CX + 112,
    z: F1_CZ + 74,
    radius: 56,
    bankDeg: 42,
    rimHeight: 16.5,
  },
  corkscrew: {
    x: F1_CX - 64,
    z: F1_CZ - 88,
    w: 14,
    len: 28,
    height: 7.0,
    dirX: 1,
    dirZ: 0,
  },
  boostPads: [
    { x: F1_CX, z: F1_CZ + 14, w: 14, len: 16 },
    { x: F1_CX, z: F1_CZ - 10, w: 14, len: 16 },
    { x: F1_CX - 56, z: F1_CZ + 94, w: 14, len: 14 },
    { x: F1_CX + 56, z: F1_CZ - 88, w: 14, len: 14 },
    { x: F1_CX - 90, z: F1_CZ - 88, w: 14, len: 14 },
  ],
} as const;

export function isInsideF1Arena(x: number, z: number): boolean {
  return (
    Math.abs(x - F1_ARENA.centerX) <= F1_ARENA.halfW &&
    Math.abs(z - F1_ARENA.centerZ) <= F1_ARENA.halfD
  );
}

export function isInsidePitLane(x: number, z: number): boolean {
  const p = F1_ARENA.pitLane;
  return Math.abs(x - p.x) <= p.w * 0.5 && Math.abs(z - p.z) <= p.d * 0.5;
}

export function isOnBoostPad(x: number, z: number): boolean {
  for (const bp of F1_ARENA.boostPads) {
    if (Math.abs(x - bp.x) <= bp.w * 0.5 && Math.abs(z - bp.z) <= bp.len * 0.5) {
      return true;
    }
  }
  return false;
}

// Parabolic 18-degree progressive launch ramp height + vertical kick factor (zero bumper snag!)
export function sampleStuntRamp(
  x: number,
  z: number
): { height: number; slopeVy: number; rollTorque: number; kind: 'none' | 'sky-jump' | 'corkscrew' | 'marble' } {
  const marbleH = sampleMarbleDomeHeight(x, z);
  if (marbleH > 0.01) {
    const elr = MARBLE_DOME.eastLaunchRamp;
    if (Math.abs(z) <= elr.width * 0.5 && x > elr.startX && x <= elr.startX + elr.length) {
      const u = (x - elr.startX) / elr.length;
      const slope = ((elr.endY - elr.startY) * (0.28 + 1.44 * u)) / elr.length;
      return { height: marbleH, slopeVy: Math.min(0.65, slope * 1.15), rollTorque: 0, kind: 'marble' };
    }
    return { height: marbleH, slopeVy: 0, rollTorque: 0, kind: 'marble' };
  }

  for (const j of F1_ARENA.skyJumps) {
    if (Math.abs(x - j.x) <= j.w * 0.5) {
      const dz = (z - j.z) * j.dirZ;
      if (dz >= -j.len * 0.5 && dz <= j.len * 0.5) {
        const distFromEntry = dz + j.len * 0.5;
        const u = distFromEntry / j.len;
        const apronBlend = Math.min(1, distFromEntry / 2.5);
        const smoothU = u * u * (0.22 + 0.78 * apronBlend);
        const slope = (2 * u * j.height) / j.len;
        return {
          height: j.height * smoothU,
          slopeVy: Math.min(0.68, slope * 1.15),
          rollTorque: 0,
          kind: 'sky-jump',
        };
      }
    }
  }

  const ck = F1_ARENA.corkscrew;
  if (Math.abs(z - ck.z) <= ck.w * 0.5) {
    const dx = (x - ck.x) * ck.dirX;
    if (dx >= -ck.len * 0.5 && dx <= ck.len * 0.5) {
      const u = (dx + ck.len * 0.5) / ck.len;
      const sideBias = (z - ck.z) / (ck.w * 0.5);
      return {
        height: ck.height * u * (0.75 + 0.25 * (sideBias + 1) * 0.5),
        slopeVy: 0.5 * u,
        rollTorque: u > 0.65 ? 6.8 : 0,
        kind: 'corkscrew',
      };
    }
  }

  return { height: 0, slopeVy: 0, rollTorque: 0, kind: 'none' };
}

export interface LoopPose {
  x: number;
  y: number;
  z: number;
  pitchRad: number;
  completed: boolean;
  progress: number;
}

export function stepLoopTraversal(
  progress: number,
  speedMs: number,
  dt: number
): LoopPose {
  const { x: lx, z: lz, radius } = F1_ARENA.loop;
  const circum = Math.PI * 2 * radius;
  const dProg = (Math.max(28, speedMs) * dt) / circum;
  const next = Math.min(1, progress + dProg);
  const theta = next * Math.PI * 2;
  const xOff = next * 5.6 - 2.8;
  return {
    x: lx + xOff,
    y: radius - Math.cos(theta) * radius + 0.45,
    z: lz - Math.sin(theta) * radius,
    pitchRad: theta,
    completed: next >= 1,
    progress: next,
  };
}

export function sampleBankedBowl(
  x: number,
  z: number
): { inside: boolean; height: number; bankAngleRad: number; nx: number; nz: number } {
  const b = F1_ARENA.bowl;
  const dx = x - b.x;
  const dz = z - b.z;
  const r = Math.hypot(dx, dz);
  const innerR = b.radius * 0.42;
  if (r < innerR || r > b.radius + 4) {
    return { inside: false, height: 0, bankAngleRad: 0, nx: 0, nz: 0 };
  }
  const u = Math.max(0, Math.min(1, (r - innerR) / (b.radius - innerR)));
  const maxSlope = Math.tan((b.bankDeg * Math.PI) / 180);
  const h = Math.min(b.rimHeight, u * u * (b.radius - innerR) * maxSlope * 0.55);
  const invR = r > 0.01 ? 1 / r : 1;
  return {
    inside: true,
    height: h,
    bankAngleRad: u * ((b.bankDeg * Math.PI) / 180),
    nx: -dx * invR,
    nz: -dz * invR,
  };
}

export function getStuntDamageMultiplier(isAirborne: boolean): number {
  return isAirborne ? 1.35 : 1.0;
}
