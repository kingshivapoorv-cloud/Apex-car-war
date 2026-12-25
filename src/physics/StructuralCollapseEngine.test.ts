import test from 'node:test';
import assert from 'node:assert/strict';
import {
  COLLAPSE_WARNING_SECONDS,
  TOPPLE_MAX_RAD,
  createDestructibleStructure,
  createStandardCornerPillars,
  damagePillar,
  evaluateStructureCrushDamage,
  stepDestructibleStructure,
} from './StructuralCollapseEngine';

test('Palace pillar crack stages (0 -> 1 -> 2), chandelier drop <65%, and 3.2s COLLAPSE_WARNING boost-escape window', () => {
  const offs = Array.from({ length: 16 }, (_, i) => {
    const a = (i / 16) * Math.PI * 2;
    return { x: Math.cos(a) * 68, z: Math.sin(a) * 68 };
  });
  const palace = createDestructibleStructure('palace', 'CENTRAL_PALACE', 0, 2, 0, 90, 48, 90, offs);
  assert.equal(palace.pillars[0].maxHp, 220);
  assert.equal(palace.pillars[0].crackStage, 0);

  // Drop HP below 65% -> crackStage 1
  const h1 = damagePillar(palace, 0, 90);
  assert.equal(h1.crackStageChanged, true);
  assert.equal(palace.pillars[0].crackStage, 1);

  // Drop HP below 30% -> crackStage 2
  damagePillar(palace, 0, 80);
  assert.equal(palace.pillars[0].crackStage, 2);

  // Destroy 6 of 16 pillars (intactRatio = 10/16 = 0.625 < 0.65) -> chandeliers drop!
  let droppedChandeliers = false;
  for (let i = 0; i < 6; i++) {
    const res = damagePillar(palace, i, 300);
    if (res.droppedChandeliers) droppedChandeliers = true;
  }
  assert.equal(droppedChandeliers, true);
  assert.equal(palace.chandeliersDropped, true);

  // Destroy 3 more clustered on one side (7/16 = 0.4375 <= 0.45) -> COLLAPSE_WARNING!
  let enteredWarning = false;
  for (let i = 6; i < 9; i++) {
    const res = damagePillar(palace, i, 300);
    if (res.enteredWarning) enteredWarning = true;
  }
  assert.equal(enteredWarning, true);
  assert.equal(palace.phase, 'COLLAPSE_WARNING');
  assert.equal(palace.collapseMode, 'DIRECTIONAL_TOPPLE');

  // Step halfway through 3.2s escape window -> still warning, not yet falling
  const mid = stepDestructibleStructure(palace, 1.5);
  assert.equal(mid.startedFalling, false);
  assert.ok(mid.warningRemainingS > 1.5 && mid.warningRemainingS < COLLAPSE_WARNING_SECONDS);

  // Finish 3.2s warning window -> transitions to FALLING
  const fall = stepDestructibleStructure(palace, 1.8);
  assert.equal(fall.startedFalling, true);
  assert.equal(palace.phase, 'FALLING');

  // Advance topple in 0.1s increments past 0.35 rad -> falling debris damages ANY car inside corridor
  for (let i = 0; i < 6; i++) stepDestructibleStructure(palace, 0.1);
  assert.equal(palace.phase, 'FALLING');
  const crush = evaluateStructureCrushDamage(
    palace,
    palace.leanDirXZ.x * 16,
    2.0,
    palace.leanDirXZ.y * 16
  );
  assert.equal(crush.hit, true);
  assert.ok(crush.damage >= 65);

  // Finish topple to RUBBLE_SETTLED
  for (let i = 0; i < 30; i++) stepDestructibleStructure(palace, 0.1);
  assert.equal(palace.phase, 'RUBBLE_SETTLED');
  assert.ok(palace.fallAngleRad >= TOPPLE_MAX_RAD - 0.01);
});

test('Destructible skyscraper / villa pillars choose VERTICAL_CRUSH on symmetric damage and crush cars inside footprint', () => {
  const tower = createDestructibleStructure(
    'tower-a',
    'SKYSCRAPER',
    100,
    0,
    100,
    16,
    60,
    16,
    createStandardCornerPillars(16, 16)
  );
  assert.equal(tower.pillars[0].maxHp, 180);

  // Damage all 4 corners evenly in two waves so lean stays balanced near 0 -> VERTICAL_CRUSH!
  for (let i = 0; i < 4; i++) damagePillar(tower, i, 120);
  for (let i = 0; i < 4; i++) damagePillar(tower, i, 120);
  assert.equal(tower.phase, 'COLLAPSE_WARNING');
  assert.equal(tower.collapseMode, 'VERTICAL_CRUSH');

  stepDestructibleStructure(tower, COLLAPSE_WARNING_SECONDS + 0.1);
  assert.equal(tower.phase, 'FALLING');
  const hit = evaluateStructureCrushDamage(tower, 102, 1.0, 101);
  assert.equal(hit.hit, true);
  assert.equal(hit.damage, 65);
  const safeOutside = evaluateStructureCrushDamage(tower, 160, 1.0, 160);
  assert.equal(safeOutside.hit, false);
});
