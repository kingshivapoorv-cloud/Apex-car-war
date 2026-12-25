import test from 'node:test';
import assert from 'node:assert/strict';
import {
  LASER_HELIX_SPEC,
  VULCAN_SPRING,
  WRECK_BOUNCE_DAMPING,
  WRECK_GRAVITY,
  getLaserTierSpec,
  stepSpring1D,
  stepWreckGravity,
} from './weaponPhysics';

test('Vulcan recoil spring slams sharply to -0.34 and returns smoothly to 0', () => {
  const s = { pos: VULCAN_SPRING.barrelKickZ, vel: 0 };
  let minPos = s.pos;
  for (let i = 0; i < 60; i++) {
    stepSpring1D(s, 0, VULCAN_SPRING.stiffness, VULCAN_SPRING.damping, 1 / 60);
    if (s.pos < minPos) minPos = s.pos;
  }
  assert.equal(minPos, -0.34);
  assert.ok(Math.abs(s.pos) < 0.02, `expected settled barrel near 0, got ${s.pos}`);
});

test('4-Tier Thermal-Plasma Laser escalates Red -> Yellow -> Purple -> Electric Blue Vortex', () => {
  const t1 = getLaserTierSpec(0.1);
  assert.equal(t1.tier, 1);
  assert.equal(t1.outerHex, '#ff1a24');
  assert.equal(t1.carriageRecoilZ, -0.12);
  assert.equal(t1.showHelixVortex, false);

  const t2 = getLaserTierSpec(0.4);
  assert.equal(t2.tier, 2);
  assert.equal(t2.outerHex, '#ffd426');
  assert.equal(t2.carriageRecoilZ, -0.22);

  const t3 = getLaserTierSpec(0.7);
  assert.equal(t3.tier, 3);
  assert.equal(t3.outerHex, '#a824ff');
  assert.equal(t3.carriageRecoilZ, -0.34);

  const t4 = getLaserTierSpec(0.95);
  assert.equal(t4.tier, 4);
  assert.equal(t4.coreRadius, 0.58);
  assert.equal(t4.outerRadius, 1.05);
  assert.equal(t4.outerHex, '#0077ff');
  assert.equal(t4.outerSecondaryHex, '#00e5ff');
  assert.equal(t4.mistHex, '#4de1ff');
  assert.equal(t4.carriageRecoilZ, -0.48);
  assert.equal(t4.showHelixVortex, true);
  assert.equal(t4.showSwirlingMist, true);
  assert.equal(LASER_HELIX_SPEC.turns, 6);
  assert.equal(LASER_HELIX_SPEC.baseRadius, 1.25);
});

test('Destroyed enemy wrecks obey strict downward gravity g=-24.0 with bounce damping 0.32', () => {
  assert.equal(WRECK_GRAVITY, -24.0);
  assert.equal(WRECK_BOUNCE_DAMPING, 0.32);

  let y = 0.5;
  let vy = 7.0;
  let maxY = y;
  let bouncedCount = 0;
  for (let i = 0; i < 120; i++) {
    const r = stepWreckGravity(y, vy, 0, 1 / 60);
    y = r.y;
    vy = r.vy;
    if (y > maxY) maxY = y;
    if (r.bounced) bouncedCount++;
  }
  assert.ok(maxY > 1.2 && maxY < 1.8, `expected crisp realistic arc, got ${maxY}`);
  assert.ok(bouncedCount >= 1, 'expected at least one damped ground bounce');
  assert.equal(y, 0, 'wreck must rest solidly on ground y=0');
  assert.equal(vy, 0);
});
