import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SPEED_BLUR_MAX_FOV_BOOST,
  computeSpeedFovBoost,
  computeSpeedIntensity,
} from './SpeedBlurOverlay';

test('SpeedBlurOverlay ramps cleanly from 150 to 250+ KM/H and boosts FOV up to +18 degrees', () => {
  assert.equal(computeSpeedIntensity(0, false), 0);
  assert.equal(computeSpeedIntensity(150, false), 0);
  assert.ok(Math.abs(computeSpeedIntensity(200, false) - 0.5) < 1e-6);
  assert.equal(computeSpeedIntensity(250, false), 1);
  assert.equal(computeSpeedIntensity(320, false), 1);

  // Boost floors intensity to at least 0.55 even from low speed
  assert.equal(computeSpeedIntensity(80, true), 0.55);
  assert.equal(computeSpeedIntensity(260, true), 1);

  assert.equal(computeSpeedFovBoost(0), 0);
  assert.equal(computeSpeedFovBoost(0.5), SPEED_BLUR_MAX_FOV_BOOST * 0.5);
  assert.equal(computeSpeedFovBoost(1), SPEED_BLUR_MAX_FOV_BOOST);
});
