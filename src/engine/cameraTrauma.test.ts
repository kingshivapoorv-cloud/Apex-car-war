import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CAMERA_CUT_PRESETS,
  addImpactTrauma,
  createCameraTraumaState,
  resetCameraTrauma,
  sampleTraumaOffset,
  stepCameraTrauma,
} from './cameraTrauma';

test('CameraTraumaSystem has strictly zero idle wobble when no impacts fire', () => {
  const s = createCameraTraumaState();
  const out = { ox: 99, oy: 99, oz: 99, roll: 99 };
  sampleTraumaOffset(s, CAMERA_CUT_PRESETS.MACRO_WEAPON_CLOSEUP, out);
  assert.equal(out.ox, 0);
  assert.equal(out.oy, 0);
  assert.equal(out.oz, 0);
  assert.equal(out.roll, 0);

  stepCameraTrauma(s, 0.016);
  sampleTraumaOffset(s, CAMERA_CUT_PRESETS.WIDE_ACTION_TRACK, out);
  assert.equal(s.trauma, 0);
  assert.equal(out.ox, 0);
  assert.equal(out.roll, 0);
});

test('CameraTraumaSystem applies quadratic punch on impact and decays crisply to 0', () => {
  const s = createCameraTraumaState();
  addImpactTrauma(s, 0.85);
  assert.equal(s.trauma, 0.85);

  const sq = stepCameraTrauma(s, 0.016);
  assert.ok(sq > 0.5 && sq < 0.75);
  const out = { ox: 0, oy: 0, oz: 0, roll: 0 };
  sampleTraumaOffset(s, CAMERA_CUT_PRESETS.WIDE_ACTION_TRACK, out);
  assert.ok(Math.abs(out.ox) > 0 || Math.abs(out.oy) > 0);

  // After ~0.25s with decay 4.2/s, trauma settles cleanly back to exactly 0
  for (let i = 0; i < 15; i++) stepCameraTrauma(s, 0.02);
  assert.equal(s.trauma, 0);
  sampleTraumaOffset(s, CAMERA_CUT_PRESETS.WIDE_ACTION_TRACK, out);
  assert.equal(out.ox, 0);
  assert.equal(out.oy, 0);
  assert.equal(out.roll, 0);

  addImpactTrauma(s, 0.5);
  resetCameraTrauma(s);
  assert.equal(s.trauma, 0);
});
