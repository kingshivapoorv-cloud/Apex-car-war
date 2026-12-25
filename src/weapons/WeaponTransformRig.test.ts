import test from 'node:test';
import assert from 'node:assert/strict';
import {
  RAILGUN_BLOOM_PART_COUNT,
  WEAPON_DEPLOY_DURATION_S,
  WEAPON_RETRACT_DURATION_S,
  createWeaponTransformState,
  requestWeaponSwitch,
  sampleRailgunBloomPartPose,
  stepWeaponTransformState,
} from './WeaponTransformRig.ts';

test('weapon switch executes clean 2-phase RETRACTING (0.28s) -> DEPLOYING (0.34s) -> ACTIVE', () => {
  const s = createWeaponTransformState('vulcan');
  requestWeaponSwitch(s, 'laser');
  assert.equal(s.phase, 'RETRACTING');

  for (let i = 0; i < 15; i++) stepWeaponTransformState(s, 0.02); // 0.30s > 0.28s
  assert.equal(s.phase, 'DEPLOYING');
  assert.equal(s.currentWeapon, 'laser');

  for (let i = 0; i < 20; i++) stepWeaponTransformState(s, 0.02); // +0.40s > 0.34s
  assert.equal(s.phase, 'ACTIVE');
  assert.equal(s.railgunBloom, 1);
  assert.equal(WEAPON_RETRACT_DURATION_S, 0.28);
  assert.equal(WEAPON_DEPLOY_DURATION_S, 0.34);
});

test('48-part cuboid railgun bloom expands outward during mid-bloom and leads at breech', () => {
  const breechMid = sampleRailgunBloomPartPose(0, 0.5);
  const muzzleMid = sampleRailgunBloomPartPose(RAILGUN_BLOOM_PART_COUNT - 1, 0.5);
  const breechClosed = sampleRailgunBloomPartPose(0, 0);
  const breechOpen = sampleRailgunBloomPartPose(0, 1);

  assert.ok(Math.abs(breechMid.x) > Math.abs(muzzleMid.x));
  assert.ok(Math.abs(breechOpen.x) > Math.abs(breechClosed.x));
  assert.ok(breechOpen.z < muzzleMid.z);
});
