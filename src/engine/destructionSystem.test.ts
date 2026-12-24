import assert from 'node:assert/strict';
import test from 'node:test';
import {
  MAX_DAMAGED_BUILDINGS,
  MAX_DEBRIS_BODIES,
  SHOCK_CHAIN_MAX_TARGETS,
  SHOCK_CHAIN_RADIUS,
  SLOWMO_SCALE,
  allocateRingSlot,
  computeBuildingFaceNormal,
  createRingPoolState,
  detectCarHitZone,
  findShockChainTargets,
  stepHitstopAndSlowmo,
  stepThermalHeat,
} from './destructionSystem';

test('ring-buffer pools strictly enforce smartphone GPU caps and recycle oldest slot', () => {
  const bPool = createRingPoolState(MAX_DAMAGED_BUILDINGS);
  assert.equal(MAX_DAMAGED_BUILDINGS, 6);
  const bOrder = Array.from({ length: 8 }, () => allocateRingSlot(bPool));
  assert.deepEqual(bOrder, [0, 1, 2, 3, 4, 5, 0, 1]);
  assert.equal(bPool.activeCount, 6);

  const dPool = createRingPoolState(MAX_DEBRIS_BODIES);
  assert.equal(MAX_DEBRIS_BODIES, 24);
  for (let i = 0; i < 30; i++) allocateRingSlot(dPool);
  assert.equal(dPool.activeCount, 24);
});

test('detectCarHitZone resolves body clusters and corner tire bursts accurately', () => {
  assert.equal(detectCarHitZone(0, 0.5, 1.9).zone, 'FrontBumper');
  assert.equal(detectCarHitZone(0, 0.65, 1.0).zone, 'Hood');
  assert.equal(detectCarHitZone(0.85, 0.35, 1.2).tireCorner, 'FL');
  assert.equal(detectCarHitZone(-0.85, 0.35, 1.2).tireCorner, 'FR');
  assert.equal(detectCarHitZone(0.85, 0.35, -1.2).tireCorner, 'RL');
  assert.equal(detectCarHitZone(-0.85, 0.35, -1.2).tireCorner, 'RR');
  assert.equal(detectCarHitZone(0.85, 0.95, 0.0).zone, 'LeftDoor');
  assert.equal(detectCarHitZone(-0.85, 0.95, 0.0).zone, 'RightDoor');
  assert.equal(detectCarHitZone(0, 1.15, -1.8).zone, 'Spoiler');
});

test('electric shock chains to at most 2 nearest hostile cars within 16 units', () => {
  const targets = findShockChainTargets(
    0,
    0,
    [
      { id: 1, x: 2, z: 0, alive: true }, // excluded direct hit
      { id: 2, x: 14, z: 0, alive: true },
      { id: 3, x: 8, z: 0, alive: true },
      { id: 4, x: 5, z: 0, alive: true },
      { id: 5, x: 20, z: 0, alive: true }, // outside 16u
      { id: 6, x: 3, z: 0, alive: false }, // dead
    ],
    1,
    SHOCK_CHAIN_RADIUS,
    SHOCK_CHAIN_MAX_TARGETS
  );
  assert.deepEqual(targets, [4, 3]);
});

test('building face normal aligns decals cleanly outward from struck facade', () => {
  const face = computeBuildingFaceNormal(20, 4, 0, 0, 20, 20);
  assert.equal(face.nx, 1);
  assert.equal(face.nz, 0);
  assert.ok(face.faceX > 20);
});

test('thermal laser overheats and cools rapidly; hitstop transitions to 0.35x slowmo', () => {
  let heat = 0;
  let over = false;
  for (let i = 0; i < 40; i++) {
    const step = stepThermalHeat(heat, over, true, 0.1);
    heat = step.heat;
    over = step.overheated;
  }
  assert.equal(over, true);
  assert.equal(stepThermalHeat(heat, over, true, 0.1).canFire, false);
  for (let i = 0; i < 30; i++) {
    const step = stepThermalHeat(heat, over, false, 0.1);
    heat = step.heat;
    over = step.overheated;
  }
  assert.equal(over, false);
  assert.equal(heat, 0);

  const hs1 = stepHitstopAndSlowmo(0.065, 0.45, 0.03);
  assert.equal(hs1.timeScale, 0);
  const hs2 = stepHitstopAndSlowmo(hs1.hitstopTimer, hs1.slowmoTimer, 0.05);
  assert.equal(hs2.timeScale, SLOWMO_SCALE);
});
