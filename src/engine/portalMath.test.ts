import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PORTAL_EXIT_SPEED_KMH,
  PORTAL_SPAWN_DISTANCE,
  PORTAL_TRANSITION_DURATION_S,
  samplePortalTransition,
} from './portalMath';

test('Portal transition phases cover 0.00 -> 1.65s with exact breach flash & exit speed', () => {
  assert.equal(PORTAL_TRANSITION_DURATION_S, 1.65);
  assert.equal(PORTAL_SPAWN_DISTANCE, 18.0);
  assert.equal(PORTAL_EXIT_SPEED_KMH, 115.0);

  const open = samplePortalTransition(0.2);
  assert.equal(open.phase, 'OPENING');
  assert.ok(open.entryPortalScale > 0.2);
  assert.equal(open.shouldResetWorld, false);

  const accel = samplePortalTransition(0.8);
  assert.equal(accel.phase, 'ACCELERATING');
  assert.ok(accel.carAdvanceDist > 3.0 && accel.afterburnerIntensity > 0.9);
  assert.ok(accel.fov > 60 && accel.fov < 84);

  const breach = samplePortalTransition(1.22);
  assert.equal(breach.phase, 'BREACH_FLASH');
  assert.equal(breach.shouldResetWorld, true);
  assert.ok(breach.warpFlashAlpha > 0.8);

  const end = samplePortalTransition(1.65);
  assert.equal(end.phase, 'COMPLETE');
  assert.equal(Math.round(end.fov), 62);
  assert.equal(end.exitPortalScale, 0);
  assert.equal(end.widescreenBarSlide, 1);
  assert.equal(end.hudRevealAlpha, 1);
});
