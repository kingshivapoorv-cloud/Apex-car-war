import test from 'node:test';
import assert from 'node:assert/strict';
import {
  REPAIR_MIN_ELBOW_Y,
  solveRepairHandPose,
} from './repairChoreography';

test('6-DOF Repair Hand executes all 5 choreographed stages cleanly across p=0..1', () => {
  assert.equal(solveRepairHandPose(0, false).stage, 'STOWED');
  assert.equal(solveRepairHandPose(0.06, true).stage, 'STAGE_1_UNFOLD_SCAN');
  assert.equal(solveRepairHandPose(0.06, true).scanActive, true);

  const s2 = solveRepairHandPose(0.24, true);
  assert.equal(s2.stage, 'STAGE_2_HOOD_WELD');
  assert.equal(s2.arcActive, true);
  assert.ok(s2.hoodSmokeScale < 0.6);

  const s3 = solveRepairHandPose(0.52, true);
  assert.equal(s3.stage, 'STAGE_3_RIGHT_FENDER');
  assert.equal(s3.headlightRestored, true);

  const s4 = solveRepairHandPose(0.72, true);
  assert.equal(s4.stage, 'STAGE_4_ROOF_LEFT_NANITE');
  assert.ok(s4.naniteWaveProgress > 0.4 && s4.naniteWaveProgress < 0.6);

  const s5 = solveRepairHandPose(0.99, true);
  assert.equal(s5.stage, 'STAGE_5_FLOURISH_STOW');
  assert.equal(s5.fingerSpread, 0);
  assert.ok(s5.hatchAngleRad < 0.08, 'hatch must slam flush near p=1.0');
});

test('6-DOF Repair Hand maintains strict roof clearance during all working stages', () => {
  for (let p = 0.12; p <= 0.88; p += 0.02) {
    const pose = solveRepairHandPose(p, true);
    assert.ok(
      pose.elbowY >= REPAIR_MIN_ELBOW_Y - 1e-4,
      `elbowY=${pose.elbowY} clipped roof clearance (${REPAIR_MIN_ELBOW_Y}) at p=${p.toFixed(2)}`
    );
  }
});
