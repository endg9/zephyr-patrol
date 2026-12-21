// The land, the sea and what grows on them: geometry built from terrain.js's heightfield, in one
// stylised low-poly look (flat-shaded facets, warm light, heavy haze on the horizon).
import * as THREE from '../vendor/three.module.min.js';
import { airfieldPlateauWeight, RUNWAY, SEA_LEVEL, LANDMARKS, terrainHeightAt } from './terrain.js';
import { clamp, fbm, lerp, mulberry32, smoothstep } from './mathkit.js';

const SAND = new THREE.Color(0xe8d5a8);
const GRASS = new THREE.Color(0x7ba14f);
const FOREST = new THREE.Color(0x486e3a);
const SCRUB = new THREE.Color(0x94a06a);
const ROCK = new THREE.Color(0x8b8377);
const DARK_ROCK = new THREE.Color(0x6a635b);
const BARE = new THREE.Color(0xc9cdc6);
const SHALLOW = new THREE.Color(0x3f8f96);

/** Ground colour for a point, from its height, slope and a little noise so the facets vary. */
export function terrainColorAt(x, z, height, slope) {
  const colour = new THREE.Color();
  const wobble = fbm(x * 0.006, z * 0.006, 3, 3) * 0.5 + 0.5;
  if (height < SEA_LEVEL + 1.4) {
    colour.copy(SHALLOW);
  } else if (height < SEA_LEVEL + 5) {
    colour.copy(SAND).lerp(GRASS, smoothstep(SEA_LEVEL + 2.6, SEA_LEVEL + 5, height) * 0.35);
  } else if (height < 90) {
    colour.copy(GRASS).lerp(FOREST, smoothstep(6, 80, height) * (0.35 + wobble * 0.5));
  } else if (height < 230) {
    colour.copy(FOREST).lerp(SCRUB, smoothstep(90, 220, height));
  } else {
    colour.copy(SCRUB).lerp(BARE, smoothstep(230, 330, height));
  }
  if (slope > 0.3) {
    colour.lerp(slope > 0.62 ? DARK_ROCK : ROCK, smoothstep(0.3, 0.75, slope) * 0.85);
  }
  return colour;
}

/** The island chain: one flat-shaded, vertex-coloured sheet read from terrainHeightAt. */
export function buildLand(scene, { size = 5200, segments = 264 } = {}) {
  const geometry = new THREE.PlaneGeometry(size, size, segments, segments);
  geometry.rotateX(-Math.PI / 2);
  const position = geometry.attributes.position;
  const colors = new Float32Array(position.count * 3);
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i);
    const z = position.getZ(i);
    const height = terrainHeightAt(x, z);
    position.setY(i, height);
    const slope = clamp((Math.abs(terrainHeightAt(x + 8, z) - height) + Math.abs(terrainHeightAt(x, z + 8) - height)) / 24, 0, 1);
    const colour = terrainColorAt(x, z, height, slope);
    colors[i * 3] = colour.r;
    colors[i * 3 + 1] = colour.g;
    colors[i * 3 + 2] = colour.b;
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geometry.computeBoundingSphere();
  const land = new THREE.Mesh(geometry, new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }));
  land.name = 'land';
  land.receiveShadow = false;
  scene.add(land);
  return land;
}

/** Open water out to the horizon, with long swell. */
export function buildSea(scene, { size = 16000, segments = 72 } = {}) {
  const geometry = new THREE.PlaneGeometry(size, size, segments, segments);
  geometry.rotateX(-Math.PI / 2);
  const base = Float32Array.from(geometry.attributes.position.array);
  const sea = new THREE.Mesh(
    geometry,
    new THREE.MeshPhongMaterial({
      color: 0x20628a,
      specular: 0xffe6bd,
      shininess: 90,
      flatShading: true,
      transparent: true,
      opacity: 0.93,
      side: THREE.DoubleSide,
    }),
  );
  sea.name = 'sea';
  sea.position.y = SEA_LEVEL - 0.4;
  scene.add(sea);
  return { mesh: sea, base, phase: 1.7 };
}

export function updateSea(sea, elapsed, focus) {
  const position = sea.mesh.geometry.attributes.position;
  const array = position.array;
  for (let i = 0; i < array.length; i += 3) {
    const x = sea.base[i];
    const z = sea.base[i + 2];
    array[i + 1] =
      Math.sin(x * 0.0075 + elapsed * 0.9) * 0.55 +
      Math.sin(z * 0.0055 - elapsed * 0.7) * 0.45 +
      Math.sin((x + z) * 0.017 + elapsed * 1.4) * 0.18;
  }
  position.needsUpdate = true;
  sea.mesh.position.x = Math.round(focus.x / sizeStep(sea)) * sizeStep(sea);
  sea.mesh.position.z = Math.round(focus.z / sizeStep(sea)) * sizeStep(sea);
}

