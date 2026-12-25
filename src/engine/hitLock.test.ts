import test from 'node:test';
import assert from 'node:assert/strict';
import {
  clampBeamToVehicles,
  findNearestSweptHullHit,
  intersectSegmentWithHull,
  type HullBox,
} from './hitLock';

const enemyHull: HullBox = {
  id: 7,
  x: 0,
  y: 0,
  z: 20,
  yaw: 0,
  halfWidth: 1.0,
  halfHeight: 0.72,
  halfLength: 2.35,
  scale: 1.0,
};

test('clampBeamToVehicles stops strictly at front hull face and never passes behind enemy', () => {
  const res = clampBeamToVehicles(0, 0.9, 0, 0, 0, 1, 80, [enemyHull]);
  assert.equal(res.hit, true);
  assert.equal(res.targetId, 7);
  // Front padded face = 20 - (2.35 + 0.30) = 17.35
  assert.ok(res.distance <= 17.36 && res.distance >= 17.34, `expected ~17.35, got ${res.distance}`);
  assert.ok(res.hitZ < enemyHull.z, 'beam must stop in front of hull center');
  assert.ok(res.normalZ < -0.9, 'surface normal must point back along -Z toward shooter');
});

test('clampBeamToVehicles respects closer building/env hit before distant vehicle', () => {
  const res = clampBeamToVehicles(0, 0.9, 0, 0, 0, 1, 80, [enemyHull], 10.0);
  assert.equal(res.hit, true);
  assert.equal(res.targetId, -1);
  assert.equal(Math.round(res.distance * 100) / 100, 10.0);
});

test('findNearestSweptHullHit catches fast tunneling projectile across vehicle hull', () => {
  // Bullet moves 60 units in a single frame straight through enemy at z=20
  const hit = findNearestSweptHullHit(0, 0.9, 0, 0, 0.9, 60, [enemyHull]);
  assert.ok(hit !== null);
  assert.equal(hit.targetId, 7);
  assert.ok(hit.hitZ > 17.0 && hit.hitZ < 17.6, `expected exact entry face, got z=${hit.hitZ}`);
});

test('intersectSegmentWithHull handles rotated hull cleanly and misses wide shot', () => {
  const rotated: HullBox = { ...enemyHull, yaw: Math.PI / 2 }; // now spans X: +-2.65, Z: +-1.30
  const hitSide = intersectSegmentWithHull(0, 0.9, 0, 0, 0.9, 30, rotated);
  assert.ok(hitSide !== null);
  assert.ok(Math.abs(hitSide.hitZ - (20 - 1.3)) < 0.05);

  const miss = intersectSegmentWithHull(10, 0.9, 0, 10, 0.9, 30, rotated);
  assert.equal(miss, null);
});
