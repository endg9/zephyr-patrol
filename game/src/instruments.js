// The instrument panel: every dial here is drawn from the flight model's own numbers each frame, so
// the tapes, the horizon and the compass all agree with what the aeroplane is really doing.
import { clamp, radToDeg, wrapDegrees } from './mathkit.js';

const INK = 'rgba(238,244,248,0.92)';
const DIM = 'rgba(238,244,248,0.4)';
const AMBER = '#ffb347';
const GREEN = '#7fe08a';
const RED = '#ff6a5a';

function prepare(canvas) {
  const ratio = Math.min(2, window.devicePixelRatio || 1);
  const width = canvas.clientWidth || canvas.width;
  const height = canvas.clientHeight || canvas.height;
  if (canvas.width !== Math.floor(width * ratio) || canvas.height !== Math.floor(height * ratio)) {
    canvas.width = Math.floor(width * ratio);
    canvas.height = Math.floor(height * ratio);
  }
  const context = canvas.getContext('2d');
  context.setTransform(ratio, 0, 0, ratio, 0, 0);
  context.clearRect(0, 0, width, height);
  return { context, width, height };
}

function roundedBox(context, x, y, width, height) {
  const radius = 4;
  context.beginPath();
  context.moveTo(x + radius, y);
  context.arcTo(x + width, y, x + width, y + height, radius);
  context.arcTo(x + width, y + height, x, y + height, radius);
  context.arcTo(x, y + height, x, y, radius);
  context.arcTo(x, y, x + width, y, radius);
  context.closePath();
}

/** Vertical speed tape, in knots, with the current speed boxed and the flap and stall bands marked. */
export function drawAirspeedTape(canvas, telemetry, limits) {
  const { context, width, height } = prepare(canvas);
  const speed = telemetry.airspeedKt;
  const pixelsPerKnot = 3.1;
  const centre = height / 2;
  context.fillStyle = 'rgba(8,15,22,0.68)';
  roundedBox(context, 0, 0, width, height);
  context.fill();
  context.strokeStyle = 'rgba(255,255,255,0.14)';
  context.stroke();

  const top = speed + centre / pixelsPerKnot;
  const bottom = speed - centre / pixelsPerKnot;
  context.font = '600 12px "IBM Plex Mono", ui-monospace, monospace';
  context.textAlign = 'right';
  for (let value = Math.ceil(bottom / 5) * 5; value <= top; value += 5) {
    const y = centre + (speed - value) * pixelsPerKnot;
    const major = value % 20 === 0;
    context.strokeStyle = major ? DIM : 'rgba(238,244,248,0.2)';
    context.beginPath();
    context.moveTo(major ? width - 46 : width - 26, y);
    context.lineTo(width - 8, y);
    context.stroke();
    if (major) {
      context.fillStyle = INK;
      context.fillText(String(Math.round(value)), width - 50, y + 4);
    }
  }

  const stall = limits.stallKt;
  const flapStall = limits.flapStallKt;
  const never = limits.neverExceedKt;
  context.fillStyle = 'rgba(127,224,138,0.75)';
  context.fillRect(4, centre + (speed - flapStall) * pixelsPerKnot, 5, (flapStall - stall) * pixelsPerKnot);
  context.fillStyle = 'rgba(255,106,90,0.85)';
  context.fillRect(4, centre + (speed - never) * pixelsPerKnot, 5, (never - stall) * pixelsPerKnot);
  context.fillStyle = 'rgba(255,106,90,0.95)';
  context.fillRect(4, centre + (speed - (never + 24)) * pixelsPerKnot, 5, 24 * pixelsPerKnot);

  context.fillStyle = 'rgba(6,12,18,0.94)';
  roundedBox(context, 6, centre - 15, width - 12, 30);
  context.fill();
  context.strokeStyle = AMBER;
  context.lineWidth = 1.5;
  context.stroke();
  context.lineWidth = 1;
  context.fillStyle = AMBER;
  context.textAlign = 'center';
  context.font = '700 19px "IBM Plex Mono", ui-monospace, monospace';
  context.fillText(String(Math.round(speed)).padStart(3, ' '), width / 2 + 2, centre + 7);
  context.fillStyle = DIM;
  context.font = '600 10px "IBM Plex Mono", ui-monospace, monospace';
  context.fillText('KNOTS IAS', width / 2, height - 8);
  context.fillText(telemetry.flaps > 0.6 ? 'FLAP FULL' : telemetry.flaps > 0.05 ? 'FLAP HALF' : 'FLAP UP', width / 2, 14);
}