function sizeStep(sea) {
  return sea.mesh.geometry.parameters.width / 8;
}

/** Palms along the coast and conifers up the hills, as two instanced meshes. */
export function buildVegetation(scene, { palms = 520, conifers = 700, seed = 11 } = {}) {
  const random = mulberry32(seed);
  const trunkGeometry = new THREE.CylinderGeometry(0.5, 0.85, 9, 5);
  trunkGeometry.translate(0, 4.5, 0);
  const frondGeometry = new THREE.IcosahedronGeometry(3.4, 0);
  frondGeometry.scale(1.5, 0.6, 1.5);
  frondGeometry.translate(0, 9.6, 0);
  const palmTrunks = new THREE.InstancedMesh(trunkGeometry, new THREE.MeshLambertMaterial({ color: 0x8a6f4b, flatShading: true }), palms);
  const palmFronds = new THREE.InstancedMesh(frondGeometry, new THREE.MeshLambertMaterial({ color: 0x4f8c3c, flatShading: true }), palms);
  const coniferGeometry = new THREE.ConeGeometry(4.6, 15, 6);
  coniferGeometry.translate(0, 7.5, 0);
  const conifersMesh = new THREE.InstancedMesh(coniferGeometry, new THREE.MeshLambertMaterial({ color: 0x3d6a35, flatShading: true }), conifers);
  for (const mesh of [palmTrunks, palmFronds, conifersMesh]) {
    mesh.frustumCulled = false;
    scene.add(mesh);
  }
  const matrix = new THREE.Matrix4();
  const tint = new THREE.Color();
  let planted = 0;
  let attempts = 0;
  while (planted < palms && attempts < palms * 60) {
    attempts++;
    const angle = random() * Math.PI * 2;
    const radius = 620 + random() * 780;
    const x = LANDMARKS.airfield.x - 200 + Math.cos(angle) * radius;
    const z = Math.sin(angle) * radius;
    const height = terrainHeightAt(x, z);
    if (height < SEA_LEVEL + 1.6 || height > 34) continue;
    if (airfieldPlateauWeight(x, z) > 0.25) continue;
    if (Math.abs(z - RUNWAY.center.z) < 90 && x > RUNWAY.threshold.x1 - 120 && x < RUNWAY.threshold.x2 + 120) continue;
    const scale = 0.8 + random() * 0.85;
    const spin = random() * Math.PI * 2;
    matrix.compose(
      new THREE.Vector3(x, height, z),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(0, spin, 0)),
      new THREE.Vector3(scale, scale * (0.85 + random() * 0.4), scale),
    );
    palmTrunks.setMatrixAt(planted, matrix);
    palmFronds.setMatrixAt(planted, matrix);
    tint.setHSL(0.25 + random() * 0.05, 0.42, 0.32 + random() * 0.12);
    palmFronds.setColorAt(planted, tint);
    planted++;
  }
  palmTrunks.count = planted;
  palmFronds.count = planted;
  let seeded = 0;
  attempts = 0;
  while (seeded < conifers && attempts < conifers * 60) {
    attempts++;
    const angle = random() * Math.PI * 2;
    const radius = 700 + random() * 1500;
    const x = -900 + Math.cos(angle) * radius;
    const z = -400 + Math.sin(angle) * radius;
    const height = terrainHeightAt(x, z);
    if (height < 46 || height > 300) continue;
    const scale = 0.9 + random() * 1.1;
    matrix.compose(
      new THREE.Vector3(x, height, z),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(0, random() * Math.PI * 2, 0)),
      new THREE.Vector3(scale, scale * (0.9 + random()), scale),
    );
    conifersMesh.setMatrixAt(seeded, matrix);
    tint.setHSL(0.3, 0.35, 0.22 + random() * 0.1);
    conifersMesh.setColorAt(seeded, tint);
    seeded++;
  }
  conifersMesh.count = seeded;
  return { palmTrunks, palmFronds, conifersMesh, palmsPlanted: planted, conifersPlanted: seeded };
}

