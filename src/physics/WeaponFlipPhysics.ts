// Pure, allocation-free Weapon Ground-Blast Flip & Over-Flip Physics.
// Supports both upright self-launch/flip blasts and inverted buried-muzzle recovery flips.

export interface Vec3Like {
  x: number;
  y: number;
  z: number;
}

export interface FlipBlastInput {
  carPos: Vec3Like;
  carUpDot: number; // dot(carUp, worldUp): +1 upright, -1 upside down
  carRight: Vec3Like; // unit right vector in world XZ/XYZ
  muzzlePos: Vec3Like;
  hitPoint: Vec3Like;
  hitNormal: Vec3Like;
  hitDist: number;
  floorY: number;
  weaponKind: 'missile' | 'laser' | 'vulcan' | 'shock';
  laserTier?: 1 | 2 | 3 | 4;
}

export interface FlipBlastResult {
  triggered: boolean;
  usedBuriedFallback: boolean;
  effectivePoint: Vec3Like;
  impulseY: number;
  torqueRoll: number;
  torquePitch: number;
  lateralPushX: number;
  lateralPushZ: number;
}

export const BURIED_MUZZLE_SIDE_OFFSET = 2.5;
export const MISSILE_FLIP_LIFT = 14.5;
export const MISSILE_FLIP_ROLL_TORQUE = 19.0;
export const LASER_TIER_FLIP_IMPULSE: Record<1 | 2 | 3 | 4, number> = {
  1: 0.45,
  2: 0.85,
  3: 1.45,
  4: 2.65,
};
export const INVERTED_TIP_THRESHOLD_DOT = -0.2;
export const INVERTED_TIP_DELAY_SEC = 2.0;

export function isBuriedInvertedMuzzle(carUpDot: number, muzzleY: number, floorY: number): boolean {
  return carUpDot < 0.35 && muzzleY <= floorY + 0.25;
}

export function passesUprightGroundBlastGuard(
  hitNormalY: number,
  hitPointY: number,
  floorY: number,
  hitDist: number
): boolean {
  return hitNormalY > 0.85 && hitPointY <= floorY + 0.5 && hitDist <= 6.5;
}

export function computeWeaponFlipBlast(input: FlipBlastInput): FlipBlastResult {
  const buried = isBuriedInvertedMuzzle(input.carUpDot, input.muzzlePos.y, input.floorY);
  const uprightGroundHit = passesUprightGroundBlastGuard(
    input.hitNormal.y,
    input.hitPoint.y,
    input.floorY,
    input.hitDist
  );

  if (!buried && !uprightGroundHit) {
    return {
      triggered: false,
      usedBuriedFallback: false,
      effectivePoint: { x: input.hitPoint.x, y: input.hitPoint.y, z: input.hitPoint.z },
      impulseY: 0,
      torqueRoll: 0,
      torquePitch: 0,
      lateralPushX: 0,
      lateralPushZ: 0,
    };
  }

  const sideSign =
    (input.hitPoint.x - input.carPos.x) * input.carRight.x +
      (input.hitPoint.z - input.carPos.z) * input.carRight.z >=
    0
      ? 1
      : -1;

  const effectivePoint: Vec3Like = buried
    ? {
        x: input.carPos.x + input.carRight.x * BURIED_MUZZLE_SIDE_OFFSET * sideSign,
        y: input.floorY + 0.08,
        z: input.carPos.z + input.carRight.z * BURIED_MUZZLE_SIDE_OFFSET * sideSign,
      }
    : { x: input.hitPoint.x, y: input.hitPoint.y, z: input.hitPoint.z };

  const dx = effectivePoint.x - input.carPos.x;
  const dz = effectivePoint.z - input.carPos.z;
  const distFalloff = buried ? 1.0 : Math.max(0.28, 1.0 - Math.min(input.hitDist, 6.5) / 8.5);
  const sideBias = dx * input.carRight.x + dz * input.carRight.z;
  const rollSign = Math.abs(sideBias) > 0.05 ? (sideBias >= 0 ? -1 : 1) : -sideSign;

  let baseLift = 0;
  let baseRoll = 0;
  let basePitch = 0;
  if (input.weaponKind === 'missile') {
    baseLift = MISSILE_FLIP_LIFT;
    baseRoll = MISSILE_FLIP_ROLL_TORQUE;
    basePitch = 6.2;
  } else if (input.weaponKind === 'laser') {
    const tier = input.laserTier ?? 1;
    const tImp = LASER_TIER_FLIP_IMPULSE[tier];
    baseLift = tImp;
    baseRoll = tImp * 1.32;
    basePitch = tImp * 0.42;
  } else if (input.weaponKind === 'shock') {
    baseLift = 6.8;
    baseRoll = 9.4;
    basePitch = 3.1;
  } else {
    baseLift = 0.28;
    baseRoll = 0.36;
    basePitch = 0.14;
  }

  return {
    triggered: true,
    usedBuriedFallback: buried,
    effectivePoint,
    impulseY: baseLift * distFalloff,
    torqueRoll: baseRoll * distFalloff * rollSign,
    torquePitch: basePitch * distFalloff,
    lateralPushX: -input.carRight.x * rollSign * baseLift * 0.22 * distFalloff,
    lateralPushZ: -input.carRight.z * rollSign * baseLift * 0.22 * distFalloff,
  };
}

export interface InvertedRecoveryState {
  invertedTimerSec: number;
  shouldTipRight: boolean;
}

export function stepInvertedRecovery(
  prevTimerSec: number,
  carUpDot: number,
  dt: number
): InvertedRecoveryState {
  if (carUpDot < INVERTED_TIP_THRESHOLD_DOT) {
    const next = prevTimerSec + Math.max(0, dt);
    return {
      invertedTimerSec: next,
      shouldTipRight: next > INVERTED_TIP_DELAY_SEC,
    };
  }
  return {
    invertedTimerSec: 0,
    shouldTipRight: false,
  };
}
