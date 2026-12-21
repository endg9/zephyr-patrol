// Keyboard and mouse, kept in one place: held keys become smooth control deflections, single presses
// become one-shot actions, and the mouse can be latched on as a stick for pilots who prefer it.
// Arrow keys and the WASD cluster both fly the aeroplane; W/S are the throttle, as the menu promises.
const AXIS_KEYS = {
  pitchUp: ['ArrowUp'],
  pitchDown: ['ArrowDown'],
  rollLeft: ['KeyA', 'ArrowLeft'],
  rollRight: ['KeyD', 'ArrowRight'],
  yawLeft: ['KeyQ'],
  yawRight: ['KeyE'],
  throttleUp: ['KeyW', 'ShiftLeft', 'ShiftRight'],
  throttleDown: ['KeyS'],
  brakes: ['Space', 'KeyB'],
};

const ACTION_KEYS = {
  KeyG: 'gear',
  KeyF: 'flaps',
  KeyC: 'camera',
  KeyP: 'pause',
  Escape: 'pause',
  KeyX: 'release',
  KeyM: 'mouseStick',
  KeyR: 'restart',
};

export function createInput(canvas, { onAction } = {}) {
  const held = new Set();
  const input = {
    controls: { pitch: 0, roll: 0, yaw: 0, throttleUp: false, throttleDown: false, wheelBrakes: false },
    mouseStick: false,
    mouse: { x: 0, y: 0, active: false },
    pointerLocked: false,
  };

  const setHeld = (code, down) => {
    if (down) held.add(code);
    else held.delete(code);
  };

  window.addEventListener('keydown', (event) => {
    if (event.repeat) {
      setHeld(event.code, true);
      return;
    }
    setHeld(event.code, true);
    const action = ACTION_KEYS[event.code];
    if (action) {
      if (action === 'mouseStick') {
        input.mouseStick = !input.mouseStick;
        onAction?.('mouseStick', input.mouseStick);
      } else {
        onAction?.(action);
      }
    }
    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(event.code)) event.preventDefault();
  });
  window.addEventListener('keyup', (event) => setHeld(event.code, false));
  window.addEventListener('blur', () => {
    held.clear();
    input.controls.pitch = 0;
    input.controls.roll = 0;
  });

  const anyHeld = (list) => list.some((code) => held.has(code));

  canvas.addEventListener('mousedown', (event) => {
    if (!input.mouseStick) {
      canvas.requestPointerLock?.();
      return;
    }
    if (event.button === 0) input.mouse.down = true;
  });
  window.addEventListener('mouseup', () => {
    input.mouse.down = false;
  });
  document.addEventListener('pointerlockchange', () => {
    input.pointerLocked = document.pointerLockElement === canvas;
  });
  window.addEventListener('mousemove', (event) => {
    if (!input.mouseStick) return;
    const scale = 1 / (window.innerHeight * 0.3);
    input.mouse.x = Math.max(-1, Math.min(1, input.mouse.x + event.movementX * scale * 2));
    input.mouse.y = Math.max(-1, Math.min(1, input.mouse.y + event.movementY * scale * 2));
    input.mouse.active = true;
  });

  const ease = (current, target, dt, rate) => current + (target - current) * Math.min(1, dt * rate);

  input.update = (dt, flying) => {
    const controls = input.controls;
    let pitch = (anyHeld(AXIS_KEYS.pitchDown) ? 1 : 0) + (anyHeld(AXIS_KEYS.pitchUp) ? -1 : 0);
    let roll = (anyHeld(AXIS_KEYS.rollRight) ? 1 : 0) + (anyHeld(AXIS_KEYS.rollLeft) ? -1 : 0);
    let yaw = (anyHeld(AXIS_KEYS.yawRight) ? 1 : 0) + (anyHeld(AXIS_KEYS.yawLeft) ? -1 : 0);
    if (input.mouseStick && input.mouse.active) {
      pitch = Math.max(-1, Math.min(1, pitch + input.mouse.y * 1.15));
      roll = Math.max(-1, Math.min(1, roll + input.mouse.x * 1.15));
    }
    controls.pitch = ease(controls.pitch, flying ? pitch : 0, dt, 12);
    controls.roll = ease(controls.roll, flying ? roll : 0, dt, 12);
    controls.yaw = ease(controls.yaw, flying ? yaw : 0, dt, 9);
    controls.throttleUp = anyHeld(AXIS_KEYS.throttleUp);
    controls.throttleDown = anyHeld(AXIS_KEYS.throttleDown);
    controls.wheelBrakes = anyHeld(AXIS_KEYS.brakes) || Boolean(input.mouse.down);
    input.mouse.active = false;
    return controls;
  };

  input.reset = () => {
    held.clear();
    input.mouse.x = 0;
    input.mouse.y = 0;
    input.controls.pitch = 0;
    input.controls.roll = 0;
    input.controls.yaw = 0;
  };

  return input;
}