/** The runway itself: a textured strip with markings, plus edge lights and a taxiway. */
export function buildRunway(scene) {
  const strip = new THREE.Mesh(
    new THREE.PlaneGeometry(RUNWAY.length, RUNWAY.width + 12),
    new THREE.MeshLambertMaterial({ map: runwayTexture(), flatShading: false }),
  );
  strip.rotation.x = -Math.PI / 2;
  strip.position.set(RUNWAY.center.x, RUNWAY.elevation + 0.28, RUNWAY.center.z);
  strip.name = 'runway';
  scene.add(strip);

  const apron = new THREE.Mesh(
    new THREE.PlaneGeometry(420, 150),
    new THREE.MeshLambertMaterial({ color: 0xb3ab98, flatShading: true }),
  );
  apron.rotation.x = -Math.PI / 2;
  apron.position.set(RUNWAY.center.x - 30, RUNWAY.elevation + 0.22, RUNWAY.center.z - 130);
  apron.name = 'apron';
  scene.add(apron);

  const taxiway = new THREE.Mesh(
    new THREE.PlaneGeometry(30, 120),
    new THREE.MeshLambertMaterial({ color: 0xa9a191, flatShading: true }),
  );
  taxiway.rotation.x = -Math.PI / 2;
  taxiway.position.set(RUNWAY.center.x - 30, RUNWAY.elevation + 0.24, RUNWAY.center.z - 66);
  scene.add(taxiway);

  const lightGeometry = new THREE.SphereGeometry(1.5, 6, 5);
  const edgeLight = new THREE.MeshBasicMaterial({ color: 0xfff2cf });
  const greenLight = new THREE.MeshBasicMaterial({ color: 0x6ef0a0 });
  const redLight = new THREE.MeshBasicMaterial({ color: 0xff7a6a });
  const lights = new THREE.InstancedMesh(lightGeometry, edgeLight, 64);
  const matrix = new THREE.Matrix4();
  let index = 0;
  for (let along = -RUNWAY.length / 2; along <= RUNWAY.length / 2; along += 40) {
    for (const side of [-1, 1]) {
      matrix.makeTranslation(RUNWAY.center.x + along, RUNWAY.elevation + 0.9, RUNWAY.center.z + side * (RUNWAY.width / 2 + 3));
      lights.setMatrixAt(index++, matrix);
    }
  }
  lights.count = index;
  lights.frustumCulled = false;
  scene.add(lights);
  const thresholdLights = new THREE.InstancedMesh(lightGeometry, greenLight, 2);
  thresholdLights.setMatrixAt(0, matrix.makeTranslation(RUNWAY.threshold.x2, RUNWAY.elevation + 0.9, RUNWAY.center.z));
  thresholdLights.setMatrixAt(1, matrix.makeTranslation(RUNWAY.threshold.x1, RUNWAY.elevation + 0.9, RUNWAY.center.z));
  scene.add(thresholdLights);
  const thresholdRed = new THREE.InstancedMesh(lightGeometry, redLight, 1);
  thresholdRed.setMatrixAt(0, matrix.makeTranslation(RUNWAY.center.x + 120, RUNWAY.elevation + 1.4, RUNWAY.center.z));
  scene.add(thresholdRed);
  return { strip, apron, taxiway, lights };
}

/** Runway markings drawn in code: crushed coral, piano keys, centreline, aiming blocks and numbers. */
export function runwayTexture() {
  const width = 2048;
  const height = 256;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  context.fillStyle = '#4b4a48';
  context.fillRect(0, 0, width, height);
  const grain = mulberry32(99);
  for (let i = 0; i < 5200; i++) {
    const shade = 60 + Math.floor(grain() * 46);
    context.fillStyle = `rgba(${shade},${shade},${shade - 4},0.5)`;
    context.fillRect(grain() * width, grain() * height, 3, 2);
  }
  context.fillStyle = '#efeadb';
  const stripe = 7;
  const centreStart = width * 0.14;
  const centreEnd = width * 0.86;
  for (let x = centreStart; x < centreEnd; x += 62) {
    context.fillRect(x, height / 2 - stripe / 2, 34, stripe);
  }
  for (const end of [0, 1]) {
    const from = end === 0 ? 0 : width - 120;
    context.fillRect(from, height * 0.18, 120, height * 0.64);
    context.fillStyle = '#4b4a48';
    for (let key = 0; key < 6; key++) {
      const keyHeight = (height * 0.64) / 10;
      context.fillRect(from + 8, height * 0.18 + key * (keyHeight * 1.8), 104, keyHeight);
    }
    context.fillStyle = '#efeadb';
    for (const side of [-1, 1]) {
      const y = height / 2 + side * (height * 0.24) - 12;
      context.fillRect(from + (end === 0 ? 190 : -70), y, 60, 26);
      context.fillRect(from + (end === 0 ? 290 : -170), y, 60, 26);
    }
    context.save();
    context.translate(from + (end === 0 ? 250 : -250), height / 2);
    context.rotate(end === 0 ? Math.PI / 2 : -Math.PI / 2);
    context.fillStyle = '#efeadb';
    context.font = 'bold 116px "Arial Narrow", Arial, sans-serif';
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.fillText(end === 0 ? '09' : '27', 0, 0);
    context.restore();
    context.fillStyle = '#efeadb';
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}
