// The four jobs the pilot can take on, and the scoring for each: a training circuit, a timed ring
// run through the whole reach, a supply drop at the survey camp, and free patrol flying.
import { LANDMARKS, RUNWAY, SEA_LEVEL, terrainHeightAt, isOverWater } from './terrain.js';

const RING_ROUTE = [
  { x: 880, z: -160, agl: 140, name: 'Karang mouth' },
  { x: 1560, z: -560, agl: 200, name: 'Pulau Kecil' },
  { x: 1520, z: 760, agl: 170, name: 'Lagoon south' },
  { x: 520, z: 1500, agl: 190, name: 'Telaga Point' },
  { x: -560, z: 1180, agl: 150, name: 'Selat Spit' },
  { x: -1180, z: 260, agl: 220, name: 'Bukit shadow' },
];

export const MISSION_LIST = [
  {
    id: 'circuit',
    name: 'Circuit check',
    kicker: 'Training flight',
    brief: 'Get off runway 27, climb out, and bring the Petrel back for a landing you would sign off on.',
  },
  {
    id: 'rings',
    name: 'Kelapa ring run',
    kicker: 'Timed course',
    brief: 'Six gates threaded through the reach, then home to Nipa Bay. Fast and low scores best.',
  },
  {
    id: 'drop',
    name: 'Telaga Point drop',
    kicker: 'Supply run',
    brief: 'The survey camp needs its crate. Fly over the square and release between 80 and 160 metres.',
  },
  {
    id: 'free',
    name: 'Free patrol',
    kicker: 'No pressure',
    brief: 'No mission, no clock. Explore the islands, practise landings, burn the whole tank.',
  },
];

export function ringCourse() {
  const rings = RING_ROUTE.map((ring) => {
    const base = Math.max(terrainHeightAt(ring.x, ring.z), SEA_LEVEL);
    return { ...ring, y: base + ring.agl, base, radius: 22, passed: false };
  });
  rings.forEach((ring, index) => {
    const previous = rings[(index - 1 + rings.length) % rings.length];
    const next = rings[(index + 1) % rings.length];
    const dx = next.x - previous.x;
    const dz = next.z - previous.z;
    const length = Math.hypot(dx, dz) || 1;
    ring.normal = { x: dx / length, z: dz / length };
    ring.index = index;
  });
  return rings;
}

export function createMission(id) {
  const def = MISSION_LIST.find((mission) => mission.id === id) ?? MISSION_LIST[0];
  const mission = {
    id: def.id,
    name: def.name,
    kicker: def.kicker,
    brief: def.brief,
    phase: 'flying',
    elapsed: 0,
    score: 0,
    stars: 0,
    events: [],
    gatesPassed: 0,
    rings: def.id === 'rings' ? ringCourse() : [],
    nextRing: 0,
    released: false,
    releasedAt: null,
    crateLanding: null,
    maxAltitude: 0,
    wasAirborne: false,
    flownDistance: 0,
    landing: null,
    report: null,
  };
  return mission;
}

function emit(mission, kind, text) {
  mission.events.push({ kind, text });
}

/** Objective line for the HUD, which changes as each stage of the job is finished. */
export function objectiveFor(mission, state) {
  if (mission.phase !== 'flying') return 'Debrief ready. Open the results.';
  switch (mission.id) {
    case 'circuit':
      if (state.onGround && state.groundSpeed < 4 && !mission.wasAirborne) return 'Take off on runway 27 and climb to 150 m.';
      if (!state.onGround && state.agl < 150) return 'Climb out to 150 m, then turn left for the circuit.';
      return 'Fly the circuit and land back on runway 27.';
    case 'rings':
      if (mission.nextRing >= mission.rings.length) return 'All six gates cleared. Land on runway 27 to finish.';
      return `Gate ${mission.nextRing + 1} of ${mission.rings.length} — ${mission.rings[mission.nextRing].name}.`;
    case 'drop':
      if (mission.crateLanding) return 'Crate is down. Land back on runway 27.';
      if (mission.released) return 'Watch the crate fall, then land back on 27.';
      return 'Climb to 160 m and release over the drop square (X).';
    default:
      return 'Fly wherever you like. G for gear, F for flaps, C for camera.';
  }
}

