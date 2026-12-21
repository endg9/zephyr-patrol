// Zephyr Patrol — the page that ties the world, the aeroplane, the instruments and the missions
// together. One fixed-step simulation drives one render pass, and the screens around it are menus.
import * as THREE from '../vendor/three.module.min.js';
import { clamp, wrapDegrees } from './mathkit.js';
import { RUNWAY, LANDMARKS, ACTIVE_RUNWAY, SEA_LEVEL, terrainHeightAt, windAt, surfaceAt } from './terrain.js';
import { buildLand, buildSea, updateSea, buildVegetation, buildRunway } from './landscape.js';
import { buildSky, buildClouds, updateClouds, HORIZON_COLOR } from './sky.js';
import { createAircraft, stepAircraft, telemetry, SPEC } from './flight-model.js';
import { buildAircraft, updateAircraft } from './aircraft.js';
import {
  buildAerodrome,
  buildRings,
  buildCamp,
  buildSeamarks,
  buildCargo,
  updateSeamarks,
  updateWindsock,
  stepCargo,
} from './scenery.js';
import { createCameraRig, updateCameraRig, setMode, cycleMode, snap, kick } from './camera-rig.js';
import { drawAirspeedTape, drawAltitudeTape, drawCompass, drawAttitude, drawPointer, updateLamps } from './instruments.js';
import {
  MISSION_LIST,
  createMission,
  updateMission,
  objectiveFor,
  statsFor,
  missionTarget,
  releaseCargo,
  scoreCrate,
  missionGrade,
  ringCourse,
} from './missions.js';
import { createInput } from './input.js';
import { createAudio } from './audio.js';

const STEP = 1 / 60;
const params = new URLSearchParams(window.location.search);
const shotName = params.get('shot');
const muted = params.has('mute');

const elements = {};
for (const id of [
  'scene', 'hud', 'compass', 'mission-title', 'mission-objective', 'mission-stats', 'score-value', 'score-best',
  'airspeed', 'altitude', 'attitude', 'pointer', 'pointer-note', 'banner', 'menu', 'menu-best', 'pause', 'results',
  'results-kicker', 'results-title', 'results-list', 'results-score', 'again-button', 'results-menu-button',
  'resume-button', 'menu-button', 'bar-throttle', 'bar-rpm', 'bar-fuel', 'read-throttle', 'read-rpm', 'read-fuel',
  'lamp-gear', 'lamp-flaps', 'lamp-brake', 'lamp-stall', 'lamp-overspeed', 'lamp-fuel', 'lamp-damage',
]) {
  elements[id] = document.getElementById(id);
}

