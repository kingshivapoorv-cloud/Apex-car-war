export interface VehicleInput {
  throttle: number; // 0..1
  brake: number; // 0..1
  steer: number; // -1 (left) .. +1 (right)
  handbrake: boolean;
  nitro: boolean;
}

export interface VehicleState {
  x: number;
  y: number;
  z: number;
  yaw: number; // radians, 0 faces +Z
  vx: number;
  vz: number;
  speedMs: number;
  speedKmh: number;
  forwardSpeed: number;
  lateralSpeed: number;
  steeringAngle: number; // radians, max 28 deg
  wheelSpin: number; // radians accumulated
  rpm: number; // 0..1 normalized
  gear: number; // -1 = R, 0 = N, 1..6
  gearLabel: string;
  shiftCooldown: number;
  shiftFlash: number; // transient pop/flame timer
  nitro: number; // 0..1
  nitroActive: boolean;
  pitch: number; // suspension squat/dive
  roll: number; // suspension body roll
  driftAngleDeg: number;
  driftActive: boolean;
  driftScore: number;
  driftBankTimer: number;
  lastDriftCombo: number;
  cameraTrauma: number;
}

export interface RoadConstraint {
  groundY: number;
  lateralOffset: number;
  rightX: number;
  rightZ: number;
  tangentX: number;
  tangentZ: number;
  roadHalfWidth: number;
  bankRad: number;
}

const MAX_STEER_RAD = (28 * Math.PI) / 180;
const GEAR_MAX_SPEED_MS = [0, 21, 34, 48, 62, 76, 94]; // 6th ~ 338 km/h with nitro headroom
const REVERSE_MAX_SPEED_MS = 18;
const WHEEL_RADIUS = 0.36;

export function createInitialVehicleState(x = 0, y = 0, z = 0, yaw = Math.PI / 2): VehicleState {
  return {
    x,
    y,
    z,
    yaw,
    vx: 0,
    vz: 0,
    speedMs: 0,
    speedKmh: 0,
    forwardSpeed: 0,
    lateralSpeed: 0,
    steeringAngle: 0,
    wheelSpin: 0,
    rpm: 0.14,
    gear: 1,
    gearLabel: 'N',
    shiftCooldown: 0,
    shiftFlash: 0,
    nitro: 1,
    nitroActive: false,
    pitch: 0,
    roll: 0,
    driftAngleDeg: 0,
    driftActive: false,
    driftScore: 0,
    driftBankTimer: 0,
    lastDriftCombo: 0,
    cameraTrauma: 0,
  };
}

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * clamp(t, 0, 1);
}

// Torque curve peaking between 55% and 88% RPM for authentic supercar pull
export function evaluateTorqueCurve(rpm: number): number {
  const r = clamp(rpm, 0, 1);
  if (r < 0.25) return 0.58 + r * 1.1;
  if (r < 0.82) return 0.855 + (r - 0.25) * 0.42;
  return Math.max(0.72, 1.09 - (r - 0.82) * 1.9);
}

export interface PhysicsStepOptions {
  isRain: boolean;
  road: RoadConstraint;
  onShift?: (gearLabel: string) => void;
  onGuardrailHit?: (impactStrength: number) => void;
  onDriftCompleted?: (comboScore: number) => void;
}

