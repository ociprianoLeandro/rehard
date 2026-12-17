import { mkdir, writeFile } from 'node:fs/promises';

// Circuito, 72 segundos. Cada compasso tem quatro tempos a 120 BPM.
const sampleRate = 48_000;
const duration = 72;
const beat = 0.5;
const bar = 4 * beat;
const sampleCount = duration * sampleRate;
const tau = 2 * Math.PI;

const left = new Float32Array(sampleCount);
const right = new Float32Array(sampleCount);
const spaceLeft = new Float32Array(sampleCount);
const spaceRight = new Float32Array(sampleCount);

// A semente mantém os detalhes percussivos reproduzíveis entre renderizações.
let noiseState = 20261216;
function noise() {
  noiseState = (Math.imul(noiseState, 1_664_525) + 1_013_904_223) >>> 0;
  return noiseState / 2_147_483_648 - 1;
}

function pitch(midi) {
  return 440 * 2 ** ((midi - 69) / 12);
}

function smooth(value) {
  const x = Math.max(0, Math.min(1, value));
  return x * x * (3 - 2 * x);
}

function mix(start, length, volume, pan, room, voice) {
  const first = Math.round(start * sampleRate);
  const count = Math.min(Math.round(length * sampleRate), sampleCount - first);
  const leftGain = volume * Math.sqrt(0.5 - pan / 2);
  const rightGain = volume * Math.sqrt(0.5 + pan / 2);

  for (let frame = 0; frame < count; frame += 1) {
    const sample = voice(frame / sampleRate);
    const index = first + frame;
    const l = sample * leftGain;
    const r = sample * rightGain;
    left[index] += l;
    right[index] += r;
    spaceLeft[index] += l * room;
    spaceRight[index] += r * room;
  }
}

function pad(start, note, length, volume, pan) {
  const frequency = pitch(note);
  mix(start, length, volume, pan, 0.38, (time) => {
    const envelope = smooth(time / 0.58) * smooth((length - time) / 0.9);
    const phase = tau * frequency * time;
    const drift = 0.13 * Math.sin(tau * 0.27 * time);
    const voice = 0.62 * Math.sin(phase + drift)
      + 0.24 * Math.sin(phase * 1.0018 - 0.27)
      + 0.10 * Math.sin(phase * 1.997 + drift)
      + 0.04 * Math.sin(phase * 3.002 + 0.5);
    return envelope * voice;
  });
}

function pluck(start, note, volume, pan) {
  const frequency = pitch(note);
  mix(start, 1.72, volume, pan, 0.7, (time) => {
    const phase = tau * frequency * time;
    const envelope = smooth(time / 0.012) * smooth((1.72 - time) / 0.25);
    const body = Math.sin(phase + 0.32 * Math.sin(2 * phase) * Math.exp(-8 * time));
    const partial = Math.sin(phase * 2.007 + 0.3) * Math.exp(-6.1 * time);
    const color = Math.sin(phase * 3.012 - 0.2) * Math.exp(-15 * time);
    return envelope * (0.78 * body * Math.exp(-2.9 * time) + 0.17 * partial + 0.05 * color);
  });
}

function bass(start, note, length, volume) {
  const frequency = pitch(note);
  mix(start, length, volume, 0, 0, (time) => {
    const phase = tau * frequency * time;
    const envelope = smooth(time / 0.046) * smooth((length - time) / 0.105) * Math.exp(-1.2 * time);
    return envelope * (0.68 * Math.sin(phase) + 0.27 * Math.sin(2 * phase) + 0.05 * Math.sin(3 * phase));
  });
}

function kick(start, volume) {
  mix(start, 0.34, volume, 0, 0, (time) => {
    const phase = tau * (51 * time + 1.75 * (1 - Math.exp(-24 * time)));
    const envelope = smooth(time / 0.004) * Math.exp(-16 * time) * smooth((0.34 - time) / 0.05);
    return envelope * (0.87 * Math.sin(phase) + 0.13 * Math.sin(2 * phase));
  });
}