export function statsFor(mission, state) {
  const minutes = Math.floor(mission.elapsed / 60);
  const seconds = Math.floor(mission.elapsed % 60);
  const clock = `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
  const parts = [`TIME ${clock}`, `ALT ${Math.round(state.agl)} m`];
  if (mission.id === 'rings') parts.push(`GATES ${mission.gatesPassed}/${mission.rings.length}`);
  if (mission.id === 'drop') parts.push(mission.crateLanding ? `CRATE ${mission.crateLanding.error.toFixed(0)} m` : mission.released ? 'CRATE FALLING' : 'CRATE ABOARD');
  parts.push(`FUEL ${Math.round(state.fuel * 100)}%`);
  return parts.join('  ·  ');
}

/** Where the pointer instrument should aim, in bearing and distance from the aeroplane. */
export function missionTarget(mission, state) {
  const here = { x: state.position.x, z: state.position.z };
  const bearingTo = (point) => {
    const heading = (Math.atan2(point.x - here.x, point.z - here.z) * 180) / Math.PI;
    return (heading + 360) % 360;
  };
  const distanceTo = (point) => Math.hypot(point.x - here.x, point.z - here.z);
  if (mission.id === 'rings') {
    if (mission.nextRing < mission.rings.length) {
      const ring = mission.rings[mission.nextRing];
      return { bearing: bearingTo(ring), distance: distanceTo(ring), ceiling: ring.agl, label: `GATE ${ring.index + 1}` };
    }
  }
  if (mission.id === 'drop' || (mission.id === 'circuit' && mission.wasAirborne) || mission.id === 'free') {
    const aim = mission.id === 'drop' ? LANDMARKS.camp : { x: RUNWAY.threshold.x2, z: RUNWAY.center.z };
    const label = mission.id === 'drop' ? 'DROP SQUARE' : 'RUNWAY 27';
    const altitude = mission.id === 'drop' ? 130 : 60;
    return { bearing: bearingTo(aim), distance: distanceTo(aim), ceiling: altitude, label };
  }
  return { bearing: bearingTo({ x: RUNWAY.threshold.x2, z: RUNWAY.center.z }), distance: distanceTo({ x: RUNWAY.threshold.x2, z: RUNWAY.center.z }), ceiling: 60, label: 'RUNWAY 27' };
}

const KEY_HINT = 'X releases the crate';

/** Advances one mission by a frame and returns any events worth announcing. */
export function updateMission(mission, state, dt, world) {
  const events = [];
  if (mission.phase !== 'flying') return events;
  mission.elapsed += dt;
  mission.maxAltitude = Math.max(mission.maxAltitude, state.agl);
  mission.flownDistance += state.groundSpeed * dt;
  if (!state.onGround && state.agl > 12) mission.wasAirborne = true;

  if (mission.id === 'rings') {
    const ring = mission.rings[mission.nextRing];
    if (ring) {
      const dx = state.position.x - ring.x;
      const dz = state.position.z - ring.z;
      const radial = Math.hypot(dx, dz);
      const along = dx * ring.normal.x + dz * ring.normal.z;
      const previous = mission._lastAlong;
      const throughGate = radial < ring.radius * 2.6 && Math.abs(state.position.y - ring.y) < ring.radius * 1.6;
      const crossed = previous !== undefined && previous < 0 && along >= 0 && throughGate;
      mission._lastAlong = throughGate || previous === undefined ? along : undefined;
      if (crossed) {
        ring.passed = true;
        mission.gatesPassed += 1;
        mission.nextRing += 1;
        mission.score += 220;
        emit(mission, 'gate', `Gate ${ring.index + 1} cleared — ${ring.name}`);
        if (mission.nextRing >= mission.rings.length) emit(mission, 'info', 'All gates cleared. Bring it home to runway 27.');
      }
    }
  }

  if (mission.id === 'circuit' && mission.wasAirborne && state.onGround && !mission.landing && state.touchdownReport) {
    const report = state.touchdownReport;
    mission.landing = report;
    if (report.verdict === 'crash') {
      finish(mission, 'The circuit ended in bits on the runway.', state);
    } else if (mission.maxAltitude > 120) {
      const bonus = { greased: 900, firm: 620, hard: 320 }[report.verdict] ?? 200;
      const timeBonus = Math.max(0, 600 - Math.round(mission.elapsed * 6));
      mission.score = bonus + timeBonus;
      finish(mission, `Landed ${report.verdict} on runway 27.`, state);
    } else {
      emit(mission, 'info', 'That was a bounce, not a circuit. Climb above 150 m and come round again.');
      mission._wasAirborne = false;
    }
  }

  if (mission.id === 'drop') {
    if (mission.crateLanding && state.onGround && state.touchdownReport && !mission.landing) {
      mission.landing = state.touchdownReport;
      if (state.touchdownReport.verdict === 'crash') {
        finish(mission, 'The crate made it. The aeroplane did not.', state);
      } else {
        mission.score += 260;
        finish(mission, 'Supply run complete.', state);
      }
    }
  }

  if (state.crashReason) {
    emit(mission, 'crash', state.crashReason);
    finish(mission, `Crash: ${state.crashReason}`, state);
  }

  events.push(...mission.events);
  mission.events = [];
  return events;
}

/** Called when the pilot pulls the release handle. Only the drop mission has anything to drop. */
export function releaseCargo(mission, state) {
  if (mission.id !== 'drop' || mission.released) return null;
  if (state.onGround || state.agl < 40) return { refused: 'Too low — climbing above 80 m first would be kinder to the crate.' };
  mission.released = true;
  mission.releasedAt = { x: state.position.x, y: state.position.y, z: state.position.z, agl: state.agl };
  const chuteOpen = state.agl > 60;
  const heightBonus = state.agl >= 80 && state.agl <= 160 ? 180 : 40;
  mission.score += heightBonus;
  return { release: mission.releasedAt, chuteOpen, heightBonus };
}

/** The crate is on the ground: score it against the middle of the drop square. */
export function scoreCrate(mission, position) {
  const error = Math.hypot(position.x - LANDMARKS.camp.x, position.z - LANDMARKS.camp.z);
  const points = Math.max(0, Math.round(1200 - error * 3.2));
  mission.crateLanding = { error, points };
  mission.score += points;
  emit(mission, error < 25 ? 'gate' : 'info', `Crate down ${error.toFixed(0)} m from the square (+${points})`);
  return mission.crateLanding;
}

function finish(mission, reason, state) {
  if (mission.phase !== 'flying') return mission;
  mission.phase = 'done';
  mission.reason = reason;
  const lines = [];
  const minutes = Math.floor(mission.elapsed / 60);
  const seconds = Math.floor(mission.elapsed % 60);
  lines.push(`Flight time ${minutes}:${String(seconds).padStart(2, '0')}`);
  lines.push(`Distance flown ${(mission.flownDistance / 1000).toFixed(1)} km`);
  lines.push(`Highest point ${Math.round(mission.maxAltitude)} m AGL`);
  if (mission.id === 'rings') lines.push(`Gates cleared ${mission.gatesPassed} of ${mission.rings.length}`);
  if (mission.id === 'drop' && mission.crateLanding) lines.push(`Crate accuracy ${mission.crateLanding.error.toFixed(0)} m`);
  if (mission.landing) lines.push(`Landing ${mission.landing.verdict} at ${Math.round(mission.landing.verticalFpm)} fpm`);
  if (state) lines.push(`Fuel left ${Math.round(state.fuel * 100)}%`);
  mission.report = { reason, lines, score: mission.score };
  return mission;
}

export function missionGrade(score) {
  if (score >= 1600) return { label: 'Decorated', stars: 3 };
  if (score >= 900) return { label: 'Signed off', stars: 2 };
  if (score >= 300) return { label: 'Passable', stars: 1 };
  return { label: 'Needs work', stars: 0 };
}

export { KEY_HINT };
