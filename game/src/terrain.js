// The land itself: the Kelapa Reach is an analytic heightfield, so the same function shapes the
// geometry, decides what the aircraft's wheels and hull touch, and colours the ground.
import { clamp, fbm, smoothstep, valueNoise } from './mathkit.js';

export const SEA_LEVEL = 0;
export const WORLD_RADIUS = 3400;

/** One broad plain under the airstrip, then the hills and the outlying islands around it. */
export const ISLANDS = [
  { name: 'Nipa plain', x: 60, z: 0, radius: 1725, peak: 20, falloff: 1.15, seed: 21, warp: 0.18 },
  { name: 'Bukit Hijau', x: -1500, z: -450, radius: 1150, peak: 280, falloff: 1.7, seed: 5, warp: 0.35 },
  { name: 'Karang Ridge', x: -1820, z: -1850, radius: 1080, peak: 430, falloff: 1.6, seed: 9, warp: 0.4 },
  { name: 'Telaga Point', x: 320, z: 1580, radius: 640, peak: 130, falloff: 1.5, seed: 13, warp: 0.3 },
  { name: 'Pulau Kecil', x: 1700, z: -760, radius: 540, peak: 175, falloff: 1.5, seed: 17, warp: 0.32 },
  { name: 'Batu Islet', x: 2450, z: 760, radius: 210, peak: 46, falloff: 1.4, seed: 27, warp: 0.25 },
  { name: 'Selat Spit', x: -1280, z: 1220, radius: 470, peak: 96, falloff: 1.5, seed: 33, warp: 0.3 },
  { name: 'Gull Cays', x: 900, z: 2100, radius: 300, peak: 34, falloff: 1.35, seed: 41, warp: 0.2 },
];

/** Runway 09/27 at Nipa Bay: 620 m of crushed coral on the east shore, 8 m above the sea. */
export const RUNWAY = {
  field: 'Nipa Bay',
  center: { x: 330, z: 0 },
  heading: 270,
  length: 620,
  width: 34,
  elevation: 8,
  threshold: { x1: 330 - 310, x2: 330 + 310 },
};

const SEA_FLOOR = -9;
const PLATEAU_HALF_X = 430;
const PLATEAU_HALF_Z = 170;
const PLATEAU_BLEND = 250;

/** 1 across the flattened airfield shelf, 0 out on the open land (and the sea). */
export function airfieldPlateauWeight(x, z) {
  const dx = Math.max(0, Math.abs(x - RUNWAY.center.x) - PLATEAU_HALF_X);
  const dz = Math.max(0, Math.abs(z - RUNWAY.center.z) - PLATEAU_HALF_Z);
  return 1 - smoothstep(0, PLATEAU_BLEND, Math.hypot(dx, dz));
}

export function terrainHeightAt(x, z) {
  let height = SEA_FLOOR;
  for (const island of ISLANDS) {
    const dx = x - island.x;
    const dz = z - island.z;
    const distance = Math.hypot(dx, dz);
    if (distance > island.radius * (island.falloff + 0.25)) continue;
    const falloff = clamp(1 - distance / (island.radius * island.falloff), 0, 1);
    if (falloff <= 0) continue;
    const warp = 1 + island.warp * fbm(x * 0.0011, z * 0.0011, 3, island.seed);
    height += island.peak * Math.pow(falloff, island.falloff) * warp;
  }

  const plateau = airfieldPlateauWeight(x, z);
  const land = clamp((height - 2) / 34, 0, 1);
  const relief = fbm(x * 0.0035, z * 0.0035, 4, 7) * 7 * land;
  const grain = fbm(x * 0.0125, z * 0.0125, 3, 11) * 1.7 * land;
  height += (relief + grain) * (1 - plateau);

  const shelf = RUNWAY.elevation + fbm(x * 0.004, z * 0.004, 2, 71) * 0.7;
  return height * (1 - plateau) + shelf * plateau;
}

/** Upward normal of the heightfield at a point, by central differences. */
export function terrainNormalAt(x, z, step = 6) {
  const hx = terrainHeightAt(x + step, z) - terrainHeightAt(x - step, z);
  const hz = terrainHeightAt(x, z + step) - terrainHeightAt(x, z - step);
  const nx = -hx;
  const ny = 2 * step;
  const nz = -hz;
  const length = Math.hypot(nx, ny, nz) || 1;
  return { x: nx / length, y: ny / length, z: nz / length };
}

export function terrainSlopeAt(x, z) {
  return 1 - terrainNormalAt(x, z).y;
}

export function isOverWater(x, z) {
  return terrainHeightAt(x, z) <= SEA_LEVEL;
}

/** The point on the runway's centreline nearest (x, z), with along- and cross-track metres. */
export function runwayTrack(x, z) {
  const along = x - RUNWAY.center.x;
  const cross = z - RUNWAY.center.z;
  const halfLength = RUNWAY.length / 2;
  return {
    along: clamp(along, -halfLength, halfLength),
    cross,
    beyondThreshold: Math.max(0, Math.abs(along) - halfLength),
    inside: Math.abs(along) <= halfLength && Math.abs(cross) <= RUNWAY.width / 2,
  };
}

/** What the wheels (or the hull) would touch here. */
export function surfaceAt(x, z) {
  const height = terrainHeightAt(x, z);
  if (height <= SEA_LEVEL) return { kind: 'water', height: SEA_LEVEL, friction: 0.92, hardness: 0.85 };
  const track = runwayTrack(x, z);
  if (track.inside) return { kind: 'runway', height: RUNWAY.elevation, friction: 0.98, hardness: 1 };
  if (height <= RUNWAY.elevation + 1.6 && airfieldPlateauWeight(x, z) > 0.45) {
    return { kind: 'apron', height, friction: 0.94, hardness: 0.95 };
  }
  const slope = terrainSlopeAt(x, z);
  return { kind: slope > 0.45 ? 'rock' : 'grass', height, friction: 0.62, hardness: slope > 0.45 ? 1 : 0.7 };
}

/** Height of the ground the aircraft flies over, with the sea counted as a surface. */
export function groundHeightAt(x, z) {
  return Math.max(terrainHeightAt(x, z), SEA_LEVEL);
}

/** Places worth flying to: the airstrip, the survey camp and the lagoon marker buoys. */
export const LANDMARKS = {
  airfield: { name: 'Nipa Bay airstrip', x: RUNWAY.center.x, z: RUNWAY.center.z, y: RUNWAY.elevation },
  camp: { name: 'Telaga Point survey camp', x: 320, z: 1580, y: terrainHeightAt(320, 1580) },
  tower: { name: 'Nipa control tower', x: RUNWAY.center.x - 120, z: -120, y: RUNWAY.elevation },
  lagoon: { name: 'Karang lagoon', x: 1900, z: 200, y: SEA_LEVEL },
};

/** A gust field: steady westerly wind with slow rolling variation, in world metres per second. */
export function windAt(x, z, time) {
  const roll = valueNoise(x * 0.0006 + time * 0.05, z * 0.0006 - time * 0.03, 3);
  const gust = valueNoise(x * 0.002 + time * 0.1, z * 0.002 + time * 0.08, 8);
  const speed = 3.6 + roll * 1.1 + gust * 0.6;
  const direction = Math.PI * 0.5 + roll * 0.16;
  return { x: Math.sin(direction) * speed, y: gust * 0.3, z: Math.cos(direction) * speed };
}

export const ACTIVE_RUNWAY = '27';
