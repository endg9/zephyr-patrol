// Everything a pilot actually looks at from the air: the aerodrome, the target rings, the survey
// camp with its drop square, lagoon buoys, a couple of fishing boats and the smoke on the ridge.
import * as THREE from '../vendor/three.module.min.js';
import { LANDMARKS, RUNWAY, SEA_LEVEL, terrainHeightAt } from './terrain.js';
import { clamp, mulberry32 } from './mathkit.js';

const WOOD = 0x6f5636;
const METAL = 0xb9bcc2;
const TENT = 0xd8cfae;
const CRATE = 0xa9853f;

/** The aerodrome: hangar, tower, fuel drums, a windsock and a beacon. */
export function buildAerodrome(scene) {
  const group = new THREE.Group();
  group.name = 'aerodrome';
  const ground = RUNWAY.elevation;
  const wood = new THREE.MeshLambertMaterial({ color: WOOD, flatShading: true });
  const metal = new THREE.MeshLambertMaterial({ color: METAL, flatShading: true });
  const glass = new THREE.MeshPhongMaterial({ color: 0x9fd0e2, transparent: true, opacity: 0.65, shininess: 80 });

  const hangar = new THREE.Group();
  const shell = new THREE.Mesh(new THREE.CylinderGeometry(11, 11, 26, 14, 1, false, 0, Math.PI), metal);
  shell.rotation.z = Math.PI / 2;
  shell.rotation.y = Math.PI / 2;
  hangar.add(shell);
  const floor = new THREE.Mesh(new THREE.BoxGeometry(26, 0.4, 22), new THREE.MeshLambertMaterial({ color: 0x8f8b83, flatShading: true }));
  floor.position.y = -10.6;
  hangar.add(floor);
  hangar.position.set(RUNWAY.center.x - 150, ground + 10.4, RUNWAY.center.z - 128);
  group.add(hangar);

  const tower = new THREE.Group();
  const shaft = new THREE.Mesh(new THREE.BoxGeometry(7, 13, 7), new THREE.MeshLambertMaterial({ color: 0xcfc7b4, flatShading: true }));
  shaft.position.y = 6.5;
  tower.add(shaft);
  const cabin = new THREE.Mesh(new THREE.BoxGeometry(8.6, 3.4, 8.6), glass);
  cabin.position.y = 14.5;
  tower.add(cabin);
  const roof = new THREE.Mesh(new THREE.BoxGeometry(9.6, 0.6, 9.6), metal);
  roof.position.y = 16.5;
  tower.add(roof);
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 7, 6), metal);
  mast.position.y = 20.2;
  tower.add(mast);
  tower.position.set(LANDMARKS.tower.x, ground, LANDMARKS.tower.z);
  group.add(tower);
  const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.7, 8, 6), new THREE.MeshBasicMaterial({ color: 0x7fe08a }));
  beacon.position.set(LANDMARKS.tower.x, ground + 24, LANDMARKS.tower.z);
  group.add(beacon);

  const drum = new THREE.CylinderGeometry(0.65, 0.65, 1.7, 8);
  const drums = new THREE.InstancedMesh(drum, new THREE.MeshLambertMaterial({ color: 0xb04a3a, flatShading: true }), 12);
  const matrix = new THREE.Matrix4();
  for (let i = 0; i < 12; i++) {
    matrix.makeTranslation(
      RUNWAY.center.x - 40 + (i % 4) * 2.2,
      ground + 0.85,
      RUNWAY.center.z - 96 + Math.floor(i / 4) * 2.4,
    );
    drums.setMatrixAt(i, matrix);
  }
  group.add(drums);

  const crateGeometry = new THREE.BoxGeometry(1.6, 1.6, 1.6);
  const crateMaterial = new THREE.MeshLambertMaterial({ color: CRATE, flatShading: true });
  const crates = new THREE.InstancedMesh(crateGeometry, crateMaterial, 8);
  for (let i = 0; i < 8; i++) {
    matrix.makeTranslation(RUNWAY.center.x + 60 + (i % 4) * 1.8, ground + 0.9 + (i % 2) * 1.6, RUNWAY.center.z - 92 - Math.floor(i / 4) * 2);
    crates.setMatrixAt(i, matrix);
  }
  group.add(crates);

  const windsock = buildWindsock();
  windsock.position.set(RUNWAY.center.x - 90, ground, RUNWAY.center.z + 42);
  group.add(windsock);
  scene.add(group);
  return { group, windsock, beacon };
}

