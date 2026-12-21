// Headless flight test for the Petrel S-2 model: the same code the browser flies, stepped in Node
// against the same terrain, so the numbers in the dossier are measured rather than guessed.
import { createAircraft, stepAircraft, telemetry, SPEC } from '../game/src/flight-model.js';
import { groundHeightAt, surfaceAt, windAt, RUNWAY, terrainHeightAt } from '../game/src/terrain.js';

const world = { groundHeightAt, surfaceAt, windAt, time: 0 };
const neutral = { pitch: 0, roll: 0, yaw: 0, throttleUp: false, throttleDown: false, wheelBrakes: false };
const dt = 1 / 60;

/** Fly holding a throttle setting, and hold altitude with a little pitch trim. */
function cruiseHold(state, seconds, throttleTarget) {
  const log = [];
  let elapsed = 0;
  while (elapsed < seconds) {
    const t = telemetry(state);
    const wantClimb = t.altitudeMsl > 260 || (t.verticalSpeedFpm > 250 && t.altitudeMsl > 120);
    world.time += dt;
    stepAircraft(
      state,
      {
        ...neutral,
        throttleUp: state.throttle < throttleTarget - 0.02,
        throttleDown: state.throttle > throttleTarget + 0.02,
        pitch: wantClimb ? 0.12 : 0,
      },
      dt,
      world,
    );
    log.push(telemetry(state));
    elapsed += dt;
  }
  return log;
}

function fly(state, seconds, controls = {}, world2 = world) {
  let elapsed = 0;
  const log = [];
  while (elapsed < seconds) {
    world2.time += dt;
    stepAircraft(state, { ...neutral, ...controls }, dt, world2);
    elapsed += dt;
    if (log.length < 1e9) log.push(telemetry(state));
  }
  return log;
}

function runwayStart() {
  return createAircraft({ x: RUNWAY.threshold.x2 - 60, z: RUNWAY.center.z, y: RUNWAY.elevation + SPEC.rideHeight, heading: 270 });
}

console.log('--- take-off roll, full throttle, no rotation ---');
const takeoff = runwayStart();

const takeoffStart = { x: takeoff.position.x, z: takeoff.position.z };
const roll = fly(takeoff, 22, { throttleUp: true });
const lifted = roll.find((t) => t.altitudeAgl > 12);
console.log('used', ((Math.abs(takeoffStart.x - takeoff.position.x)) / 1).toFixed(0), 'm of runway, airborne after',
  lifted ? roll.indexOf(lifted) / 60 + ' s' : 'never', 'at', lifted ? lifted.airspeedKt.toFixed(0) + ' kt' : '-');
console.log('after 22 s: altitude', takeoff.position.y.toFixed(0), 'm, airspeed', takeoff.airspeed * 1.94384 | 0, 'kt, fuel', (takeoff.fuel * 100).toFixed(0) + '%');

console.log('--- level cruise: climb out, then hold 60% power for 90 s ---');
const cruise = runwayStart();
fly(cruise, 45, { throttleUp: true, pitch: 0.5 });
const cruiseLog = cruiseHold(cruise, 90, 0.6);
const first = cruiseLog[0];
const last = cruiseLog[cruiseLog.length - 1];
console.log('altitude', first.altitudeMsl.toFixed(0), '->', last.altitudeMsl.toFixed(0), 'm | airspeed',
  first.airspeedKt.toFixed(0), '->', last.airspeedKt.toFixed(0), 'kt | alpha', last.angleOfAttackDeg.toFixed(1), 'deg');

console.log('--- 45 degree bank, hands off the pitch ---');
const turn = runwayStart();
fly(turn, 45, { throttleUp: true, pitch: 0.5 });
const headingBefore = telemetry(turn).headingDeg;
const turnLog = [];
let turnElapsed = 0;
while (turnElapsed < 20) {
  const bankDeg = telemetry(turn).rollDeg;
  const roll = Math.max(-1, Math.min(1, (45 - bankDeg) * 0.12));
  world.time += dt;
  stepAircraft(turn, { ...neutral, roll, throttleUp: telemetry(turn).airspeedKt < 110, throttleDown: telemetry(turn).airspeedKt > 118 }, dt, world);
  turnLog.push(telemetry(turn));
  turnElapsed += dt;
}
console.log('heading', headingBefore.toFixed(0), '->', telemetry(turn).headingDeg.toFixed(0), 'deg, roll',
  telemetry(turn).rollDeg.toFixed(0), 'deg, altitude lost', (turnLog[0].altitudeMsl - telemetry(turn).altitudeMsl).toFixed(0), 'm, g',
  telemetry(turn).loadFactor.toFixed(2));

console.log('--- power off, full nose up: does it stall? ---');
const stall = runwayStart();
fly(stall, 45, { throttleUp: true, pitch: 0.5 });
const stallLog = fly(stall, 12, { throttleDown: true, pitch: 1 });
const stalledTick = stallLog.findIndex((t) => t.stalled);
console.log('stall flagged after', stalledTick >= 0 ? (stalledTick / 60).toFixed(2) + ' s' : 'never',
  '| speed at stall', stalledTick >= 0 ? stallLog[stalledTick].airspeedKt.toFixed(0) + ' kt' : '-',
  '| alpha', stalledTick >= 0 ? stallLog[stalledTick].angleOfAttackDeg.toFixed(1) + ' deg' : '-');

console.log('--- one landing approach: 55 m AGL, gear down, flaps full ---');
const land = createAircraft({ x: 900, z: 0, y: terrainHeightAt(900, 0) + 55, heading: 270, airspeed: 46, fuel: 0.8 });
land.gear = 1; land.gearTarget = 1; land.flaps = 1; land.flapsTarget = 1;
let approachLog = [];
let finished = false;
for (let i = 0; i < 60 * 40 && !finished; i++) {
  world.time += dt;
  stepAircraft(land, { ...neutral, pitch: 0.06, throttleDown: true, throttleUp: land.airspeed < 42 }, dt, world);
  approachLog.push(telemetry(land));
  finished = land.touchdownReport !== null;
}
console.log('approach: gs', (approachLog[0]?.groundSpeedKt || 0).toFixed(0), 'kt -> touchdown',
  land.touchdownReport ? JSON.stringify(land.touchdownReport) : 'none (still airborne)');
console.log('landed', Math.abs(land.position.z - RUNWAY.center.z).toFixed(1), 'm off the centreline');

console.log('--- fuel endurance at full throttle ---');
const endurance = runwayStart();
fly(endurance, 40, { throttleUp: true });
console.log('burn over 40 s at', (endurance.throttle * 100).toFixed(0) + '%',
  ((1 - endurance.fuel) * SPEC.fuelLitres).toFixed(1), 'L -> cruise endurance about',
  ((SPEC.fuelLitres * 0.6) / ((SPEC.burnIdle + SPEC.burnFull * 0.6)) / 60).toFixed(0), 'min');
