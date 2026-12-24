import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createCityLayout,
  getDistrictAt,
  raycastCityBuildings,
  resolveCityCollision,
  findOpenSpawnPoint,
} from './cityLayout';

test('city layout builds 1100x1100 open grid across 4 distinct districts with repair pads and ramps', () => {
  const layout = createCityLayout();
  assert.equal(layout.worldBounds.maxX - layout.worldBounds.minX, 1044);
  assert.ok(layout.blocks.length >= 24);
  assert.equal(layout.repairPads.length, 5);
  assert.ok(layout.ramps.length >= 4);
  assert.equal(getDistrictAt(0, 0).id, 'nexus');
  assert.equal(getDistrictAt(250, -250).id, 'shinjuku');
  assert.equal(getDistrictAt(-250, 250).id, 'foundry');
  assert.equal(getDistrictAt(250, 250).id, 'coast');
});

test('city block collision pushes cars cleanly outside building walls and respects plaza', () => {
  const layout = createCityLayout();
  const blk = layout.blocks[0];
  const pushed = resolveCityCollision(layout, blk.x, blk.z, 2.5);
  assert.equal(pushed.collided, true);
  assert.ok(Math.abs(pushed.x - blk.x) >= blk.w * 0.5 || Math.abs(pushed.z - blk.z) >= blk.d * 0.5);

  const center = resolveCityCollision(layout, 0, 0, 2.5);
  assert.equal(center.collided, false);
});

test('laser raycast stops cleanly on skyscraper building cover', () => {
  const layout = createCityLayout();
  const blk = layout.blocks[0];
  const hit = raycastCityBuildings(layout, blk.x - blk.w - 30, blk.z, 1, 0, 120);
  assert.equal(hit.hit, true);
  assert.ok(hit.dist < 120);
  assert.ok(hit.x <= blk.x - blk.w * 0.5 + 0.01);
});

test('findOpenSpawnPoint always returns an unobstructed coordinate', () => {
  const layout = createCityLayout();
  const pt = findOpenSpawnPoint(layout, 0, 0, 40, 80, 0.2);
  const check = resolveCityCollision(layout, pt.x, pt.z, 2.5);
  assert.equal(check.collided, false);
});
