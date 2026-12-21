// Small helpers Zephyr Patrol needs everywhere: vectors, quaternions, curves and a seeded
// value-noise generator. Kept free of any renderer so the flight model can be tested in Node.

export function clamp(value, low, high) {
  return value < low ? low : value > high ? high : value;
}

export function lerp(a, b, t) {
  return a + (b - a) * t;
}

export function smoothstep(edge0, edge1, x) {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

export function degToRad(degrees) {
  return (degrees * Math.PI) / 180;
}

export function radToDeg(radians) {
  return (radians * 180) / Math.PI;
}

/** Wrap an angle in degrees into 0..360, for compass tapes and headings. */
export function wrapDegrees(degrees) {
  return ((degrees % 360) + 360) % 360;
}

export function v3(x = 0, y = 0, z = 0) {
  return { x, y, z };
}

export function vAdd(a, b) {
  return { x: a.x + b.x, y: a.y + b.y, z: a.z + b.z };
}

export function vSub(a, b) {
  return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z };
}

export function vScale(a, s) {
  return { x: a.x * s, y: a.y * s, z: a.z * s };
}

export function vDot(a, b) {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

export function vCross(a, b) {
  return {
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  };
}

export function vLength(a) {
  return Math.hypot(a.x, a.y, a.z);
}

export function vNormalize(a) {
  const length = vLength(a);
  return length < 1e-9 ? v3(0, 0, 0) : vScale(a, 1 / length);
}

export function vLerp(a, b, t) {
  return { x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t), z: lerp(a.z, b.z, t) };
}

export function vDistance(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
}

export function quatIdentity() {
  return { x: 0, y: 0, z: 0, w: 1 };
}

export function quatFromAxisAngle(axis, radians) {
  const half = radians * 0.5;
  const s = Math.sin(half);
  const n = vNormalize(axis);
  return { x: n.x * s, y: n.y * s, z: n.z * s, w: Math.cos(half) };
}

/** Quaternion product; rotating by a*b applies b first, in a's frame when a is the body attitude. */
export function quatMultiply(a, b) {
  return {
    x: a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y,
    y: a.w * b.y - a.x * b.z + a.y * b.w + a.z * b.x,
    z: a.w * b.z + a.x * b.y - a.y * b.x + a.z * b.w,
    w: a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z,
  };
}

export function quatConjugate(q) {
  return { x: -q.x, y: -q.y, z: -q.z, w: q.w };
}

export function quatNormalize(q) {
  const n = Math.hypot(q.x, q.y, q.z, q.w) || 1;
  return { x: q.x / n, y: q.y / n, z: q.z / n, w: q.w / n };
}

export function quatRotate(q, v) {
  const t = vCross({ x: q.x, y: q.y, z: q.z }, v);
  const u = vScale(t, 2);
  return vAdd(vAdd(v, vScale(u, q.w)), vCross({ x: q.x, y: q.y, z: q.z }, u));
}

/** Axis-angle in body axes, rolled into an attitude: used for pitch, roll and yaw rates. */
export function quatRotateBody(attitude, axis, radians) {
  return quatNormalize(quatMultiply(attitude, quatFromAxisAngle(axis, radians)));
}

/** Yaw, pitch and roll of an attitude in radians: +X is east, +Z is north, pitch up is positive. */
export function attitudeToEuler(q) {
  const forward = quatRotate(q, { x: 0, y: 0, z: 1 });
  const up = quatRotate(q, { x: 0, y: 1, z: 0 });
  const right = quatRotate(q, { x: 1, y: 0, z: 0 });
  const yaw = Math.atan2(forward.x, forward.z);
  const pitch = Math.asin(clamp(forward.y, -1, 1));
  const horizonRight = { x: Math.cos(yaw), y: 0, z: -Math.sin(yaw) };
  const roll = Math.atan2(-vDot(right, { x: 0, y: 1, z: 0 }), vDot(right, horizonRight));
  return { yaw, pitch, roll, forward, up, right };
}

export function attitudeFromEuler(yaw, pitch, roll) {
  const q = quatMultiply(
    quatFromAxisAngle({ x: 0, y: 1, z: 0 }, yaw),
    quatMultiply(
      quatFromAxisAngle({ x: 1, y: 0, z: 0 }, -pitch),
      quatFromAxisAngle({ x: 0, y: 0, z: 1 }, -roll),
    ),
  );
  return quatNormalize(q);
}

/** Body axes in world space: nose (+Z), right wing (+X), up (-Y of the model). */
export function bodyAxes(attitude) {
  return {
    forward: quatRotate(attitude, { x: 0, y: 0, z: 1 }),
    right: quatRotate(attitude, { x: 1, y: 0, z: 0 }),
    up: quatRotate(attitude, { x: 0, y: 1, z: 0 }),
  };
}

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function random() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hash2(ix, iz, seed) {
  let h = Math.imul(ix, 0x27d4eb2d) ^ Math.imul(iz, 0x165667b1) ^ Math.imul(seed, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967295;
}

/** Smooth value noise in [-1, 1]; the terrain, the wind and the clouds all read from it. */
export function valueNoise(x, z, seed = 1) {
  const x0 = Math.floor(x);
  const z0 = Math.floor(z);
  const tx = smoothstep(0, 1, x - x0);
  const tz = smoothstep(0, 1, z - z0);
  const c00 = hash2(x0, z0, seed);
  const c10 = hash2(x0 + 1, z0, seed);
  const c01 = hash2(x0, z0 + 1, seed);
  const c11 = hash2(x0 + 1, z0 + 1, seed);
  const top = lerp(c00, c10, tx);
  const bottom = lerp(c01, c11, tx);
  return lerp(top, bottom, tz) * 2 - 1;
}

export function fbm(x, z, octaves = 4, seed = 1) {
  let sum = 0;
  let amplitude = 1;
  let total = 0;
  let frequency = 1;
  for (let octave = 0; octave < octaves; octave++) {
    sum += valueNoise(x * frequency, z * frequency, seed + octave) * amplitude;
    total += amplitude;
    amplitude *= 0.5;
    frequency *= 2.03;
  }
  return sum / total;
}