function buildWindsock() {
  const group = new THREE.Group();
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, 9, 6), new THREE.MeshLambertMaterial({ color: METAL, flatShading: true }));
  pole.position.y = 4.5;
  group.add(pole);
  const sock = new THREE.Group();
  sock.position.y = 8.6;
  const stripes = [0xe4553f, 0xf3efe2, 0xe4553f];
  stripes.forEach((colour, index) => {
    const cone = new THREE.Mesh(
      new THREE.CylinderGeometry(0.55 - index * 0.1, 0.75 - index * 0.1, 1.3, 8, 1, true),
      new THREE.MeshLambertMaterial({ color: colour, side: THREE.DoubleSide, flatShading: true }),
    );
    cone.rotation.z = Math.PI / 2;
    cone.position.x = 1.1 + index * 1.3;
    sock.add(cone);
  });
  group.add(sock);
  group.userData.sock = sock;
  return group;
}

/** The ring course: numbered gates the pilot has to fly through, in order. */
export function buildRings(scene, rings, radius = 22) {
  const group = new THREE.Group();
  group.name = 'rings';
  const torus = new THREE.TorusGeometry(radius, 1.5, 8, 26);
  const open = new THREE.MeshLambertMaterial({ color: 0x54d6c8, emissive: 0x0d4a46, flatShading: true });
  const next = new THREE.MeshLambertMaterial({ color: 0xffd66b, emissive: 0x6a4a00, flatShading: true });
  const passed = new THREE.MeshLambertMaterial({ color: 0x6f8a7d, flatShading: true });
  const meshes = rings.map((ring) => {
    const mesh = new THREE.Mesh(torus, open.clone());
    mesh.position.set(ring.x, ring.y, ring.z);
    // A torus opens along +Z, so aim that axis down the course: the hoop always faces the pilot.
    const normal = new THREE.Vector3(ring.normal?.x ?? 0, 0, ring.normal?.z ?? 1).normalize();
    mesh.lookAt(mesh.position.clone().add(normal));
    mesh.userData.normal = normal;
    group.add(mesh);
    return mesh;
  });
  scene.add(group);
  return { group, meshes, materials: { open, next, passed, torus } };
}

/** The survey camp at Telaga Point and the drop square the crate is meant to land in. */
export function buildCamp(scene) {
  const group = new THREE.Group();
  group.name = 'camp';
  const base = terrainHeightAt(LANDMARKS.camp.x, LANDMARKS.camp.z);
  const y = Math.max(base, SEA_LEVEL + 1.4);
  const random = mulberry32(77);
  for (let i = 0; i < 5; i++) {
    const tent = new THREE.Mesh(
      new THREE.ConeGeometry(2.6, 2.6, 6),
      new THREE.MeshLambertMaterial({ color: TENT, flatShading: true }),
    );
    const angle = (i / 5) * Math.PI * 2;
    tent.position.set(LANDMARKS.camp.x + Math.cos(angle) * 11, y + 1.3, LANDMARKS.camp.z + Math.sin(angle) * 11);
    tent.rotation.y = random() * Math.PI;
    group.add(tent);
  }
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, 9, 6), new THREE.MeshLambertMaterial({ color: METAL, flatShading: true }));
  mast.position.set(LANDMARKS.camp.x, y + 4.5, LANDMARKS.camp.z);
  group.add(mast);
  const flag = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 1.8), new THREE.MeshLambertMaterial({ color: 0xe4553f, side: THREE.DoubleSide }));
  flag.position.set(LANDMARKS.camp.x + 1.7, y + 8.2, LANDMARKS.camp.z);
  group.add(flag);

  const square = new THREE.Mesh(
    new THREE.PlaneGeometry(46, 46),
    new THREE.MeshLambertMaterial({ map: dropSquareTexture(), transparent: true, side: THREE.DoubleSide }),
  );
  square.rotation.x = -Math.PI / 2;
  square.position.set(LANDMARKS.camp.x, y + 0.22, LANDMARKS.camp.z);
  group.add(square);

  const smoke = [];
  for (let i = 0; i < 7; i++) {
    const puff = new THREE.Sprite(
      new THREE.SpriteMaterial({ color: 0xcfc9bd, transparent: true, opacity: 0.5, depthWrite: false, fog: true }),
    );
    puff.scale.set(6 + i, 6 + i, 1);
    puff.position.set(LANDMARKS.camp.x + 5.5, y + 2 + i * 3.2, LANDMARKS.camp.z);
    puff.userData.rise = 2.2 + i * 0.2;
    group.add(puff);
    smoke.push(puff);
  }
  scene.add(group);
  return { group, smoke, flag, square, base: y };
}

