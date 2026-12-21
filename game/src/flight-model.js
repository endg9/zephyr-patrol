// Flight model for the Petrel S-2. Nothing in here knows about the renderer, so it can be flown
// headless in Node: lift from angle of attack, induced and parasite drag, a banked lift vector,
// stall above the critical angle, wheels and water for the ground handling, fuel and damage.
import {
  attitudeFromEuler,
  attitudeToEuler,
  bodyAxes,
  clamp,
  degToRad,
  quatIdentity,
  quatRotateBody,
  radToDeg,
  v3,
  vAdd,
  vCross,
  vDot,
  vLength,
  vNormalize,
  vScale,
  vSub,
} from './mathkit.js';

export const SPEC = {
  name: 'Petrel S-2',
  thrustAccel: 3.9,
  liftGain: 0.0105,
  liftSlope: 4.2,
  stallAngle: degToRad(16.5),
  postStallLift: 0.62,
  cd0: 0.03,
  inducedK: 0.058,
  gearDragDelta: 0.012,
  flapDragDelta: 0.02,
  flapLift: 0.22,
  groundEffectGain: 0.14,
  rollRate: 1.6,
  pitchRate: 0.9,
  yawRate: 0.75,
  rideHeight: 1.9,
  groundPitchMin: 0.16,
  groundPitchMax: 0.26,
  bellyHeight: 1.05,
  maxThrottleRate: 0.42,
  fuelLitres: 145,
  burnIdle: 0.042,
  burnFull: 0.225,
  neverExceed: 125,
  limitLoad: 6.2,
  gravity: 9.81,
};

const UP = v3(0, 1, 0);
const FORWARD = v3(0, 0, 1);
const RIGHT = v3(1, 0, 0);

export function createAircraft({ x = 0, z = 0, y = 0, heading = 270, airspeed = 0, fuel = 1, seed = 1 } = {}) {
  const state = {
    position: v3(x, y, z),
    velocity: v3(0, 0, 0),
    attitude: attitudeFromEuler(degToRad(heading), 0, 0),
    throttle: 0,
    controls: { pitch: 0, roll: 0, yaw: 0, wheelBrakes: false },
    gear: 1,
    gearTarget: 1,
    flaps: 0,
    flapsTarget: 0,
    fuel,
    damage: 0,
    onGround: true,
    surface: 'runway',
    agl: 0,
    groundSpeed: 0,
    airspeed: 0,
    verticalSpeed: 0,
    angleOfAttack: 0,
    loadFactor: 1,
    stalled: false,
    stalledFor: 0,
    spinning: false,
    gouged: false,
    engineRunning: true,
    engineRoughness: 0,
    revolutions: 0,
    slip: 0,
    heading: degToRad(heading),
    pitch: 0,
    roll: 0,
    crashReason: null,
    touchdownReport: null,
    flightTime: 0,
    distanceFlown: 0,
    maxAltitude: 0,
    maxSpeed: 0,
    roughness: 0.65,
    seed,
    effects: { buffet: 0, hardContact: 0, dust: 0, wake: 0 },
  };
  if (airspeed > 0) {
    state.onGround = false;
    const forward = bodyAxes(state.attitude).forward;
    state.velocity = vScale(forward, airspeed);
  }
  return state;
}

/** Where the aircraft sits right now, and how much runway is left in front of the nose. */
export function telemetry(state) {
  const airspeed = state.airspeed;
  return {
    airspeedKt: airspeed * 1.94384,
    groundSpeedKt: state.groundSpeed * 1.94384,
    altitudeMsl: state.position.y,
    altitudeAgl: state.agl,
    verticalSpeedFpm: state.verticalSpeed * 196.85,
    headingDeg: ((radToDeg(state.heading) % 360) + 360) % 360,
    pitchDeg: radToDeg(state.pitch),
    rollDeg: radToDeg(state.roll),
    angleOfAttackDeg: radToDeg(state.angleOfAttack),
    loadFactor: state.loadFactor,
    throttle: state.throttle,
    rpm: state.revolutions,
    fuelFraction: state.fuel,
    fuelLitres: state.fuel * SPEC.fuelLitres,
    damage: state.damage,
    stalled: state.stalled,
    overspeed: airspeed > SPEC.neverExceed * 0.86,
    onGround: state.onGround,
    surface: state.surface,
    gearDown: state.gear > 0.5,
    gearPosition: state.gear,
    flaps: state.flaps,
    slipDeg: radToDeg(state.slip),
    flightTime: state.flightTime,
  };
}

