import test from 'node:test';
import assert from 'node:assert/strict';
import {
  FULL_DAY_DURATION_S,
  getCinematicDayPhase,
  lerpColorHex,
  resolvePhaseForMode,
  sampleDayNightState,
} from './dayNightCycle';

test('dayNightCycle wraps smoothly across 240s continuous auto loop', () => {
  assert.equal(FULL_DAY_DURATION_S, 240);
  const p0 = resolvePhaseForMode('auto', 0);
  const pWrap = resolvePhaseForMode('auto', 240);
  assert.equal(p0, pWrap);
  assert.equal(resolvePhaseForMode('day', 100), 0.5);
  assert.equal(resolvePhaseForMode('sunset', 100), 0.76);
  assert.equal(resolvePhaseForMode('night', 100), 0.04);
});

test('dayNightCycle toggles night lights on at night, off at bright midday, and tracks sunset factor', () => {
  const day = sampleDayNightState(0.5);
  const sunset = sampleDayNightState(0.76);
  const night = sampleDayNightState(0.04);
  assert.ok(day.activeKeyIntensity > 1.2 && day.sunElevation > 0.5 && day.nightFactor < 0.15);
  assert.ok(sunset.sunsetFactor > 0.5);
  assert.ok(night.nightFactor > 0.8 && night.moonElevation > 0.5 && night.activeKeyIntensity > 0.5);
  assert.equal(lerpColorHex('#000000', '#ffffff', 0.5), '#808080');
});

test('cinematic day phase advances from twilight (Act 1) through golden sunset into starlit night (Act 3)', () => {
  const act1 = getCinematicDayPhase(10);
  const act3 = getCinematicDayPhase(175);
  assert.notEqual(act1, act3);
});
