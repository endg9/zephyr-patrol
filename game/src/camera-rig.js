// Three ways to watch the same flight: a chase view that leans into the turns, a cockpit view with
// the nose in frame, and a fixed perch for looking at the whole reach.
import * as THREE from '../vendor/three.module.min.js';
import { clamp, v3, vAdd, vSub, vScale, vLerp } from './mathkit.js';

const MODES = ['chase', 'cockpit', 'perch'];

export function createCameraRig(camera) {
  const rig = {
    mode: 'chase',
    shake: 0,
    camera,
    lookTarget: new THREE.Vector3(),
    position: new THREE.Vector3(),
    smoothing: 5.4,
    fov: 62,
  };
  setMode(rig, 'chase', null);
  return rig;
}

export function setMode(rig, mode, state) {
  rig.mode = MODES.includes(mode) ? mode : 'chase';
  if (rig.mode === 'cockpit') {
    rig.smoothing = 14;
    rig.fov = 72;
  } else if (rig.mode === 'perch') {
    rig.smoothing = 2.4;
    rig.fov = 46;
  } else {
    rig.smoothing = 5.4;
    rig.fov = 62;
  }
  rig.camera.fov = rig.fov;
  rig.camera.updateProjectionMatrix();
  if (state) snap(rig, state);
}

export function cycleMode(rig, state) {
  const next = MODES[(MODES.indexOf(rig.mode) + 1) % MODES.length];
  setMode(rig, next, state);
  return next;
}

function desired(rig, state, out, look) {
  const body = new THREE.Quaternion(state.attitude.x, state.attitude.y, state.attitude.z, state.attitude.w);
  const forward = new THREE.Vector3(0, 0, 1).applyQuaternion(body);
  const up = new THREE.Vector3(0, 1, 0).applyQuaternion(body);
  const right = new THREE.Vector3(1, 0, 0).applyQuaternion(body);
  const eye = new THREE.Vector3(state.position.x, state.position.y, state.position.z);
  const speed = Math.max(0, state.airspeed);

  if (rig.mode === 'cockpit') {
    // Just above the wing root and behind the windscreen, in the left seat, so the nose and prop lead the view.
    out.copy(eye).addScaledVector(forward, 1.05).addScaledVector(up, 1.06).addScaledVector(right, -0.42);
    look.copy(eye).addScaledVector(forward, 520).addScaledVector(up, 9);
    return;
  }
  if (rig.mode === 'perch') {
    const orbit = 0.35 + Math.sin(rig.orbitAngle ?? 0) * 0.0;
    out.set(eye.x - 190 * Math.cos(orbit), eye.y + 62, eye.z - 190 * Math.sin(orbit));
    look.copy(eye).addScaledVector(forward, 30);
    return;
  }

  // Chase: behind and a little above, leaning into the bank and pulling back as the aeroplane slows.
  const distance = 12.5 + speed * 0.055;
  const height = 3.1 + speed * 0.01;
  const lag = clamp(speed / 90, 0, 1);
  out.copy(eye).addScaledVector(forward, -distance).addScaledVector(up, height).addScaledVector(right, 0);
  out.y += Math.sin(rig.rollLag ?? 0) * 0.6;
  look.copy(eye).addScaledVector(forward, 42 + lag * 46).addScaledVector(up, 2.2);
}

export function updateCameraRig(rig, state, dt, elapsed) {
  rig.orbitAngle = (rig.orbitAngle ?? 0);
  rig.rollLag = (rig.rollLag ?? 0);
  const eye = new THREE.Vector3();
  const look = new THREE.Vector3();
  desired(rig, state, eye, look);
  const blend = rig.mode === 'perch' ? 1 - Math.exp(-dt * 1.6) : 1 - Math.exp(-dt * rig.smoothing);
  rig.position.lerp(eye, blend);
  rig.lookTarget.lerp(look, Math.min(1, blend * 1.5));
  const shakeAmount = rig.shake * 0.4 + clamp(state.effects?.buffet ?? 0, 0, 1) * 0.06 + (state.onGround ? clamp(state.groundSpeed / 60, 0, 1) * 0.05 : 0);
  const jitter = shakeAmount * (0.4 + Math.sin(elapsed * 47) * 0.6);
  rig.camera.position.copy(rig.position);
  if (jitter > 0.0005) {
    rig.camera.position.x += Math.sin(elapsed * 61) * jitter;
    rig.camera.position.y += Math.sin(elapsed * 53) * jitter;
  }
  rig.camera.up.set(0, 1, 0);
  if (rig.mode === 'cockpit') {
    const body = state.attitude;
    rig.camera.up.set(0, 1, 0).applyQuaternion(new THREE.Quaternion(body.x, body.y, body.z, body.w));
  }
  rig.camera.lookAt(rig.lookTarget);
  rig.shake = Math.max(0, rig.shake - dt * 1.6);
  return rig;
}

export function snap(rig, state) {
  const eye = new THREE.Vector3();
  const look = new THREE.Vector3();
  desired(rig, state, eye, look);
  rig.position.copy(eye);
  rig.lookTarget.copy(look);
  rig.camera.position.copy(eye);
  rig.camera.up.set(0, 1, 0);
  rig.camera.lookAt(look);
}

export function kick(rig, amount) {
  rig.shake = clamp((rig.shake ?? 0) + amount, 0, 1.4);
}
