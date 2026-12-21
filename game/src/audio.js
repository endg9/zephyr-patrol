// A little synthesised cockpit: engine note that follows the rpm, wind that follows the airspeed,
// and one-shot stingers for gates, touchdowns and the stall warning.
export function createAudio({ muted = false } = {}) {
  const audio = { muted, ready: false };
  let context = null;
  let master = null;
  let engine = null;
  let wind = null;
  let buzzer = null;
  let noiseBuffer = null;

  function build() {
    if (context) return;
    const Ctor = window.AudioContext || window.webkitAudioContext;
    if (!Ctor) return;
    context = new Ctor();
    master = context.createGain();
    master.gain.value = muted ? 0 : 0.5;
    master.connect(context.destination);

    noiseBuffer = context.createBuffer(1, context.sampleRate * 2, context.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;

    engine = context.createOscillator();
    engine.type = 'sawtooth';
    engine.frequency.value = 60;
    const engineFilter = context.createBiquadFilter();
    engineFilter.type = 'lowpass';
    engineFilter.frequency.value = 420;
    const engineGain = context.createGain();
    engineGain.gain.value = 0;
    engine.connect(engineFilter).connect(engineGain).connect(master);
    engine.start();
    engine.userData = { gain: engineGain, filter: engineFilter };

    const windSource = context.createBufferSource();
    windSource.buffer = noiseBuffer;
    windSource.loop = true;
    const windFilter = context.createBiquadFilter();
    windFilter.type = 'bandpass';
    windFilter.frequency.value = 420;
    windFilter.Q.value = 0.6;
    const windGain = context.createGain();
    windGain.gain.value = 0;
    windSource.connect(windFilter).connect(windGain).connect(master);
    windSource.start();
    wind = { gain: windGain, filter: windFilter };

    buzzer = context.createOscillator();
    buzzer.type = 'square';
    buzzer.frequency.value = 620;
    const buzzerGain = context.createGain();
    buzzerGain.gain.value = 0;
    buzzer.connect(buzzerGain).connect(master);
    buzzer.start();
    buzzer.userData = { gain: buzzerGain };
    audio.ready = true;
  }

  audio.resume = () => {
    build();
    if (context && context.state === 'suspended') context.resume().catch(() => {});
  };

  audio.setMuted = (value) => {
    audio.muted = value;
    if (master) master.gain.value = value ? 0 : 0.5;
  };

  audio.update = (telemetry, elapsed) => {
    if (!audio.ready || audio.muted) return;
    const rpm = telemetry.rpm;
    engine.userData.gain.gain.value = telemetry.onGround ? 0.05 : 0.055;
    engine.frequency.value = 42 + rpm * 0.06;
    engine.userData.filter.frequency.value = 320 + rpm * 0.35;
    const windGain = Math.min(0.16, (telemetry.airspeedKt / 140) ** 1.6 * 0.17);
    wind.gain.gain.value = windGain;
    wind.filter.frequency.value = 260 + telemetry.airspeedKt * 5;
    const warning = telemetry.stalled || telemetry.overspeed || (telemetry.onGround && telemetry.groundSpeedKt > 4 && telemetry.gearPosition < 0.5);
    buzzer.userData.gain.gain.value = warning && Math.sin(elapsed * 18) > 0 ? 0.05 : 0;
  };

  audio.sting = (kind) => {
    if (!audio.ready || audio.muted) return;
    const now = context.currentTime;
    const gain = context.createGain();
    gain.connect(master);
    if (kind === 'crash') {
      const source = context.createBufferSource();
      source.buffer = noiseBuffer;
      const filter = context.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 320;
      source.connect(filter).connect(gain);
      gain.gain.setValueAtTime(0.5, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 1.1);
      source.start(now);
      source.stop(now + 1.2);
      return;
    }
    const osc = context.createOscillator();
    osc.connect(gain);
    if (kind === 'gate') {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(880, now);
      osc.frequency.exponentialRampToValueAtTime(1760, now + 0.16);
      gain.gain.setValueAtTime(0.16, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.42);
    } else if (kind === 'touchdown') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(150, now);
      osc.frequency.exponentialRampToValueAtTime(60, now + 0.28);
      gain.gain.setValueAtTime(0.3, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.35);
    } else {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(520, now);
      gain.gain.setValueAtTime(0.12, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
    }
    osc.start(now);
    osc.stop(now + 0.6);
  };

  return audio;
}
