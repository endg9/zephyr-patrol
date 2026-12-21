// Late-afternoon sky over the reach: a graded dome, a low sun in the west, and slow cloud decks.
import * as THREE from '../vendor/three.module.min.js';
import { mulberry32 } from './mathkit.js';

export const HORIZON_COLOR = new THREE.Color(0xf3c58c);
const SUN_DIRECTION = new THREE.Vector3(-0.72, 0.2, -0.66).normalize();

/** A big inverted sphere whose vertex colours run from warm horizon to deep zenith. */
export function buildSky(scene) {
  const geometry = new THREE.SphereGeometry(9000, 40, 26);
  const position = geometry.attributes.position;
  const colors = new Float32Array(position.count * 3);
  const zenith = new THREE.Color(0x2d68ad);
  const middle = new THREE.Color(0x86bce4);
  const horizon = new THREE.Color(0xffd7a3);
  const below = new THREE.Color(0xc0a887);
  const colour = new THREE.Color();
  for (let i = 0; i < position.count; i++) {
    const y = position.getY(i) / 9000;
    const t = Math.max(-1, Math.min(1, y));
    if (t >= 0) {
      const k = Math.pow(1 - t, 1.6);
      colour.copy(zenith).lerp(middle, Math.min(1, k * 2.1));
      if (k > 0.55) colour.lerp(horizon, (k - 0.55) / 0.45);
    } else {
      colour.copy(horizon).lerp(below, -t);
    }
    colors[i * 3] = colour.r;
    colors[i * 3 + 1] = colour.g;
    colors[i * 3 + 2] = colour.b;
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  const dome = new THREE.Mesh(
    geometry,
    new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false }),
  );
  dome.name = 'sky-dome';
  scene.add(dome);

  const sun = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: sunTexture(), color: 0xfff0cf, fog: false, depthWrite: false, transparent: true }),
  );
  sun.scale.set(1500, 1500, 1);
  sun.position.copy(SUN_DIRECTION).multiplyScalar(6500);
  sun.name = 'sun';
  scene.add(sun);
  return dome;
}

/** The sun's own disc, drawn once into a canvas: a warm core and a wide glow. */
function sunTexture() {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const context = canvas.getContext('2d');
  const gradient = context.createRadialGradient(size / 2, size / 2, 2, size / 2, size / 2, size / 2);
  gradient.addColorStop(0, 'rgba(255, 252, 240, 1)');
  gradient.addColorStop(0.16, 'rgba(255, 236, 190, 0.95)');
  gradient.addColorStop(0.42, 'rgba(255, 208, 140, 0.35)');
  gradient.addColorStop(1, 'rgba(255, 190, 120, 0)');
  context.fillStyle = gradient;
  context.fillRect(0, 0, size, size);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/** Low-poly cumulus: clusters of flat-shaded spheres that drift with the wind and wrap around. */
export function buildClouds(scene, { count = 26, seed = 4 } = {}) {
  const random = mulberry32(seed);
  // Unlit so a low amber sun cannot turn white cumulus into brown rocks.
  const material = new THREE.MeshBasicMaterial({ color: 0xfff4e2, flatShading: true, transparent: true, opacity: 0.95 });
  const shadowed = new THREE.MeshBasicMaterial({ color: 0xe7e3ee, flatShading: true, transparent: true, opacity: 0.92 });
  const group = new THREE.Group();
  group.name = 'clouds';
  const puffs = [];
  for (let i = 0; i < count; i++) {
    const cloud = new THREE.Group();
    const lobes = 3 + Math.floor(random() * 3);
    for (let lobe = 0; lobe < lobes; lobe++) {
      const radius = 90 + random() * 150;
      const puff = new THREE.Mesh(new THREE.IcosahedronGeometry(radius, 1), lobe === 0 ? material : shadowed);
      puff.position.set((lobe - lobes / 2) * radius * 1.2, random() * 40 - 20, random() * 60 - 30);
      puff.scale.set(1, 0.62, 0.85);
      cloud.add(puff);
    }
    const angle = random() * Math.PI * 2;
    const distance = 600 + random() * 3200;
    cloud.position.set(Math.sin(angle) * distance, 620 + random() * 900, Math.cos(angle) * distance);
    cloud.userData.drift = 6 + random() * 4;
    group.add(cloud);
    puffs.push(cloud);
  }
  scene.add(group);
  return { group, puffs, centreX: 0, centreZ: 0 };
}

export function updateClouds(clouds, seconds, wind, focus) {
  for (const cloud of clouds.puffs) {
    cloud.position.x += wind.x * cloud.userData.drift * 0.02 * seconds * 4;
    cloud.position.z += wind.z * cloud.userData.drift * 0.02 * seconds * 4;
    const dx = cloud.position.x - focus.x;
    const dz = cloud.position.z - focus.z;
    if (Math.hypot(dx, dz) > 5200) {
      cloud.position.x = focus.x - dx * 0.92;
      cloud.position.z = focus.z - dz * 0.92;
    }
  }
}