function shaker(start, volume, pan) {
  let low = 0;
  let band = 0;
  mix(start, 0.16, volume, pan, 0.19, (time) => {
    const sample = noise();
    low += 0.22 * (sample - low);
    band += 0.44 * (sample - low - band);
    return band * smooth(time / 0.009) * Math.exp(-43 * time) * smooth((0.16 - time) / 0.03);
  });
}

function rim(start, volume, pan) {
  let filtered = 0;
  mix(start, 0.2, volume, pan, 0.31, (time) => {
    filtered += 0.46 * (noise() - filtered);
    const transient = 0.54 * filtered * Math.exp(-46 * time);
    const shell = 0.46 * Math.sin(tau * 360 * time) * Math.exp(-53 * time);
    return (transient + shell) * smooth(time / 0.003) * smooth((0.2 - time) / 0.03);
  });
}

function swell(start, root, volume) {
  const frequency = pitch(root + 24);
  mix(start, 0.53, volume, 0.16, 0.55, (time) => {
    const phase = tau * frequency * time;
    const envelope = smooth(time / 0.44) * smooth((0.53 - time) / 0.07);
    return envelope * (0.76 * Math.sin(phase) + 0.24 * Math.sin(phase * 1.502 + 0.1));
  });
}

const chords = [
  { root: 38, tones: [57, 60, 64, 65, 69], motif: [76, 77, 81, 72] }, // Ré menor com nona
  { root: 41, tones: [57, 60, 64, 67, 72], motif: [79, 76, 81, 72] }, // Fá maior com sétima e nona
  { root: 36, tones: [55, 59, 62, 64, 67], motif: [74, 76, 79, 71] }, // Dó maior com sétima e nona
  { root: 43, tones: [55, 57, 62, 64, 69], motif: [76, 74, 81, 69] }, // Sol com sexta e nona
];

const progression = [
  0, 0, 1, 1, 2, 2, 3, 3, 0, 0, 1, 1,
  2, 3, 0, 0, 1, 2, 3, 3, 1, 1, 2, 2,
  3, 3, 0, 0, 1, 1, 2, 2, 3, 0, 0, 0,
];

// Os cortes do storyboard entram no primeiro tempo de cada compasso listado.
const cuts = [0, 4, 10, 18, 28, 34, 44, 54, 62, 66];
const voicingPan = [-0.29, 0.29, -0.18, 0.18, 0.04];

for (const [index, harmony] of progression.entries()) {
  const start = index * bar;
  const { root, tones, motif } = chords[harmony];
  const intro = start < 4;
  const outro = start >= 66;
  const closingBars = start >= 70;
  const lowPulse = start >= 10 && start < 62;
  const strongestPulse = start >= 34 && start < 62;
  const harmonyChanges = harmony !== progression[index - 1];

  if (harmonyChanges) {
    const continues = harmony === progression[index + 1];
    const resolves = start === 66;
    const hold = resolves ? 6 : continues ? 4.65 : 2.65;
    for (const [noteIndex, note] of tones.entries()) {
      pad(start + noteIndex * 0.065, note, hold, intro || outro ? 0.058 : 0.048, voicingPan[noteIndex]);
    }
  }

  bass(start + 0.055, root, intro || outro ? 1.65 : 0.9, intro || outro ? 0.10 : 0.20);
  if (lowPulse) {
    bass(start + 1.05, index % 4 === 3 ? root + 7 : root, 0.58, 0.14);
    kick(start, strongestPulse ? 0.28 : 0.22);
    kick(start + 1, strongestPulse ? 0.18 : 0.12);
    if (index % 2 === 1) {
      kick(start + 1.75, 0.11);
    }
    rim(start + 0.5, 0.075, -0.13);
    rim(start + 1.5, 0.077, 0.12);
    shaker(start + 0.26, 0.035, 0.33);
    shaker(start + 0.75, 0.048, -0.28);
    shaker(start + 1.27, 0.033, 0.26);
    shaker(start + 1.75, 0.045, -0.18);
  } else if (!closingBars) {
    kick(start, 0.14);
    rim(start + 1.02, 0.038, 0.12);
  }

  if (index === 0 || start === 66) {
    pluck(start + 0.04, 69, 0.17, -0.19);
    pluck(start + 0.51, 72, 0.17, 0.13);
    pluck(start + 1.01, 76, 0.13, 0.20);
  } else if (!closingBars) {
    pluck(start + 0.025, motif[index % 2], 0.11, -0.12);
    pluck(start + 0.77, motif[2], strongestPulse ? 0.084 : 0.064, 0.23);
    if (index % 2 === 0) {
      pluck(start + 1.26, motif[3], 0.065, -0.19);
    }
  }

  if (cuts.includes(start) && !intro && !outro) {
    pluck(start, root + 36, 0.080, 0.05);
    swell(start - 0.50, root, 0.046);
  }
}

