import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PALACE_DOME_WARNING_SEC,
  PALACE_PILLAR_COUNT,
  SHARED_VOXEL_BUDGET,
  UnifiedDestructionEngine,
} from './UnifiedDestructionEngine.ts';

test('buildings start with zero allocated voxels and lazily pixelate on hit', () => {
  const engine = new UnifiedDestructionEngine();
  engine.registerBuilding({
    id: 'tower-a',
    centerX: 0,
    centerZ: 0,
    width: 24,
    depth: 24,
    totalFloors: 8,
    floorHeight: 4,
  });
  assert.equal(engine.getAllocatedVoxelBudget(), 0);

  const hit = engine.damageBuildingAt('tower-a', 10, 2, 10, 7, 250);
  assert.ok(hit.destroyedVoxels > 0);
  assert.ok(engine.getAllocatedVoxelBudget() > 0);
  assert.ok(engine.getAllocatedVoxelBudget() <= SHARED_VOXEL_BUDGET);
});

test('pixelated floor removes quadrant collider when surviving solid drops below 20%', () => {
  const engine = new UnifiedDestructionEngine();
  const b = engine.registerBuilding({
    id: 'tower-quad',
    centerX: 0,
    centerZ: 0,
    width: 16,
    depth: 16,
    totalFloors: 6,
    floorHeight: 4,
  });

  // Heavy blast on NE corner (+x, +z)
  const hit = engine.damageBuildingAt('tower-quad', 7, 2, 7, 9, 500);
  const floor0 = b.activeFloors.get(0);
  assert.ok(floor0);
  assert.equal(floor0.quadrantsActive.NE, false);
  assert.ok(hit.newlyDisabledQuadrants.includes('NE'));
  // Opposite SW quadrant remains intact & solid
  assert.equal(floor0.quadrantsActive.SW, true);
});

test('palace dome starts 3.0s warning when <= 4 pillars remain intact and crushes vertically', () => {
  const engine = new UnifiedDestructionEngine();
  let warningStarted = false;
  for (let i = 0; i < PALACE_PILLAR_COUNT - 4; i++) {
    for (let j = 0; j < 4; j++) {
      const r = engine.damagePalacePillar(i, 60);
      if (r.warningStarted) warningStarted = true;
    }
  }
  assert.equal(warningStarted, true);
  assert.equal(engine.palace.warningTimerSec, PALACE_DOME_WARNING_SEC);

  for (let i = 0; i < 130; i++) engine.step(0.05);
  assert.equal(engine.palace.domeCollapsing, true);
  assert.ok(engine.palace.domeDropY < -10);
});
