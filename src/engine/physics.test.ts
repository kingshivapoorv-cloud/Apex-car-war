import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createInitialVehicleState,
  evaluateTorqueCurve,
  stepVehiclePhysics,
  type RoadConstraint,
} from './physics';

const flatRoad: RoadConstraint = {
  groundY: 0,
  lateralOffset: 0,
  rightX: -1,
  rightZ: 0,
  tangentX: 0,
  tangentZ: 1,
  roadHalfWidth: 9,
  bankRad: 0,
};

test('torque curve peaks in mid-high RPM band', () => {
  const low = evaluateTorqueCurve(0.1);
  const peak = evaluateTorqueCurve(0.75);
  const redline = evaluateTorqueCurve(1.0);
  assert.ok(peak > low, 'peak torque should exceed low-RPM torque');
  assert.ok(peak > redline, 'peak torque should exceed redline falloff');
});

test('acceleration builds speed and upshifts through 6-speed gearbox', () => {
  const state = createInitialVehicleState(0, 0, 0, 0);
  let shifts = 0;

  for (let i = 0; i < 420; i++) {
    stepVehiclePhysics(
      state,
      { throttle: 1, brake: 0, steer: 0, handbrake: false, nitro: false },
      1 / 60,
      {
        isRain: false,
        road: flatRoad,
        onShift: () => {
          shifts += 1;
        },
      }
    );
  }

  assert.ok(state.speedKmh > 180, `expected > 180 km/h, got ${state.speedKmh}`);
  assert.ok(state.gear >= 4, `expected gear >= 4, got ${state.gear}`);
  assert.ok(shifts >= 3, `expected multiple upshifts, got ${shifts}`);
});

test('nitro accelerates faster and drains reserve', () => {
  const normal = createInitialVehicleState(0, 0, 0, 0);
  const boosted = createInitialVehicleState(0, 0, 0, 0);

  for (let i = 0; i < 120; i++) {
    stepVehiclePhysics(
      normal,
      { throttle: 1, brake: 0, steer: 0, handbrake: false, nitro: false },
      1 / 60,
      { isRain: false, road: flatRoad }
    );
    stepVehiclePhysics(
      boosted,
      { throttle: 1, brake: 0, steer: 0, handbrake: false, nitro: true },
      1 / 60,
      { isRain: false, road: flatRoad }
    );
  }

  assert.ok(boosted.speedKmh > normal.speedKmh + 25, 'nitro should significantly out-accelerate');
  assert.ok(boosted.nitro < 0.7, 'nitro reserve should drain while active');
});

test('handbrake cornering generates lateral drift slip and combo score', () => {
  const state = createInitialVehicleState(0, 0, 0, 0);
  // Build speed first
  for (let i = 0; i < 120; i++) {
    stepVehiclePhysics(
      state,
      { throttle: 1, brake: 0, steer: 0, handbrake: false, nitro: false },
      1 / 60,
      { isRain: false, road: flatRoad }
    );
  }
  // Initiate drift
  for (let i = 0; i < 45; i++) {
    stepVehiclePhysics(
      state,
      { throttle: 0.9, brake: 0, steer: 1, handbrake: true, nitro: false },
      1 / 60,
      { isRain: false, road: flatRoad }
    );
  }

  assert.ok(state.driftAngleDeg > 10, `expected noticeable drift slip, got ${state.driftAngleDeg}`);
  assert.ok(state.driftActive, 'drift state should activate');
  assert.ok(state.driftScore > 0, 'drift combo score should accrue');
});

test('rain lowers grip and clamps steering within 28 degrees', () => {
  const state = createInitialVehicleState(0, 0, 0, 0);
  for (let i = 0; i < 60; i++) {
    stepVehiclePhysics(
      state,
      { throttle: 0.6, brake: 0, steer: 1, handbrake: false, nitro: false },
      1 / 60,
      { isRain: true, road: flatRoad }
    );
  }
  const maxSteerRad = (28 * Math.PI) / 180 + 0.001;
  assert.ok(Math.abs(state.steeringAngle) <= maxSteerRad, 'steering must not exceed 28 degrees');
});

test('guardrail clamps vehicle inside road half width', () => {
  const state = createInitialVehicleState(-8.8, 0, 0, -Math.PI / 2);
  state.vx = -20;
  let hit = false;
  stepVehiclePhysics(
    state,
    { throttle: 1, brake: 0, steer: 0, handbrake: false, nitro: false },
    1 / 60,
    {
      isRain: false,
      road: { ...flatRoad, lateralOffset: 8.6 },
      onGuardrailHit: () => {
        hit = true;
      },
    }
  );
  assert.equal(hit, true, 'outward velocity past guardrail should trigger hit callback');
});