// Reflexões cruzadas curtas mantêm a definição do motivo no centro do estéreo.
const reflections = [
  { time: 0.057, gain: 0.11 },
  { time: 0.113, gain: 0.12 },
  { time: 0.189, gain: 0.13 },
  { time: 0.375, gain: 0.16 },
  { time: 0.570, gain: 0.08 },
];

for (const { time, gain } of reflections) {
  const delay = Math.round(time * sampleRate);
  let reflectedLeft = 0;
  let reflectedRight = 0;
  for (let index = delay; index < sampleCount; index += 1) {
    reflectedLeft += 0.19 * (spaceRight[index - delay] - reflectedLeft);
    reflectedRight += 0.19 * (spaceLeft[index - delay] - reflectedRight);
    left[index] += gain * reflectedLeft;
    right[index] += gain * reflectedRight;
  }
}

let peak = 0;
let energy = 0;
for (let index = 0; index < sampleCount; index += 1) {
  const time = index / sampleRate;
  const fade = smooth(time / 0.07) * smooth((duration - time) / 2);
  left[index] *= fade;
  right[index] *= fade;
  energy += left[index] ** 2 + right[index] ** 2;
  peak = Math.max(peak, Math.abs(left[index]), Math.abs(right[index]));
}

const rms = Math.sqrt(energy / (sampleCount * 2));
const gain = Math.min(10 ** (-17 / 20) / rms, 10 ** (-2 / 20) / peak);
const bytesPerFrame = 4;
const dataSize = sampleCount * bytesPerFrame;
const wave = Buffer.alloc(44 + dataSize);
wave.write('RIFF', 0);
wave.writeUInt32LE(dataSize + 36, 4);
wave.write('WAVEfmt ', 8);
wave.writeUInt32LE(16, 16);
wave.writeUInt16LE(1, 20);
wave.writeUInt16LE(2, 22);
wave.writeUInt32LE(sampleRate, 24);
wave.writeUInt32LE(sampleRate * bytesPerFrame, 28);
wave.writeUInt16LE(bytesPerFrame, 32);
wave.writeUInt16LE(16, 34);
wave.write('data', 36);
wave.writeUInt32LE(dataSize, 40);

for (let index = 0; index < sampleCount; index += 1) {
  const position = 44 + index * bytesPerFrame;
  wave.writeInt16LE(Math.round(left[index] * gain * 32_767), position);
  wave.writeInt16LE(Math.round(right[index] * gain * 32_767), position + 2);
}

const output = new URL('../public/audio/soundtrack.wav', import.meta.url);
await mkdir(new URL('.', output), { recursive: true });
await writeFile(output, wave);
console.log(`public/audio/soundtrack.wav · ${duration}s · estéreo · ${sampleRate} Hz`);
console.log(`Pico ${(20 * Math.log10(peak * gain)).toFixed(1)} dBFS · RMS ${(20 * Math.log10(rms * gain)).toFixed(1)} dBFS`);
