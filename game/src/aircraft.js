// The Petrel S-2 itself: a high-wing taildragger assembled from primitives, with a livery drawn in
// code, control surfaces that follow the controls, nav lights, and a propeller that blurs.
import * as THREE from '../vendor/three.module.min.js';
import { clamp } from './mathkit.js';

const CREAM = 0xf3efe2;
const RED = 0xc4463a;
const DARK = 0x2c3138;
const GLASS = 0x8fc4d8;
const TIRE = 0x24262a;

/** Fuselage, wing, tail, gear and propeller, all parented so the whole aeroplane moves as one. */
export function buildAircraft() {
  const root = new THREE.Group();
  root.name = 'petrel-s2';
  const body = new THREE.Group();
  body.name = 'airframe';
  root.add(body);

  const cream = new THREE.MeshLambertMaterial({ color: CREAM, flatShading: true });
  const red = new THREE.MeshLambertMaterial({ color: RED, flatShading: true });
  const dark = new THREE.MeshLambertMaterial({ color: DARK, flatShading: true });
  const glass = new THREE.MeshPhongMaterial({ color: GLASS, transparent: true, opacity: 0.55, shininess: 90, flatShading: true });

  const fuselage = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 0.7, 5.4, 10), cream);
  fuselage.rotation.x = Math.PI / 2;
  fuselage.position.set(0, 0, 0.3);
  body.add(fuselage);

  const nose = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 0.62, 1.5, 10), cream);
  nose.rotation.x = Math.PI / 2;
  nose.position.set(0, 0.02, -2.85);
  body.add(nose);

  const tailCone = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.24, 2.4, 8), cream);
  tailCone.rotation.x = Math.PI / 2;
  tailCone.position.set(0, 0.24, 3.9);
  body.add(tailCone);
  body.add(stripe(-0.98));
  body.add(stripe(0.98));

  const canopy = new THREE.Mesh(new THREE.SphereGeometry(0.86, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), glass);
  canopy.position.set(0, 0.72, -0.15);
  canopy.scale.set(0.9, 0.75, 1.5);
  body.add(canopy);

  const wing = new THREE.Mesh(new THREE.BoxGeometry(10.6, 0.28, 2.1), cream);
  wing.position.set(0, 1.28, -0.2);
  body.add(wing);
  for (const side of [-1, 1]) {
    const tip = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.3, 2.12), red);
    tip.position.set(side * 4.55, 1.28, -0.2);
    body.add(tip);
    const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 1.5, 6), dark);
    strut.position.set(side * 1.7, 0.65, -0.2);
    strut.rotation.z = side * 0.22;
    body.add(strut);
  }

  const fin = new THREE.Mesh(new THREE.BoxGeometry(0.18, 1.7, 1.5), red);
  fin.position.set(0, 1.05, 4.6);
  body.add(fin);
  const rudder = new THREE.Mesh(new THREE.BoxGeometry(0.16, 1.4, 0.7), cream);
  rudder.position.set(0, 1.0, 5.5);
  body.add(rudder);
  const stabiliser = new THREE.Mesh(new THREE.BoxGeometry(3.7, 0.16, 1.15), cream);
  stabiliser.position.set(0, 0.5, 4.95);
  body.add(stabiliser);
  const elevator = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.14, 0.7), red);
  elevator.position.set(0, 0.5, 5.52);
  body.add(elevator);

  const gear = new THREE.Group();
  for (const side of [-1, 1]) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 1.35, 6), dark);
    leg.position.set(side * 1.15, -0.85, -0.55);
    leg.rotation.z = side * 0.25;
    gear.add(leg);
    const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.44, 0.44, 0.28, 12), new THREE.MeshLambertMaterial({ color: TIRE }));
    wheel.rotation.z = Math.PI / 2;
    wheel.position.set(side * 1.35, -1.42, -0.55);
    gear.add(wheel);
    const spat = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.3, 1.1), cream);
    spat.position.set(side * 1.35, -1.32, -0.55);
    gear.add(spat);
  }
  const tailWheel = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.16, 10), new THREE.MeshLambertMaterial({ color: TIRE }));
  tailWheel.rotation.z = Math.PI / 2;
  tailWheel.position.set(0, -0.62, 4.8);
  gear.add(tailWheel);
  body.add(gear);

  const propeller = new THREE.Group();
  propeller.name = 'propeller';
  propeller.position.set(0, 0.02, -3.62);
  const spinner = new THREE.Mesh(new THREE.ConeGeometry(0.34, 0.8, 10), red);
  spinner.rotation.x = -Math.PI / 2;
  spinner.position.z = -0.3;
  propeller.add(spinner);
  const blades = new THREE.Group();
  for (const angle of [0, Math.PI / 2]) {
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.24, 2.9, 0.09), dark);
    blade.rotation.z = angle;
    blades.add(blade);
  }
  propeller.add(blades);
  const disc = new THREE.Mesh(
    new THREE.CircleGeometry(1.5, 22),
    new THREE.MeshBasicMaterial({ color: 0xdfe8ef, transparent: true, opacity: 0.16, side: THREE.DoubleSide, depthWrite: false }),
  );
  disc.position.z = -0.16;
  propeller.add(disc);
  body.add(propeller);

  const lights = new THREE.Group();
  const navRed = new THREE.Mesh(new THREE.SphereGeometry(0.13, 6, 5), new THREE.MeshBasicMaterial({ color: 0xff4d3d }));
  navRed.position.set(-5.3, 1.32, -0.2);
  const navGreen = new THREE.Mesh(new THREE.SphereGeometry(0.13, 6, 5), new THREE.MeshBasicMaterial({ color: 0x5cff86 }));
  navGreen.position.set(5.3, 1.32, -0.2);
  const strobe = new THREE.Mesh(new THREE.SphereGeometry(0.15, 6, 5), new THREE.MeshBasicMaterial({ color: 0xfff6d0 }));
  strobe.position.set(0, 1.95, 4.6);
  lights.add(navRed, navGreen, strobe);
  body.add(lights);

  return {
    root,
    body,
    propeller,
    blades,
    disc,
    gears: [gear],
    surfaces: { rudder, elevator },
    strobe,
    wheels: gear.children.filter((child) => child.geometry && child.geometry.type === 'CylinderGeometry'),
  };
}