/** Altitude tape in feet with the radio altitude in metres under the box. */
export function drawAltitudeTape(canvas, telemetry) {
  const { context, width, height } = prepare(canvas);
  const feet = telemetry.altitudeMsl * 3.28084;
  const pixelsPerFoot = 0.062;
  const centre = height / 2;
  context.fillStyle = 'rgba(8,15,22,0.68)';
  roundedBox(context, 0, 0, width, height);
  context.fill();
  context.strokeStyle = 'rgba(255,255,255,0.14)';
  context.stroke();

  const top = feet + centre / pixelsPerFoot;
  const bottom = feet - centre / pixelsPerFoot;
  const step = 50;
  context.font = '600 12px "IBM Plex Mono", ui-monospace, monospace';
  context.textAlign = 'left';
  for (let value = Math.ceil(bottom / step) * step; value <= top; value += step) {
    const y = centre + (feet - value) * pixelsPerFoot;
    const major = value % 200 === 0;
    context.strokeStyle = major ? DIM : 'rgba(238,244,248,0.2)';
    context.beginPath();
    context.moveTo(8, y);
    context.lineTo(major ? 44 : 26, y);
    context.stroke();
    if (major && y > 30 && y < height - 26) {
      context.fillStyle = INK;
      context.fillText(String(Math.round(value)), 48, y + 4);
    }
  }
  context.fillStyle = 'rgba(6,12,18,0.94)';
  roundedBox(context, 6, centre - 15, width - 12, 30);
  context.fill();
  context.strokeStyle = AMBER;
  context.lineWidth = 1.5;
  context.stroke();
  context.lineWidth = 1;
  context.fillStyle = AMBER;
  context.textAlign = 'center';
  context.font = '700 20px "IBM Plex Mono", ui-monospace, monospace';
  context.fillText(String(Math.round(feet)), width / 2, centre + 7);
  context.fillStyle = DIM;
  context.font = '600 10px "IBM Plex Mono", ui-monospace, monospace';
  const fpm = telemetry.verticalSpeedFpm;
  context.fillText(`${telemetry.altitudeAgl.toFixed(0)} m AGL`, width / 2, height - 22);
  context.fillStyle = fpm < -700 ? '#ffd0a0' : DIM;
  context.fillText(`${fpm > 30 ? '+' : ''}${fpm.toFixed(0)} fpm`, width / 2, height - 8);
  context.fillText('FEET ALT', width / 2, 14);
}

/** Heading ribbon with a centre index, the next waypoint and the wind pointed out. */
export function drawCompass(canvas, telemetry, bearingToTarget) {
  const { context, width, height } = prepare(canvas);
  const heading = telemetry.headingDeg;
  const pixelsPerDegree = 6.2;
  const centre = width / 2;
  context.fillStyle = 'rgba(8,15,22,0.62)';
  roundedBox(context, 0, 0, width, height);
  context.fill();
  context.strokeStyle = 'rgba(255,255,255,0.14)';
  context.stroke();

  const halfSpan = centre / pixelsPerDegree;
  context.font = '600 13px "IBM Plex Mono", ui-monospace, monospace';
  context.textAlign = 'center';
  for (let value = Math.ceil((heading - halfSpan) / 5) * 5; value <= heading + halfSpan; value += 5) {
    const delta = wrapDegrees(value - heading);
    const x = centre + delta * pixelsPerDegree;
    const major = ((value % 360) + 360) % 360 % 30 === 0;
    context.strokeStyle = major ? DIM : 'rgba(238,244,248,0.22)';
    context.beginPath();
    context.moveTo(x, height - 6);
    context.lineTo(x, height - (major ? 20 : 13));
    context.stroke();
    if (major) {
      context.fillStyle = INK;
      const label = ((value % 360) + 360) % 360;
      const names = { 0: 'N', 90: 'E', 180: 'S', 270: 'W' };
      context.fillText(names[label] ?? String(label).padStart(3, '0'), x, 18);
    }
  }
  if (bearingToTarget !== null && Number.isFinite(bearingToTarget)) {
    const delta = wrapDegrees(bearingToTarget - heading);
    if (Math.abs(delta) <= halfSpan) {
      const x = centre + delta * pixelsPerDegree;
      context.fillStyle = GREEN;
      context.beginPath();
      context.moveTo(x, height - 24);
      context.lineTo(x - 6, height - 34);
      context.lineTo(x + 6, height - 34);
      context.closePath();
      context.fill();
    }
  }
  context.fillStyle = 'rgba(6,12,18,0.94)';
  roundedBox(context, centre - 42, 20, 84, 28);
  context.fill();
  context.strokeStyle = AMBER;
  context.lineWidth = 1.5;
  context.stroke();
  context.lineWidth = 1;
  context.fillStyle = AMBER;
  context.font = '700 19px "IBM Plex Mono", ui-monospace, monospace';
  context.fillText(String(Math.round(heading)).padStart(3, '0'), centre, 41);
  context.fillStyle = GREEN;
  context.beginPath();
  context.moveTo(centre, 52);
  context.lineTo(centre - 7, 62);
  context.lineTo(centre + 7, 62);
  context.closePath();
  context.fill();
}