function dropSquareTexture() {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const context = canvas.getContext('2d');
  context.clearRect(0, 0, size, size);
  context.strokeStyle = '#f6f0dd';
  context.lineWidth = 12;
  context.strokeRect(14, 14, size - 28, size - 28);
  context.strokeStyle = '#e4553f';
  context.lineWidth = 8;
  context.beginPath();
  context.moveTo(0, 0);
  context.lineTo(size, size);
  context.moveTo(size, 0);
  context.lineTo(0, size);
  context.stroke();
  context.strokeStyle = '#f6f0dd';
  context.lineWidth = 6;
  context.beginPath();
  context.arc(size / 2, size / 2, 46, 0, Math.PI * 2);
  context.stroke();
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/** Lagoon buoys, a couple of boats, and the smoke markers on the ridge. */
export function buildSeamarks(scene, { buoys = 10, boatCount = 4, seed = 5 } = {}) {
  const group = new THREE.Group();
  group.name = 'seamarks';
  const random = mulberry32(seed);
  const buoyGeometry = new THREE.ConeGeometry(1.5, 4.2, 8);
  const buoyMaterial = new THREE.MeshLambertMaterial({ color: 0xe4553f, flatShading: true });
  for (let i = 0; i < buoys; i++) {
    const angle = (i / buoys) * Math.PI * 2;
    const buoy = new THREE.Mesh(buoyGeometry, buoyMaterial);
    buoy.position.set(
      LANDMARKS.lagoon.x + Math.cos(angle) * (150 + random() * 260),
      SEA_LEVEL + 1.6,
      LANDMARKS.lagoon.z + Math.sin(angle) * (150 + random() * 260),
    );
    group.add(buoy);
  }
  const boats = [];
  for (let i = 0; i < boatCount; i++) {
    const boat = new THREE.Group();
    const hull = new THREE.Mesh(new THREE.BoxGeometry(9, 2.2, 3.4), new THREE.MeshLambertMaterial({ color: 0xded6c2, flatShading: true }));
    hull.position.y = 1.1;
    boat.add(hull);
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(3.2, 2.4, 2.6), new THREE.MeshLambertMaterial({ color: 0x7fa2b8, flatShading: true }));
    cabin.position.set(-1.2, 2.9, 0);
    boat.add(cabin);
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 7, 5), new THREE.MeshLambertMaterial({ color: METAL, flatShading: true }));
    mast.position.set(2.4, 5, 0);
    boat.add(mast);
    boat.position.set(
      LANDMARKS.lagoon.x + (random() - 0.5) * 900,
      SEA_LEVEL + 0.4,
      LANDMARKS.lagoon.z + (random() - 0.5) * 900,
    );
    boat.rotation.y = random() * Math.PI * 2;
    boat.userData.bob = random() * Math.PI * 2;
    group.add(boat);
    boats.push(boat);
  }
  scene.add(group);
  return { group, boats };
}

/** The crate slung under the aeroplane, and the parachute that opens when it is released. */
export function buildCargo(scene) {
  const crate = new THREE.Group();
  crate.name = 'cargo';
  const box = new THREE.Mesh(new THREE.BoxGeometry(1.5, 1.2, 1.5), new THREE.MeshLambertMaterial({ color: CRATE, flatShading: true }));
  crate.add(box);
  const band = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.2, 1.56), new THREE.MeshLambertMaterial({ color: 0x3f3a33, flatShading: true }));
  crate.add(band);
  const canopy = new THREE.Mesh(
    new THREE.SphereGeometry(3.4, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2),
    new THREE.MeshLambertMaterial({ color: 0xe8b74a, side: THREE.DoubleSide, flatShading: true }),
  );
  canopy.position.y = 3.6;
  canopy.visible = false;
  crate.add(canopy);
  crate.visible = false;
  scene.add(crate);
  return { crate, canopy, box, band };
}

/** The parachute crate falling under gravity with a bit of drift. */
export function stepCargo(cargo, dt, wind) {
  if (!cargo.active) return null;
  cargo.velocity.y += -9.81 * dt;
  cargo.velocity.x += (wind.x * 0.6 - cargo.velocity.x) * dt * 0.7;
  cargo.velocity.z += (wind.z * 0.6 - cargo.velocity.z) * dt * 0.7;
  if (cargo.chuteOpen) cargo.velocity.y = Math.max(cargo.velocity.y, -5.2);
  cargo.position.x += cargo.velocity.x * dt;
  cargo.position.y += cargo.velocity.y * dt;
  cargo.position.z += cargo.velocity.z * dt;
  cargo.spin += dt * (cargo.chuteOpen ? 0.4 : 1.6);
  const ground = terrainHeightAt(cargo.position.x, cargo.position.z);
  const landed = cargo.position.y <= ground + 0.7;
  return { landed, ground };
}

export function updateSeamarks(seamarks, elapsed, wind) {
  for (const boat of seamarks.boats) {
    boat.position.y = SEA_LEVEL + 0.4 + Math.sin(elapsed * 0.8 + boat.userData.bob) * 0.35;
    boat.rotation.z = Math.sin(elapsed * 0.6 + boat.userData.bob) * 0.05;
  }
}

export function updateWindsock(windsock, wind, elapsed) {
  const sock = windsock.userData.sock;
  const speed = Math.hypot(wind.x, wind.z);
  const heading = Math.atan2(wind.x, wind.z);
  sock.rotation.y = heading + Math.PI / 2;
  sock.rotation.z = clamp(0.35 + speed * 0.12, 0, 1.2) + Math.sin(elapsed * 2.1) * 0.04;
}
