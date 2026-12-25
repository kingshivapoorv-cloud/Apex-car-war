import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BURIED_MUZZLE_SIDE_OFFSET,
  INVERTED_TIP_DELAY_SEC,
  LASER_TIER_FLIP_IMPULSE,
  MISSILE_FLIP_LIFT,
  MISSILE_FLIP_ROLL_TORQUE,
  computeWeaponFlipBlast,
  stepInvertedRecovery,
} from './WeaponFlipPhysics.ts';

test('buried inverted muzzle shifts blast point 2.5u aside and flips car', () => {
  const res = computeWeaponFlipBlast({
    carPos: { x: 0, y: 0.5, z: 0 },
    carUpDot: -0.8,
    carRight: { x: 1, y: 0, z: 0 },
    muzzlePos: { x: 0, y: 0.1, z: 0 },
    hitPoint: { x: 0.4, y: 0.0, z: 0 },
    hitNormal: { x: 0, y: 1, z: 0 },
    hitDist: 0.4,
    floorY: 0,
    weaponKind: 'missile',
  });
  assert.equal(res.triggered, true);
  assert.equal(res.usedBuriedFallback, true);
  assert.ok(Math.abs(res.effectivePoint.x - BURIED_MUZZLE_SIDE_OFFSET) < 0.001);
  assert.equal(res.impulseY, MISSILE_FLIP_LIFT);
  assert.ok(Math.abs(Math.abs(res.torqueRoll) - MISSILE_FLIP_ROLL_TORQUE) < 0.001);
});

test('upright wall shot fails steep-ground guard and does not flip', () => {
  const res = computeWeaponFlipBlast({
    carPos: { x: 0, y: 0.7, z: 0 },
    carUpDot: 0.99,
    carRight: { x: 1, y: 0, z: 0 },
    muzzlePos: { x: 0, y: 1.5, z: 0 },
    hitPoint: { x: 0, y: 1.5, z: 4 },
    hitNormal: { x: 0, y: 0, z: -1 },
    hitDist: 4.0,
    floorY: 0,
    weaponKind: 'missile',
  });
  assert.equal(res.triggered, false);
  assert.equal(res.impulseY, 0);
});

test('4-tier laser scales flip impulse monotonically', () => {
  assert.equal(LASER_TIER_FLIP_IMPULSE[1], 0.45);
  assert.equal(LASER_TIER_FLIP_IMPULSE[2], 0.85);
  assert.equal(LASER_TIER_FLIP_IMPULSE[3], 1.45);
  assert.equal(LASER_TIER_FLIP_IMPULSE[4], 2.65);

  const t1 = computeWeaponFlipBlast({
    carPos: { x: 0, y: 0.7, z: 0 },
    carUpDot: 1,
    carRight: { x: 1, y: 0, z: 0 },
    muzzlePos: { x: 0, y: 1.5, z: 0 },
    hitPoint: { x: 1.5, y: 0, z: 0 },
    hitNormal: { x: 0, y: 1, z: 0 },
    hitDist: 1.5,
    floorY: 0,
    weaponKind: 'laser',
    laserTier: 1,
  });
  const t4 = computeWeaponFlipBlast({
    carPos: { x: 0, y: 0.7, z: 0 },
    carUpDot: 1,
    carRight: { x: 1, y: 0, z: 0 },
    muzzlePos: { x: 0, y: 1.5, z: 0 },
    hitPoint: { x: 1.5, y: 0, z: 0 },
    hitNormal: { x: 0, y: 1, z: 0 },
    hitDist: 1.5,
    floorY: 0,
    weaponKind: 'laser',
    laserTier: 4,
  });
  assert.ok(t4.impulseY > t1.impulseY * 4);
});

test('inverted tip recovery triggers after > 2.0s upside down', () => {
  let state = stepInvertedRecovery(0, -0.5, 1.5);
  assert.equal(state.shouldTipRight, false);
  state = stepInvertedRecovery(state.invertedTimerSec, -0.5, 0.6);
  assert.ok(state.invertedTimerSec > INVERTED_TIP_DELAY_SEC);
  assert.equal(state.shouldTipRight, true);

  const reset = stepInvertedRecovery(state.invertedTimerSec, 0.9, 0.1);
  assert.equal(reset.invertedTimerSec, 0);
  assert.equal(reset.shouldTipRight, false);
});