/** One simulation tick. `world` supplies the ground, the surface and the wind. */
export function stepAircraft(state, controls, dt, world) {
  const remaining = Math.min(dt, 0.25);
  let steps = Math.max(1, Math.ceil(remaining / (1 / 120)));
  const h = remaining / steps;
  for (let i = 0; i < steps; i++) integrate(state, controls, h, world);
  return state;
}

function integrate(state, controls, dt, world) {
  const axes = bodyAxes(state.attitude);
  const eulerBefore = attitudeToEuler(state.attitude);
  state.heading = eulerBefore.yaw;
  state.pitch = eulerBefore.pitch;
  state.roll = eulerBefore.roll;

  state.gear += clamp(state.gearTarget - state.gear, -dt / 2.6, dt / 2.6);
  state.flaps += clamp(state.flapsTarget - state.flaps, -dt / 1.6, dt / 1.6);

  if (controls.throttleUp) state.throttle = clamp(state.throttle + SPEC.maxThrottleRate * dt, 0, 1);
  if (controls.throttleDown) state.throttle = clamp(state.throttle - SPEC.maxThrottleRate * dt, 0, 1);
  state.controls = {
    pitch: clamp(controls.pitch, -1, 1),
    roll: clamp(controls.roll, -1, 1),
    yaw: clamp(controls.yaw, -1, 1),
    wheelBrakes: Boolean(controls.wheelBrakes),
  };

  const wind = world.windAt(state.position.x, state.position.z, world.time + dt);
  const air = vSub(state.velocity, wind);
  const speed = vLength(air);
  const vhat = speed > 1e-4 ? vScale(air, 1 / speed) : axes.forward;
  const airspeed = vDot(air, axes.forward);
  state.airspeed = airspeed;
  state.groundSpeed = vLength(state.velocity);

  const angleOfAttack = Math.asin(clamp(-vDot(vhat, axes.up), -1, 1));
  state.angleOfAttack = angleOfAttack;
  const stallLimit = SPEC.stallAngle * (1 + state.flaps * 0.12);
  const lifting = Math.abs(angleOfAttack) < stallLimit;
  let liftCoefficient = SPEC.liftSlope * angleOfAttack * (1 + state.flaps * SPEC.flapLift);
  if (!lifting) {
    const sign = Math.sign(angleOfAttack) || 1;
    liftCoefficient = sign * SPEC.liftSlope * stallLimit * SPEC.postStallLift;
    state.stalled = true;
    state.stalledFor += dt;
  } else {
    state.stalled = false;
    state.stalledFor = 0;
  }

  const agl = Math.max(0, state.position.y - world.groundHeightAt(state.position.x, state.position.z));
  state.agl = agl;
  const groundEffect = 1 + SPEC.groundEffectGain * clamp(1 - agl / 11, 0, 1);
  const liftDirection = vNormalize(vCross(vhat, axes.right));
  const liftMagnitude = SPEC.liftGain * liftCoefficient * speed * speed * groundEffect;

  // Drag shares the wing's scaling, so the aeroplane's lift-to-drag ratio is a real number.
  const dragCoefficient =
    SPEC.cd0 +
    SPEC.inducedK * liftCoefficient * liftCoefficient +
    SPEC.gearDragDelta * state.gear +
    SPEC.flapDragDelta * state.flaps +
    (state.stalled ? 0.055 : 0);
  const dragMagnitude = SPEC.liftGain * dragCoefficient * speed * speed * (1 - 0.12 * clamp(1 - agl / 11, 0, 1));

  let thrust = state.throttle * SPEC.thrustAccel;
  if (state.damage > 0) thrust *= 1 - 0.42 * clamp(state.damage, 0, 1);
  if (state.engineRoughness > 0) thrust *= 1 - 0.25 * state.engineRoughness;

  const acceleration = vAdd(
    vAdd(vScale(axes.forward, thrust), vScale(liftDirection, liftMagnitude)),
    vAdd(vScale(UP, -SPEC.gravity), vScale(vhat, -dragMagnitude)),
  );
  state.velocity = vAdd(state.velocity, vScale(acceleration, dt));
  state.loadFactor = liftMagnitude / SPEC.gravity;

  // Weathervane stability and control response, both fading as the wing stops flying.
  const controlAuthority = clamp(speed / 42, 0, 1.2) * (1 - clamp((speed - 108) / 70, 0, 0.55)) * (state.stalled ? 0.45 : 1);
  const slip = Math.asin(clamp(vDot(vhat, axes.right), -1, 1));
  state.slip = slip;
  const damping = state.stalled ? 0.35 : 1;
  const pitchRate = SPEC.pitchRate * controlAuthority * -state.controls.pitch + angleOfAttack * 0.5 * controlAuthority;
  let rollRate = SPEC.rollRate * controlAuthority * state.controls.roll;
  const yawRate =
    SPEC.yawRate * controlAuthority * -state.controls.yaw -
    slip * (state.onGround ? 0.35 : 1.9) * controlAuthority * damping;
  if (state.onGround) {
    rollRate *= 0.25;
  }
  state.attitude = quatRotateBody(state.attitude, RIGHT, pitchRate * dt);
  state.attitude = quatRotateBody(state.attitude, FORWARD, -rollRate * dt);
  state.attitude = quatRotateBody(state.attitude, UP, -yawRate * dt);

  // Fuel burn, engine roughness from damage, and the rev counter.
  if (state.engineRunning) {
    const burn = (SPEC.burnIdle + SPEC.burnFull * state.throttle) * dt / SPEC.fuelLitres;
    state.fuel = Math.max(0, state.fuel - burn);
    if (state.fuel <= 0) state.engineRunning = false;
  } else {
    state.throttle = Math.max(0, state.throttle - dt * 0.3);
  }
  const targetRevolutions = state.engineRunning ? 900 + 1650 * state.throttle : 0;
  state.revolutions += (targetRevolutions - state.revolutions) * clamp(dt * 0.9, 0, 1);
  state.engineRoughness = state.damage > 0.35 ? clamp((state.damage - 0.35) * 1.1, 0, 0.7) : 0;

  const moved = vScale(state.velocity, dt);
  state.position = vAdd(state.position, moved);
  state.distanceFlown += vLength(moved);
  state.verticalSpeed = moved.y / dt;
  state.flightTime += dt;
  state.maxAltitude = Math.max(state.maxAltitude, state.position.y);
  state.maxSpeed = Math.max(state.maxSpeed, speed);

  handleGround(state, dt, world, axes);
  state.effects.buffet = state.stalled ? clamp(state.effects.buffet + dt * 3, 0, 1) : Math.max(0, state.effects.buffet - dt * 2);
  state.effects.hardContact = Math.max(0, state.effects.hardContact - dt * 0.8);
  state.effects.dust = state.onGround ? clamp(state.groundSpeed / 30, 0, 1) : Math.max(0, state.effects.dust - dt);
  return state;
}