/** Attitude indicator: pitch ladder, roll arc and a slip ball. */
export function drawAttitude(canvas, telemetry) {
  const { context, width, height } = prepare(canvas);
  const radius = Math.min(width, height) / 2 - 4;
  const centreX = width / 2;
  const centreY = height / 2;
  const pixelsPerDegree = 3.4;

  context.save();
  context.beginPath();
  context.arc(centreX, centreY, radius, 0, Math.PI * 2);
  context.clip();
  const pitchOffset = telemetry.pitchDeg * pixelsPerDegree;
  context.fillStyle = '#2a5b86';
  context.fillRect(0, 0, width, centreY + pitchOffset);
  context.fillStyle = '#6f5b3c';
  context.fillRect(0, centreY + pitchOffset, width, height - centreY - pitchOffset);
  context.strokeStyle = 'rgba(255,255,255,0.9)';
  context.lineWidth = 2;
  context.beginPath();
  context.moveTo(0, centreY + pitchOffset);
  context.lineTo(width, centreY + pitchOffset);
  context.stroke();
  context.strokeStyle = 'rgba(255,255,255,0.75)';
  context.lineWidth = 1.6;
  context.font = '600 10px "IBM Plex Mono", ui-monospace, monospace';
  context.fillStyle = 'rgba(255,255,255,0.85)';
  context.textAlign = 'center';
  for (const mark of [-20, -10, 10, 20, 30]) {
    const y = centreY + (telemetry.pitchDeg - mark) * pixelsPerDegree;
    const half = mark === 0 ? 0 : Math.abs(mark) > 15 ? 34 : 22;
    context.beginPath();
    context.moveTo(centreX - half, y);
    context.lineTo(centreX + half, y);
    context.stroke();
    if (half) context.fillText(String(Math.abs(mark)), centreX + half + 12, y + 4);
  }
  context.restore();

  context.save();
  context.translate(centreX, centreY);
  context.rotate((-telemetry.rollDeg * Math.PI) / 180);
  context.strokeStyle = AMBER;
  context.lineWidth = 3;
  context.beginPath();
  context.moveTo(-radius * 0.86, 0);
  context.lineTo(-radius * 0.6, 0);
  context.moveTo(radius * 0.6, 0);
  context.lineTo(radius * 0.86, 0);
  context.stroke();
  context.restore();

  context.strokeStyle = 'rgba(255,255,255,0.35)';
  context.lineWidth = 1.4;
  for (const bank of [-60, -45, -30, -20, -10, 0, 10, 20, 30, 45, 60]) {
    const angle = (bank * Math.PI) / 180 - Math.PI / 2;
    const long = Math.abs(bank) % 30 === 0;
    context.beginPath();
    context.moveTo(centreX + Math.cos(angle) * (radius - (long ? 12 : 8)), centreY + Math.sin(angle) * (radius - (long ? 12 : 8)));
    context.lineTo(centreX + Math.cos(angle) * radius, centreY + Math.sin(angle) * radius);
    context.stroke();
  }

  context.fillStyle = AMBER;
  context.beginPath();
  context.moveTo(centreX - 34, centreY);
  context.lineTo(centreX - 20, centreY);
  context.lineTo(centreX, centreY + 8);
  context.lineTo(centreX + 20, centreY);
  context.lineTo(centreX + 34, centreY);
  context.lineTo(centreX + 34, centreY + 4);
  context.lineTo(centreX, centreY + 12);
  context.lineTo(centreX - 34, centreY + 4);
  context.closePath();
  context.fill();
  context.fillRect(centreX - 1.2, centreY - 1.2, 2.4, 2.4);

  const slip = clamp(telemetry.slipDeg / 8, -1, 1);
  context.fillStyle = 'rgba(6,12,18,0.9)';
  context.fillRect(centreX - 26, height - 16, 52, 10);
  context.fillStyle = slip > 0.04 ? GREEN : slip < -0.04 ? RED : INK;
  context.beginPath();
  context.arc(centreX + slip * 20, height - 11, 4, 0, Math.PI * 2);
  context.fill();
  context.strokeStyle = 'rgba(255,255,255,0.4)';
  context.strokeRect(centreX - 2, height - 16, 4, 10);
}