export function stepVehiclePhysics(
  state: VehicleState,
  input: VehicleInput,
  rawDt: number,
  options: PhysicsStepOptions
): void {
  const dt = Math.min(Math.max(rawDt, 0.0001), 0.05);
  const { isRain, road } = options;

  // Forward & right unit vectors on XZ plane (car faces +Z at yaw=0)
  const fx = Math.sin(state.yaw);
  const fz = Math.cos(state.yaw);
  const rx = -fz; // right-hand side of car (+X is left when facing +Z) -> Wait:
  // With yaw=0, fwd=(0,0,1). Right in world (looking toward +Z with +Y up) is (-1,0,0)!
  // Let's verify: cross((0,0,1), (0,1,0)) = (-1, 0, 0). Correct!
  const rz = fx;

  let forwardVel = state.vx * fx + state.vz * fz;
  let lateralVel = state.vx * rx + state.vz * rz;

  const speedAbs = Math.hypot(state.vx, state.vz);
  const gripMultiplier = isRain ? 0.82 : 1.0; // -18% grip in rain

  // Progressive analog steering curve (gentle center, sharp full lock) + speed-sensitive damping
  const progSteer = Math.sign(input.steer) * Math.pow(Math.abs(input.steer), 1.45);
  const steerSpeedFactor = 1.0 - clamp(speedAbs / 108, 0, 0.52);
  const targetSteer = -progSteer * MAX_STEER_RAD * steerSpeedFactor;
  // Positive yaw rotates +Z toward +X (left in screen-space looking along +Z)
  state.steeringAngle = lerp(state.steeringAngle, targetSteer, 1 - Math.exp(-12 * dt));

  // Nitro boost logic
  const wantsNitro = input.nitro && state.nitro > 0.04 && input.throttle > 0.1 && forwardVel > -1;
  state.nitroActive = wantsNitro;
  if (wantsNitro) {
    state.nitro = Math.max(0, state.nitro - 0.28 * dt);
    state.cameraTrauma = Math.max(state.cameraTrauma, 0.08);
  } else {
    // Slowly recharge nitro + faster while drifting
    const rechargeRate = state.driftActive ? 0.16 : 0.065;
    state.nitro = Math.min(1, state.nitro + rechargeRate * dt);
  }

  // Gearbox & torque calculation
  state.shiftCooldown = Math.max(0, state.shiftCooldown - dt);
  state.shiftFlash = Math.max(0, state.shiftFlash - dt);

  const prevGear = state.gear;
  if (forwardVel < -0.8 && input.brake > 0.1 && input.throttle < 0.1) {
    state.gear = -1;
  } else if (speedAbs < 0.4 && input.throttle < 0.05 && input.brake < 0.05) {
    state.gear = 0;
  } else {
    if (state.gear <= 0) state.gear = 1;
    if (state.shiftCooldown <= 0) {
      const maxForGear = GEAR_MAX_SPEED_MS[state.gear];
      if (state.gear < 6 && forwardVel > maxForGear * 0.91) {
        state.gear += 1;
        state.shiftCooldown = 0.22;
        state.shiftFlash = 0.18;
        options.onShift?.(String(state.gear));
      } else if (state.gear > 1 && forwardVel < GEAR_MAX_SPEED_MS[state.gear - 1] * 0.72) {
        state.gear -= 1;
        state.shiftCooldown = 0.18;
        options.onShift?.(String(state.gear));
      }
    }
  }

  if (state.gear === -1) state.gearLabel = 'R';
  else if (state.gear === 0) state.gearLabel = 'N';
  else state.gearLabel = String(state.gear);

  if (prevGear !== state.gear && state.gear >= 1 && prevGear >= 1) {
    state.pitch -= 0.025; // crisp shift kick
  }

  // Compute normalized RPM (0..1)
  let targetRpm = 0.14;
  if (state.gear === 0) {
    targetRpm = 0.14 + input.throttle * 0.65;
  } else if (state.gear === -1) {
    targetRpm = clamp(0.18 + (Math.abs(forwardVel) / REVERSE_MAX_SPEED_MS) * 0.76, 0.18, 0.95);
  } else {
    const gMin = state.gear === 1 ? 0 : GEAR_MAX_SPEED_MS[state.gear - 1] * 0.56;
    const gMax = GEAR_MAX_SPEED_MS[state.gear];
    const ratio = clamp((forwardVel - gMin) / Math.max(8, gMax - gMin), 0, 1);
    targetRpm = clamp(0.24 + ratio * 0.74, 0.14, 0.99);
  }
  state.rpm = lerp(state.rpm, targetRpm, 1 - Math.exp(-10 * dt));

  const torqueFactor = evaluateTorqueCurve(state.rpm);
  const gearRatioBoost = state.gear >= 1 ? 1.32 - state.gear * 0.085 : 0.75;

  // Longitudinal acceleration / braking / reverse
  let longAccel = 0;
  if (input.throttle > 0.01) {
    const baseAccel = 22.5 * gearRatioBoost * torqueFactor;
    const nitroBoost = state.nitroActive ? 17.5 : 0;
    longAccel += input.throttle * (baseAccel + nitroBoost);
  }
  if (input.brake > 0.01) {
    if (forwardVel > 0.8) {
      longAccel -= input.brake * 34 * gripMultiplier;
    } else {
      longAccel -= input.brake * 12.5;
    }
  }
  if (input.handbrake && Math.abs(forwardVel) > 1.5) {
    longAccel -= Math.sign(forwardVel) * 9.5;
  }

  // Aerodynamic drag & rolling resistance (tuned for 0-200 km/h in ~6.8s, ~328 km/h top)
  const drag = 0.00165 * forwardVel * Math.abs(forwardVel);
  const rollResist = 0.055 * forwardVel;
  forwardVel += (longAccel - drag - rollResist) * dt;

  // Hard speed bounds
  const topSpeedMs = state.nitroActive ? 102 : 91; // ~367 km/h with nitro, ~328 km/h natural
  forwardVel = clamp(forwardVel, -REVERSE_MAX_SPEED_MS, topSpeedMs);

  // Stop tiny creep when idle
  if (input.throttle < 0.01 && input.brake < 0.01 && Math.abs(forwardVel) < 0.22) {
    forwardVel = 0;
  }

  // Yaw turning rate based on steering & speed (handles reverse naturally)
  const dirSign = forwardVel >= -0.2 ? 1 : -1;
  const speedTurnRamp = clamp(speedAbs / 5.5, 0, 1);
  const isDriftingInput = input.handbrake || (Math.abs(input.steer) > 0.55 && Math.abs(lateralVel) > 3.2);
  const yawRate =
    state.steeringAngle *
    2.45 *
    dirSign *
    speedTurnRamp *
    (isDriftingInput ? 1.32 : 1.0);
  state.yaw += yawRate * dt;

  // Rotate velocity vector partially into new heading, keeping slip angle during drift
  const lateralGrip = (input.handbrake ? 2.1 : 8.4) * gripMultiplier;
  const newFx = Math.sin(state.yaw);
  const newFz = Math.cos(state.yaw);
  const newRx = -newFz;
  const newRz = newFx;

  // Compute current world velocity before applying tire grip damping
  const tempVx = forwardVel * fx + lateralVel * rx;
  const tempVz = forwardVel * fz + lateralVel * rz;

  const projFwd = tempVx * newFx + tempVz * newFz;
  let projLat = tempVx * newRx + tempVz * newRz;

  // Apply lateral tire friction (lower when handbraking or in rain -> smooth controllable drifts)
  projLat *= Math.exp(-lateralGrip * dt);

  state.vx = newFx * projFwd + newRx * projLat;
  state.vz = newFz * projFwd + newRz * projLat;

  // Integrate position
  state.x += state.vx * dt;
  state.z += state.vz * dt;

  // Guardrail constraint relative to highway spline
  const maxLat = road.roadHalfWidth - 1.35;
  const latAfter =
    road.lateralOffset +
    (state.vx * dt * road.rightX + state.vz * dt * road.rightZ);

  if (Math.abs(latAfter) > maxLat) {
    const sign = Math.sign(latAfter);
    const excess = Math.abs(latAfter) - maxLat;
    state.x -= road.rightX * sign * excess;
    state.z -= road.rightZ * sign * excess;

    const outwardSpeed = state.vx * (road.rightX * sign) + state.vz * (road.rightZ * sign);
    if (outwardSpeed > 0) {
      // Bounce softly & scrape along guardrail
      state.vx -= road.rightX * sign * outwardSpeed * 1.28;
      state.vz -= road.rightZ * sign * outwardSpeed * 1.28;
      state.vx *= 0.94;
      state.vz *= 0.94;

      if (outwardSpeed > 2.5) {
        const strength = clamp(outwardSpeed / 18, 0.2, 1.0);
        state.cameraTrauma = Math.min(1, state.cameraTrauma + strength * 0.45);
        options.onGuardrailHit?.(strength);
      }
    }
  }

  // Smooth ground Y matching highway banking
  state.y = lerp(state.y, road.groundY, 1 - Math.exp(-20 * dt));

  // Final metrics
  state.forwardSpeed = state.vx * newFx + state.vz * newFz;
  state.lateralSpeed = state.vx * newRx + state.vz * newRz;
  state.speedMs = Math.hypot(state.vx, state.vz);
  state.speedKmh = state.speedMs * 3.6;

  // Spin wheels proportionally to forward speed
  state.wheelSpin += (state.forwardSpeed / WHEEL_RADIUS) * dt;

  // Suspension pitch (squat under accel, dive under brake) and roll (lateral cornering)
  const targetPitch = clamp((longAccel / 45) * 0.045, -0.045, 0.048);
  const targetRoll = clamp((-state.lateralSpeed * 0.008) - (yawRate * state.speedMs * 0.0022), -0.075, 0.075);
  state.pitch = lerp(state.pitch, targetPitch, 1 - Math.exp(-9 * dt));
  state.roll = lerp(state.roll, targetRoll, 1 - Math.exp(-9 * dt));

  // Drift angle & combo tracking
  const slipAngleRad =
    state.speedMs > 5
      ? Math.atan2(Math.abs(state.lateralSpeed), Math.max(1, Math.abs(state.forwardSpeed)))
      : 0;
  state.driftAngleDeg = (slipAngleRad * 180) / Math.PI;
  const currentlyDrifting = state.speedKmh > 42 && state.driftAngleDeg > 11;

  if (currentlyDrifting) {
    state.driftActive = true;
    state.driftBankTimer = 1.25;
    state.driftScore += (state.driftAngleDeg * state.speedKmh * 0.055) * dt;
  } else if (state.driftBankTimer > 0) {
    state.driftBankTimer -= dt;
    if (state.driftBankTimer <= 0) {
      if (state.driftScore >= 250) {
        state.lastDriftCombo = Math.round(state.driftScore);
        options.onDriftCompleted?.(state.lastDriftCombo);
      }
      state.driftScore = 0;
      state.driftActive = false;
    }
  } else {
    state.driftActive = false;
  }

  // Decay camera shake trauma
  state.cameraTrauma = Math.max(0, state.cameraTrauma - dt * 1.45);
}
