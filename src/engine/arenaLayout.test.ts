import test from 'node:test';
import assert from 'node:assert/strict';
import {
  F1_ARENA,
  MARBLE_DOME,
  PALACE_CORE_HALF,
  WING_PALACES,
  createMarblePillars,
  getStuntDamageMultiplier,
  isInsideF1Arena,
  isInsidePitLane,
  isOnBoostPad,
  sampleBankedBowl,
  sampleMarbleDomeHeight,
  sampleStuntRamp,
  stepLoopTraversal,
} from './arenaLayout';
import { resetHapticThrottles, triggerHaptic } from './haptics';
import { ACTIVE_VILLAIN_PACK, VILLAIN_CLASSES } from './villainClasses';

test('Grand Central Palace (260x260) has 92u super-dome, 24 gold ribs, 28u arches, 4 wing domes, and 16 fluted pillars', () => {
  assert.equal(PALACE_CORE_HALF, 130);
  assert.equal(MARBLE_DOME.domeHeight, 92);
  assert.equal(MARBLE_DOME.ribCount, 24);
  assert.equal(MARBLE_DOME.archWidth, 28);
  assert.equal(MARBLE_DOME.plinthHeight, 2.0);
  assert.equal(WING_PALACES.length, 4);
  for (const w of WING_PALACES) {
    assert.equal(w.domeHeight, 48);
  }

  const pillars = createMarblePillars();
  assert.equal(pillars.length, MARBLE_DOME.pillarCount);
  assert.equal(sampleMarbleDomeHeight(0, 0), MARBLE_DOME.plinthHeight);

  const rampMid = sampleMarbleDomeHeight(0, MARBLE_DOME.plinthRadius + MARBLE_DOME.rampLength * 0.5);
  assert.ok(rampMid > 0.4 && rampMid < MARBLE_DOME.plinthHeight);

  const eastRampMid = sampleMarbleDomeHeight(
    MARBLE_DOME.eastLaunchRamp.startX + MARBLE_DOME.eastLaunchRamp.length * 0.5,
    0
  );
  assert.ok(eastRampMid > MARBLE_DOME.plinthHeight && eastRampMid < MARBLE_DOME.eastLaunchRamp.endY);

  for (const p of pillars) {
    assert.ok(Math.abs(p.x) > 14 || Math.abs(p.z) > 14);
  }
});

test('Expanded F1 Stunt Arena at (640, 380) handles bounds, pit lane, boost pads, and Aerial Overdrive damage', () => {
  assert.equal(F1_ARENA.centerX, 640);
  assert.equal(F1_ARENA.centerZ, 380);
  assert.equal(isInsideF1Arena(F1_ARENA.centerX, F1_ARENA.centerZ), true);
  assert.equal(isInsidePitLane(F1_ARENA.pitLane.x, F1_ARENA.pitLane.z), true);
  assert.equal(isOnBoostPad(F1_ARENA.boostPads[0].x, F1_ARENA.boostPads[0].z), true);
  assert.equal(getStuntDamageMultiplier(true), 1.35);
  assert.equal(getStuntDamageMultiplier(false), 1.0);
});

test('360-degree vertical loop completes smoothly with inverted crown and clean exit', () => {
  const mid = stepLoopTraversal(0.5, 42, 0.0);
  assert.ok(mid.y > F1_ARENA.loop.radius * 1.9);
  assert.ok(Math.abs(mid.pitchRad - Math.PI) < 0.01);

  let prog = 0;
  let completed = false;
  for (let i = 0; i < 400; i++) {
    const step = stepLoopTraversal(prog, 45, 0.02);
    prog = step.progress;
    if (step.completed) {
      completed = true;
      break;
    }
  }
  assert.equal(completed, true);
});

test('parabolic sky jump, corkscrew kicker, and banked bowl solve cleanly', () => {
  const j = F1_ARENA.skyJumps[0];
  const entry = sampleStuntRamp(j.x, j.z + j.len * 0.45);
  const lip = sampleStuntRamp(j.x, j.z - j.len * 0.45);
  assert.equal(entry.kind, 'sky-jump');
  assert.ok(lip.height > entry.height && lip.slopeVy > 0.3);

  const ck = F1_ARENA.corkscrew;
  const ckLip = sampleStuntRamp(ck.x + ck.len * 0.4, ck.z);
  assert.equal(ckLip.kind, 'corkscrew');
  assert.ok(ckLip.rollTorque > 5);

  const b = F1_ARENA.bowl;
  const wall = sampleBankedBowl(b.x + b.radius * 0.85, b.z);
  assert.equal(wall.inside, true);
  assert.ok(wall.height > 2 && wall.bankAngleRad > 0.25);
});

test('villain fleet includes all 4 distinct high-contrast classes and safe haptics toggle', () => {
  assert.ok(ACTIVE_VILLAIN_PACK.length >= 5 && ACTIVE_VILLAIN_PACK.length <= 7);
  const unique = new Set(ACTIVE_VILLAIN_PACK);
  assert.equal(unique.size, 4);
  assert.ok(VILLAIN_CLASSES.juggernaut.scale > VILLAIN_CLASSES.striker.scale);
  assert.ok(VILLAIN_CLASSES.stalker.scale > VILLAIN_CLASSES.rocketeer.scale);

  resetHapticThrottles();
  assert.equal(triggerHaptic('vulcan-shot', false, 1000), false);
});