/** A cream panel with a red cheatline and the aeroplane's name, drawn once and mirrored on both sides. */
function stripe(side) {
  const panel = new THREE.Mesh(
    new THREE.PlaneGeometry(5.6, 1.5),
    new THREE.MeshLambertMaterial({ map: liveryTexture(), transparent: true, side: THREE.DoubleSide }),
  );
  panel.position.set(side * 0.97, -0.02, 0.3);
  panel.rotation.y = side > 0 ? Math.PI / 2 : -Math.PI / 2;
  panel.scale.x = side > 0 ? 1 : 1;
  return panel;
}

function liveryTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 256;
  const context = canvas.getContext('2d');
  context.clearRect(0, 0, 1024, 256);
  context.fillStyle = '#c4463a';
  context.fillRect(0, 104, 1024, 46);
  context.fillStyle = '#1f2429';
  context.font = 'bold 74px "Arial Narrow", Arial, sans-serif';
  context.fillText('PETREL S-2', 40, 84);
  context.font = 'bold 46px "Arial Narrow", Arial, sans-serif';
  context.fillStyle = '#8c2f26';
  context.fillText('PK-ZP2', 760, 214);
  context.font = 'bold 34px "Arial Narrow", Arial, sans-serif';
  context.fillStyle = '#5b6068';
  context.fillText('NIPA BAY FLYING CLUB', 40, 232);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/** Follow the flight model: spin the prop, move the tail surfaces, pulse the strobe, drop the gear. */
export function updateAircraft(model, state, elapsed) {
  const rpm = state.revolutions;
  model.blades.rotation.z += rpm * 0.0016 + 0.02;
  model.disc.material.opacity = clamp((rpm - 400) / 1800, 0, 1) * 0.22;
  model.surfaces.rudder.rotation.y = clamp(state.controls.yaw, -1, 1) * 0.45;
  model.surfaces.elevator.rotation.x = clamp(state.controls.pitch, -1, 1) * 0.35;
  model.strobe.visible = Math.sin(elapsed * 7) > 0.55;
  const gear = model.gears[0];
  gear.position.y = -(1 - state.gear) * 1.4;
  gear.visible = state.gear > 0.02;
}
