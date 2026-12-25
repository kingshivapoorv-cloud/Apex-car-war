import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ROCKET_OVERDRIVE_HOLD_S,
  ROCKET_OVERDRIVE_STAGGER_S,
  ROCKET_OVERDRIVE_TRAUMA,
  ROCKET_RELOAD_TOTAL_S,
  ROCKET_TUBE_LOCAL_OFFSETS,
  computeOverdriveLaunchSchedule,
  createRocketLauncherState,
  fireAllSixRockets,
  fireRocketSalvo,
  sampleReloadArmPose,
  stepRocketLauncher,
} from './rocketLauncher';

test('6-tube rocket launcher fires 3 twin-salvos (0&1 -> 2&3 -> 4&5) and auto-triggers 2.4s 3-cycle reload', () => {
  assert.equal(ROCKET_TUBE_LOCAL_OFFSETS.length, 6);
  const s = createRocketLauncherState();
  assert.equal(s.ammo, 6);

  const a = fireRocketSalvo(s);
  assert.equal(a.fired, true);
  assert.deepEqual(a.tubes, [0, 1]);
  assert.equal(s.ammo, 4);
  assert.equal(a.triggeredReload, false);

  stepRocketLauncher(s, 0.6);
  const b = fireRocketSalvo(s);
  assert.deepEqual(b.tubes, [2, 3]);
  assert.equal(s.ammo, 2);

  stepRocketLauncher(s, 0.6);
  const c = fireRocketSalvo(s);
  assert.deepEqual(c.tubes, [4, 5]);
  assert.equal(s.ammo, 0);
  assert.equal(c.triggeredReload, true);
  assert.equal(s.reloading, true);

  let clunks = 0;
  let finished = false;
  for (let i = 0; i < 60; i++) {
    const r = stepRocketLauncher(s, 0.05);
    if (r.clunkPairIndex >= 0) clunks++;
    if (r.finishedReload) finished = true;
  }
  assert.equal(clunks, 3);
  assert.equal(finished, true);
  assert.equal(s.ammo, 6);
  assert.equal(s.reloading, false);
  assert.ok(Math.abs(ROCKET_RELOAD_TOTAL_S - 2.4) < 1e-6);
});

test('fireAllSixRockets overdrive salvo dumps all 6 loaded tubes at once and triggers immediate reload', () => {
  assert.equal(ROCKET_OVERDRIVE_HOLD_S, 0.55);
  assert.equal(ROCKET_OVERDRIVE_TRAUMA, 0.95);
  const s = createRocketLauncherState();
  const ov = fireAllSixRockets(s);
  assert.equal(ov.fired, true);
  assert.deepEqual(ov.tubes, [0, 1, 2, 3, 4, 5]);
  assert.equal(s.ammo, 0);
  assert.equal(ov.triggeredReload, true);
  assert.equal(s.reloading, true);
});

test('sampleReloadArmPose hides when idle and grips fresh rockets during reload ram stroke', () => {
  assert.equal(sampleReloadArmPose(false, 0).visible, false);
  const pick = sampleReloadArmPose(true, 0.18);
  assert.equal(pick.visible, true);
  assert.equal(pick.holdingRockets, true);
  const ram = sampleReloadArmPose(true, 0.6);
  assert.ok(ram.ramOffsetZ > -0.2);
});

test('computeOverdriveLaunchSchedule staggers all 6 rockets at 25ms increments', () => {
  assert.equal(ROCKET_OVERDRIVE_STAGGER_S, 0.025);
  const sched = computeOverdriveLaunchSchedule([0, 1, 2, 3, 4, 5]);
  assert.equal(sched.length, 6);
  assert.ok(Math.abs(sched[0].delayS - 0.0) < 1e-6);
  assert.ok(Math.abs(sched[1].delayS - 0.025) < 1e-6);
  assert.ok(Math.abs(sched[5].delayS - 0.125) < 1e-6);
});