const renderer = new THREE.WebGLRenderer({ canvas: elements.scene, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(window.innerWidth, window.innerHeight, false);
renderer.outputColorSpace = THREE.SRGBColorSpace;

const scene = new THREE.Scene();
scene.background = new THREE.Color(HORIZON_COLOR);
scene.fog = new THREE.Fog(HORIZON_COLOR, 900, 5200);

const camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.6, 14000);
const rig = createCameraRig(camera);

const sun = new THREE.DirectionalLight(0xffe0b0, 1.15);
sun.position.set(-0.72, 0.2, -0.66).multiplyScalar(1200);
scene.add(sun);
scene.add(new THREE.HemisphereLight(0xa9d3f2, 0x6a5f43, 0.85));

// The world hands the flight model the same analytic ground the mesh was built from.
const world = { groundHeightAt: terrainHeightAt, surfaceAt, windAt, time: 0 };

let sea = null;
let clouds = null;
let rings = null;
let cargoModel = null;
let aerodrome = null;
let camp = null;
let seamarks = null;
let aircraftModel = null;
let state = null;
let mission = null;
let mode = 'menu';
let elapsed = 0;
let bannerTimer = 0;
let bestScores = readBest();
const crate = { active: false, chuteOpen: false, position: new THREE.Vector3(), velocity: new THREE.Vector3(), spin: 0 };

const input = createInput(elements.scene, { onAction: handleAction });
const audio = createAudio({ muted });

function readBest() {
  try {
    return JSON.parse(window.localStorage.getItem('zephyr-best') ?? '{}');
  } catch {
    return {};
  }
}

function writeBest(id, score) {
  bestScores[id] = Math.max(bestScores[id] ?? 0, Math.round(score));
  try {
    window.localStorage.setItem('zephyr-best', JSON.stringify(bestScores));
  } catch {
    /* storage is optional */
  }
}

function buildWorld() {
  buildLand(scene);
  sea = buildSea(scene);
  buildSky(scene);
  clouds = buildClouds(scene);
  buildVegetation(scene);
  buildRunway(scene);
  aerodrome = buildAerodrome(scene);
  camp = buildCamp(scene);
  seamarks = buildSeamarks(scene);
  rings = buildRings(scene, ringCourse());
  cargoModel = buildCargo(scene);
  aircraftModel = buildAircraft();
  scene.add(aircraftModel.root);
}

function resetAircraft(options = {}) {
  const start = {
    x: RUNWAY.center.x + RUNWAY.length / 2 - 30,
    z: RUNWAY.center.z,
    y: RUNWAY.elevation + SPEC.rideHeight,
    heading: RUNWAY.heading,
    airspeed: 0,
    fuel: 1,
    seed: 7,
    ...options,
  };
  state = createAircraft(start);
  state.gear = 1;
  state.gearTarget = 1;
  crate.active = false;
  cargoModel.crate.visible = false;
  aircraftModel.root.position.set(state.position.x, state.position.y, state.position.z);
  applyAttitude(0);
  snap(rig, state);
  updateVisuals(0);
}

function applyAttitude() {
  aircraftModel.root.position.set(state.position.x, state.position.y, state.position.z);
  aircraftModel.body.quaternion.set(state.attitude.x, state.attitude.y, state.attitude.z, state.attitude.w);
}

function startMission(id) {
  mission = createMission(id);
  resetAircraft();
  mode = 'flying';
  input.reset();
  audio.resume();
  showScreen(null);
  elements['mission-title'].textContent = `${mission.name} · ${mission.kicker}`;
  if (id === 'drop') {
    crate.active = false;
    cargoModel.crate.visible = false;
  }
  rings.group.visible = id === 'rings';
  showBanner(`${mission.name} — ${objectiveFor(mission, state)}`, 4.2);
}

function showScreen(name) {
  for (const id of ['menu', 'pause', 'results']) elements[id].classList.toggle('is-hidden', id !== name);
  elements.hud.classList.toggle('is-hidden', name !== null);
  if (name === 'menu') {
    elements['menu-best'].textContent = String(Math.max(0, ...Object.values(bestScores), 0));
    mode = 'menu';
  }
}

function showBanner(text, seconds = 3) {
  elements.banner.textContent = text;
  elements.banner.classList.add('show');
  bannerTimer = seconds;
}

function handleAction(action, value) {
  if (action === 'pause') {
    if (mode === 'flying') {
      mode = 'paused';
      showScreen('pause');
    } else if (mode === 'paused') {
      mode = 'flying';
      showScreen(null);
    }
    return;
  }
  if (mode !== 'flying') {
    if (action === 'restart') startMission(mission?.id ?? 'circuit');
    return;
  }
  if (action === 'gear') {
    state.gearTarget = state.gearTarget > 0.5 ? 0 : 1;
    showBanner(state.gearTarget > 0.5 ? 'Gear coming down' : 'Gear coming up', 1.6);
  } else if (action === 'flaps') {
    state.flapsTarget = state.flapsTarget > 0.66 ? 0 : state.flapsTarget > 0.2 ? 1 : 0.5;
    showBanner(`Flaps ${state.flapsTarget === 0 ? 'up' : state.flapsTarget > 0.66 ? 'full' : 'half'}`, 1.6);
  } else if (action === 'camera') {
    const next = cycleMode(rig, state);
    showBanner(`Camera: ${next}`, 1.2);
  } else if (action === 'release') {
    const result = releaseCargo(mission, state);
    if (!result) showBanner('Nothing to release on this flight', 1.6);
    else if (result.refused) showBanner(result.refused, 2.6);
    else {
      crate.active = true;
      crate.chuteOpen = result.chuteOpen;
      crate.position.copy(state.position);
      crate.position.y -= 2.4;
      crate.velocity.set(state.velocity.x, state.velocity.y - 1, state.velocity.z);
      cargoModel.crate.visible = true;
      cargoModel.canopy.visible = crate.chuteOpen;
      showBanner(`Crate away at ${Math.round(state.agl)} m`, 2.4);
      audio.sting('gate');
    }
  } else if (action === 'mouseStick') {
    showBanner(value ? 'Mouse stick on — move the mouse to fly' : 'Mouse stick off', 1.8);
  }
}

function stepCrate(dt) {
  if (!crate.active) return;
  const wind = windAt(crate.position.x, crate.position.z, world.time);
  const result = stepCargo(
    { active: crate.active, chuteOpen: crate.chuteOpen, position: crate.position, velocity: crate.velocity, spin: crate.spin },
    dt,
    wind,
  );
  crate.spin += dt * 2.2;
  cargoModel.crate.position.copy(crate.position);
  cargoModel.crate.rotation.y += dt * 0.8;
  cargoModel.crate.rotation.z = Math.sin(crate.spin) * 0.25;
  if (result && result.landed) {
    crate.active = false;
    cargoModel.canopy.visible = false;
    const scored = scoreCrate(mission, crate.position);
    showBanner(`Crate down ${scored.error.toFixed(0)} m from the square · +${scored.points}`, 4);
    audio.sting('touchdown');
    cargoModel.crate.rotation.set(0, 0, 0);
  }
}

function simulate(dt) {
  const controls = input.update(dt, mode === 'flying');
  if (mode !== 'flying') return;
  world.time += dt;
  const previousReport = state.touchdownReport;
  stepAircraft(state, controls, dt, world);
  if (state.touchdownReport && state.touchdownReport !== previousReport) {
    const report = state.touchdownReport;
    kick(rig, report.verdict === 'crash' ? 1.3 : report.verdict === 'hard' ? 0.7 : 0.28);
    audio.sting(report.verdict === 'crash' ? 'crash' : 'touchdown');
    showBanner(
      report.verdict === 'crash'
        ? `Crash on the ${report.surface} — ${Math.round(report.verticalFpm)} fpm`
        : `${report.verdict.toUpperCase()} touchdown · ${Math.round(report.verticalFpm)} fpm · ${report.speedKt.toFixed(0)} kt`,
      3.6,
    );
  }
  stepCrate(dt);
  const events = updateMission(mission, state, dt, world);
  for (const event of events) {
    showBanner(event.text, 3.4);
    if (event.kind === 'gate') audio.sting('gate');
  }
  if (mission.phase === 'done' && mode === 'flying') {
    showResults();
  }
}

function showResults() {
  const grade = missionGrade(mission.score);
  writeBest(mission.id, mission.score);
  elements['results-kicker'].textContent = `${mission.name} · ${mission.kicker}`;
  elements['results-title'].textContent = `${grade.label} — ${'★'.repeat(grade.stars)}${'☆'.repeat(3 - grade.stars)}`;
  elements['results-score'].textContent = `${Math.round(mission.score)} points · best ${bestScores[mission.id] ?? 0}`;
  elements['results-list'].innerHTML = [mission.reason, ...mission.report.lines].map((line) => `<li>${line}</li>`).join('');
  mode = 'results';
  showScreen('results');
}

function updateVisuals(dt) {
  const telemetryNow = telemetry(state);
  aircraftModel.root.position.set(state.position.x, state.position.y, state.position.z);
  updateAircraft?.(aircraftModel, state, elapsed);
  applyAttitude();
  const wind = windAt(state.position.x, state.position.z, world.time);
  updateWindsock(aerodrome.windsock, wind, elapsed);
  updateSeamarks(seamarks, elapsed, wind);
  camp.smoke.forEach((puff, index) => {
    puff.position.y += puff.userData.rise * dt;
    puff.material.opacity = clamp(0.55 - index * 0.05 - (puff.position.y % 22) * 0.02, 0.02, 0.5);
    if (puff.position.y > camp.base + 40) puff.position.y = camp.base + 2;
  });
  if (sea) updateSea(sea, elapsed, state.position);
  if (clouds) updateClouds(clouds, dt, wind, state.position);
  if (mission?.id === 'rings') {
    // Passed hoops go grey, the live hoop glows amber, the ones further round the course stay teal.
    mission.rings.forEach((ring) => {
      const material = rings.meshes[ring.index].material;
      const passed = ring.passed;
      const live = ring.index === mission.nextRing;
      material.color.set(passed ? 0x6f8a7d : live ? 0xffd66b : 0x54d6c8);
      material.emissive.set(passed ? 0x0a1512 : live ? 0x6f4c02 : 0x0d4a46);
    });
  }
  return telemetryNow;
}

function drawInstruments(telemetryNow) {
  const target = mission ? missionTarget(mission, state) : null;
  drawAirspeedTape(elements.airspeed, telemetryNow, {
    stallKt: Math.sqrt(9.81 / (SPEC.liftGain * SPEC.liftSlope * SPEC.stallAngle * 1.0)) * 1.94384,
    flapStallKt: Math.sqrt(9.81 / (SPEC.liftGain * SPEC.liftSlope * SPEC.stallAngle * (1 + SPEC.flapLift))) * 1.94384,
    neverExceedKt: SPEC.neverExceed * 1.94384,
  });
  drawAltitudeTape(elements.altitude, telemetryNow);
  drawCompass(elements.compass, telemetryNow, target ? target.bearing : null);
  drawAttitude(elements.attitude, telemetryNow);
  drawPointer(elements.pointer, telemetryNow, target);
  elements['pointer-note'].textContent = target
    ? `${target.label} · ${Math.round(target.distance)} m`
    : 'Free flight';
  updateLamps(
    {
      gear: elements['lamp-gear'],
      flaps: elements['lamp-flaps'],
      brake: elements['lamp-brake'],
      stall: elements['lamp-stall'],
      overspeed: elements['lamp-overspeed'],
      fuelLamp: elements['lamp-fuel'],
      damage: elements['lamp-damage'],
      throttle: elements['bar-throttle'],
      rpm: elements['bar-rpm'],
      fuel: elements['bar-fuel'],
      throttleRead: elements['read-throttle'],
      rpmRead: elements['read-rpm'],
      fuelRead: elements['read-fuel'],
    },
    telemetryNow,
    state,
  );
}

function updateText(telemetryNow) {
  if (!mission) return;
  elements['mission-title'].textContent = `${mission.name} · ${mission.kicker}`;
  elements['mission-objective'].textContent = objectiveFor(mission, state);
  elements['mission-stats'].textContent = statsFor(mission, state);
  elements['score-value'].textContent = String(Math.round(mission.score));
  elements['score-best'].textContent = `best ${bestScores[mission.id] ?? 0}`;
  elements['menu-best'].textContent = String(Math.max(0, ...Object.values(bestScores), 0));
}

function menuCamera(t) {
  const centre = new THREE.Vector3(state.position.x, state.position.y, state.position.z);
  const radius = 26;
  const angle = t * 0.12;
  camera.position.set(centre.x + Math.cos(angle) * radius, centre.y + 5.4 + Math.sin(angle * 0.7) * 1.2, centre.z + Math.sin(angle) * radius);
  camera.up.set(0, 1, 0);
  camera.lookAt(centre.x, centre.y + 0.8, centre.z);
}

let last = performance.now();
function frame(now) {
  const dtReal = Math.min(0.05, (now - last) / 1000);
  last = now;
  elapsed += dtReal;
  if (mode === 'menu') {
    input.update(dtReal, false);
    menuCamera(elapsed);
    updateVisuals(dtReal);
  } else {
    if (mode === 'flying') {
      accumulator += dtReal;
      let guard = 0;
      while (accumulator >= STEP && guard < 6) {
        simulate(STEP);
        accumulator -= STEP;
        guard += 1;
      }
      if (accumulator > STEP) accumulator = 0;
    } else {
      input.update(dtReal, false);
    }
    const telemetryNow = updateVisuals(dtReal);
    updateCameraRig(rig, state, dtReal, elapsed);
    if (bannerTimer > 0) {
      bannerTimer -= dtReal;
      if (bannerTimer <= 0) elements.banner.classList.remove('show');
    }
    updateText(telemetryNow);
    drawInstruments(telemetryNow);
    audio.update(telemetryNow, elapsed);
  }
  renderer.render(scene, camera);
  window.requestAnimationFrame(frame);
}
let accumulator = 0;

window.addEventListener('resize', () => {
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
});

document.querySelectorAll('[data-mission]').forEach((button) => {
  button.addEventListener('click', () => startMission(button.dataset.mission));
});
elements['resume-button'].addEventListener('click', () => {
  mode = 'flying';
  showScreen(null);
});
elements['menu-button'].addEventListener('click', () => showScreen('menu'));
elements['again-button'].addEventListener('click', () => startMission(mission?.id ?? 'circuit'));
elements['results-menu-button'].addEventListener('click', () => showScreen('menu'));
elements.scene.addEventListener('mousedown', () => audio.resume());
window.addEventListener('keydown', () => audio.resume(), { once: true });

buildWorld();
resetAircraft();
showScreen('menu');
applyShotIfRequested();

/** Screenshot scenes: park the aeroplane in a believable moment, settle it, and flag the page ready. */
function applyShotIfRequested() {
  if (!shotName) {
    window.requestAnimationFrame(frame);
    return;
  }
  const scenarios = {
    approach: {
      mission: 'circuit',
      state: { x: 940, z: 22, y: 8 + 38, heading: 268, airspeed: 38 },
      setup: (s) => {
        s.gear = 1;
        s.gearTarget = 1;
        s.flaps = 1;
        s.flapsTarget = 1;
        s.throttle = 0.45;
      },
      controls: { pitch: 0.03, roll: -0.02, yaw: 0 },
      camera: 'chase',
      banner: `FINAL runway ${ACTIVE_RUNWAY} · gear down, flaps full`,
    },
    rings: {
      mission: 'rings',
      state: () => {
        const gate = mission.rings[2];
        const normal = { x: gate.normal.x, z: gate.normal.z };
        return {
          x: gate.x - normal.x * 210,
          z: gate.z - normal.z * 210,
          y: gate.y + 4,
          heading: (Math.atan2(normal.x, normal.z) * 180) / Math.PI,
          airspeed: 58,
        };
      },
      setup: (s, m) => {
        m.gatesPassed = 2;
        m.nextRing = 2;
        m.score = 440;
        m.rings[0].passed = true;
        m.rings[1].passed = true;
        s.throttle = 0.72;
      },
      controls: { pitch: 0.05, roll: 0.14, yaw: 0 },
      camera: 'chase',
      banner: 'Gate 3 of 6 — Lagoon south',
    },
    cockpit: {
      mission: 'free',
      state: { x: 1500, z: 900, y: 250, heading: 20, airspeed: 55 },
      setup: (s) => {
        s.throttle = 0.62;
        s.flaps = 0;
        s.flapsTarget = 0;
        s.gear = 0;
        s.gearTarget = 0;
      },
      controls: { pitch: 0.04, roll: -0.2, yaw: 0 },
      camera: 'cockpit',
      banner: 'Karang lagoon off the right wing',
    },
    drop: {
      mission: 'drop',
      state: {
        x: LANDMARKS.camp.x - 150,
        z: LANDMARKS.camp.z - 110,
        y: terrainHeightAt(LANDMARKS.camp.x, LANDMARKS.camp.z) + 130,
        heading: 118,
        airspeed: 48,
      },
      setup: (s, m) => {
        s.throttle = 0.42;
        m.released = true;
        m.releasedAt = { x: s.position.x, y: s.position.y, z: s.position.z, agl: s.agl };
        m.score = 180;
        crate.active = true;
        crate.chuteOpen = true;
        crate.position.set(s.position.x - 6, s.position.y - 26, s.position.z - 4);
        crate.velocity.set(-2, -2.6, 1);
        cargoModel.crate.visible = true;
        cargoModel.canopy.visible = true;
      },
      controls: { pitch: 0.04, roll: 0.05, yaw: 0 },
      camera: 'chase',
      banner: 'Crate away at 150 m — square below',
    },
    takeoff: {
      mission: 'circuit',
      state: { x: RUNWAY.center.x + 180, z: 0, y: 8 + SPEC.rideHeight, heading: 270, airspeed: 30 },
      setup: (s) => {
        s.throttle = 1;
        s.flaps = 0.5;
        s.flapsTarget = 0.5;
      },
      controls: { pitch: 0.25, roll: 0, yaw: 0 },
      camera: 'chase',
      banner: 'Rotate at 65 kt — runway 27',
    },
  };
  const scenario = scenarios[shotName] ?? scenarios.approach;
  startMission(scenario.mission);
  mode = 'flying';
  input.reset();
  resetAircraft(typeof scenario.state === 'function' ? scenario.state() : scenario.state);
  scenario.setup?.(state, mission);
  const controls = { pitch: 0, roll: 0, yaw: 0, throttleUp: false, throttleDown: false, wheelBrakes: false, ...scenario.controls };
  const previousThrottle = state.throttle;
  for (let i = 0; i < 90; i++) {
    state.throttle = previousThrottle;
    world.time += STEP;
    stepAircraft(state, controls, STEP, world);
    if (mission.id === 'rings') updateMission(mission, state, STEP, world);
    if (crate.active) stepCrate(STEP);
  }
  state.throttle = previousThrottle;
  setMode(rig, scenario.camera, state);
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  const telemetryNow = updateVisuals(0);
  updateText(telemetryNow);
  drawInstruments(telemetryNow);
  showBanner(scenario.banner, 30);
  snap(rig, state);
  renderer.render(scene, camera);
  document.body.dataset.ready = '1';
  document.title = 'ready';
  window.requestAnimationFrame(frame);
}

window.zephyr = {
  get state() {
    return state;
  },
  get mission() {
    return mission;
  },
  startMission,
  showScreen,
  telemetry: () => telemetry(state),
};