/** The bearing and distance to whatever the pilot is meant to do next. */
export function drawPointer(canvas, telemetry, target) {
  const { context, width, height } = prepare(canvas);
  const centreX = width / 2;
  const centreY = height / 2;
  const radius = Math.min(width, height) / 2 - 6;
  context.fillStyle = 'rgba(8,15,22,0.62)';
  context.beginPath();
  context.arc(centreX, centreY, radius, 0, Math.PI * 2);
  context.fill();
  context.strokeStyle = 'rgba(255,255,255,0.16)';
  context.stroke();
  context.strokeStyle = 'rgba(255,255,255,0.12)';
  context.beginPath();
  context.arc(centreX, centreY, radius * 0.62, 0, Math.PI * 2);
  context.stroke();

  context.fillStyle = INK;
  context.font = '700 15px "IBM Plex Mono", ui-monospace, monospace';
  context.textAlign = 'center';
  context.fillText('N', centreX, centreY - radius + 16);

  if (target && target.distance !== null) {
    const delta = wrapDegrees(target.bearing - telemetry.headingDeg);
    const angle = (delta * Math.PI) / 180 - Math.PI / 2;
    context.save();
    context.translate(centreX, centreY);
    context.rotate(angle + Math.PI / 2);
    context.fillStyle = GREEN;
    context.beginPath();
    context.moveTo(0, -radius + 26);
    context.lineTo(-9, -radius + 44);
    context.lineTo(9, -radius + 44);
    context.closePath();
    context.fill();
    context.restore();
    context.fillStyle = INK;
    context.font = '600 12px "IBM Plex Mono", ui-monospace, monospace';
    context.fillText(`${target.distance > 999 ? (target.distance / 1000).toFixed(1) + ' km' : Math.round(target.distance) + ' m'}`, centreX, centreY + 34);
    context.fillStyle = telemetry.altitudeAgl < target.ceiling + 6 ? GREEN : DIM;
    context.font = '600 11px "IBM Plex Mono", ui-monospace, monospace';
    context.fillText(telemetry.altitudeAgl < target.ceiling + 6 ? `CLIMB ${target.label}` : target.label, centreX, centreY + 52);
  } else {
    context.fillStyle = DIM;
    context.font = '600 12px "IBM Plex Mono", ui-monospace, monospace';
    context.fillText('NO TASK', centreX, centreY + 4);
  }

  context.strokeStyle = AMBER;
  context.lineWidth = 1.6;
  context.beginPath();
  context.moveTo(centreX, centreY - 10);
  context.lineTo(centreX + 5, centreY + 2);
  context.lineTo(centreX, centreY - 2);
  context.lineTo(centreX - 5, centreY + 2);
  context.closePath();
  context.stroke();
}

/** Engine strip lamps: everything the pilot has to keep an eye on that is not a flying number. */
export function updateLamps(refs, telemetry, state) {
  const set = (element, on, warn) => {
    if (!element) return;
    element.classList.toggle('on', Boolean(on));
    element.classList.toggle('warn', Boolean(warn));
  };
  set(refs.gear, telemetry.gear < 0.99 && telemetry.gear > 0.01, false);
  set(refs.flaps, telemetry.flaps > 0.01, false);
  set(refs.brake, Boolean(state?.controls?.wheelBrakes), false);
  set(refs.stall, telemetry.stalled, telemetry.stalled);
  set(refs.overspeed, telemetry.overspeed, telemetry.overspeed);
  set(refs.fuelLamp, telemetry.fuelFraction < 0.18, telemetry.fuelFraction < 0.08);
  set(refs.damage, telemetry.damage > 0.02, telemetry.damage > 0.35);
  refs.throttle.style.width = `${(telemetry.throttle * 100).toFixed(0)}%`;
  refs.rpm.style.width = `${clamp(telemetry.rpm / 27, 0, 100).toFixed(0)}%`;
  refs.fuel.style.width = `${(telemetry.fuelFraction * 100).toFixed(0)}%`;
  refs.throttleRead.textContent = `${(telemetry.throttle * 100).toFixed(0)}%`;
  refs.rpmRead.textContent = `${Math.round(telemetry.rpm)}`;
  refs.fuelRead.textContent = `${telemetry.fuelLitres.toFixed(0)} L`;
}