/** Wheels, belly and ditching: the part that decides what the last touchdown actually was. */
function handleGround(state, dt, world, axes) {
  const surface = world.surfaceAt(state.position.x, state.position.z);
  const rideHeight = SPEC.bellyHeight + (SPEC.rideHeight - SPEC.bellyHeight) * state.gear;
  const groundY = surface.height;
  const contact = state.position.y - rideHeight <= groundY;
  state.surface = surface.kind;

  if (surface.kind === 'water' && contact) {
    state.position.y = groundY + rideHeight * 0.35;
    state.velocity = vScale(state.velocity, 1 - clamp(dt * 3.2, 0, 1));
    state.damage = clamp(state.damage + dt * 0.45, 0, 1.4);
    state.crashReason = state.crashReason ?? 'ditched in the sea';
    state.onGround = true;
    return;
  }

  if (!contact) {
    if (state.onGround) state.onGround = false;
    return;
  }

  const wasAirborne = !state.onGround;
  const descending = state.verticalSpeed;
  state.position.y = groundY + rideHeight;
  if (state.velocity.y < 0) state.velocity.y = 0;
  const wheels = state.gear > 0.5;

  if (wasAirborne) {
    const impact = -descending;
    const bank = Math.abs(state.roll);
    let verdict = 'touchdown';
    let damage = 0;
    if (!wheels || impact > (wheels ? 4.6 : 2.2) || bank > degToRad(28)) {
      verdict = 'crash';
      damage = clamp(0.5 + impact * 0.12 + bank * 0.6, 0.5, 1.6);
    } else if (impact > 2.6 || bank > degToRad(14)) {
      verdict = 'hard';
      damage = clamp((impact - 2.6) * 0.16 + bank * 0.35, 0.05, 0.5);
    } else if (impact > 1.3) {
      verdict = 'firm';
      damage = 0.01;
    } else {
      verdict = 'greased';
    }
    state.damage = clamp(state.damage + damage, 0, 1.4);
    state.touchdownReport = {
      verdict,
      impactSpeed: impact,
      verticalFpm: descending * 196.85,
      bankDeg: radToDeg(bank),
      speedKt: state.airspeed * 1.94384,
      surface: surface.kind,
      time: state.flightTime,
    };
    state.effects.hardContact = clamp(impact / 3, 0, 1.4);
    if (verdict === 'crash') state.crashReason = 'broke the undercarriage on contact';
  }
  state.onGround = true;

  // Rolling on its heading with tyres that grip sideways, and brakes that actually slow it down.
  const euler = attitudeToEuler(state.attitude);
  const headingDir = { x: Math.sin(euler.yaw), y: 0, z: Math.cos(euler.yaw) };
  const along = vDot(state.velocity, headingDir);
  const lateral = vSub(state.velocity, vScale(headingDir, along));
  const grip = surface.kind === 'water' ? 0.35 : surface.friction;
  const brakes = state.controls.wheelBrakes && wheels ? surface.friction * 5.5 : 0;
  const rolling = Math.max(0, Math.abs(along) - (surface.friction * 0.3 + brakes) * dt) * Math.sign(along || 1);
  state.velocity = vAdd(
    vScale(headingDir, rolling),
    vScale(lateral, Math.max(0, 1 - dt * (3 + grip * 7))),
  );

  if (state.groundSpeed < 45 * grip) {
    const steer = state.controls.yaw * 0.62 * clamp(state.groundSpeed / 9, 0, 1) * grip;
    state.attitude = quatRotateBody(state.attitude, { x: 0, y: 1, z: 0 }, steer * dt);
  }
  if (surface.kind !== 'runway' && surface.kind !== 'apron' && state.groundSpeed > 12) {
    state.damage = clamp(state.damage + dt * 0.3, 0, 1.4);
    state.crashReason = state.crashReason ?? `ran off into the ${surface.kind}`;
  }

  if (state.loadFactor > 1.01 && state.airspeed > 26) {
    state.onGround = false;
    state.position.y = groundY + rideHeight + 0.06;
    state.velocity.y = Math.max(state.velocity.y, 0.4);
    return;
  }

  // Tailwheel rake: nose held up between a shallow push and full rotation, wings kept level.
  const after = attitudeToEuler(state.attitude);
  state.attitude = attitudeFromEuler(
    after.yaw,
    clamp(after.pitch, SPEC.groundPitchMin, SPEC.groundPitchMax),
    after.roll * (1 - clamp(dt * 2.5, 0, 1)),
  );
  if (state.damage >= 1) {
    state.crashReason = state.crashReason ?? 'the airframe gave out';
    state.engineRunning = false;
  }
}
