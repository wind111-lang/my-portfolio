// Five synthetic voices share the mono 8 MHz / 512 OKI bus.
// Score changes: [20 ms tick, level, optional MIDI pitch, tonal share (0..4)].
// Only performance controls are stored. All phases and noise originate here.
export const RATE = 15_625;
const steps = Array.from({ length: 49 }, (_, i) => Math.floor(16 * 1.1 ** i));
const change = [-1, -1, -1, -1, 2, 4, 6, 8];

// Centre frequency and Q for body, snare wires, metal and cymbal hiss.
const filters = [[80, 1], [260, 1.4], [1040, 1.2], [3300, 1.5], [6200, 0.75]];

function addVoice(mix: Float32Array, changes: number[][], voice: number) {
  const [center, q] = filters[voice];
  const omega = 2 * Math.PI * center / RATE;
  const alpha = Math.sin(omega) / (2 * q);
  const a = 2 * Math.cos(omega) / (1 + alpha);
  const b = (1 - alpha) / (1 + alpha);
  // Constant peak bandpass, normalized for uniform noise of variance 1/3.
  const gain = Math.sqrt(3 * alpha / (1 + alpha));
  let seed = 6258 + voice;
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  let phase = 0, speed = 0, tone = 0, hiss = 0;
  const tick = RATE / 50;

  for (let k = 0; k < changes.length; k++) {
    const [time, level, midi = 0, ring = 0] = changes[k];
    const start = Math.round(time * tick);
    const end = Math.min(mix.length, Math.round((changes[k + 1]?.[0] ?? Infinity) * tick));
    const nextSpeed = midi ? 2 * Math.PI * 440 * 2 ** ((midi - 69) / 12) / RATE : speed;
    const amplitude = level / 160;
    const nextTone = amplitude * Math.sqrt(ring / 2);
    const nextHiss = amplitude * Math.sqrt(1 - ring / 4);
    // Smooth level changes and allow the drum head to bend between adjacent pitches.
    const ramp = Math.min(end - start, level > 0 ? 96 : 160);
    const glide = tone && Math.abs(nextSpeed - speed) < speed * 0.3 ? end - start : 0;
    if (!glide) speed = nextSpeed;

    for (let i = start; i < end; i++) {
      const t = Math.min(1, (i - start + 1) / ramp);
      phase += speed + (glide ? (nextSpeed - speed) * (i - start + 1) / glide : 0);
      if (phase >= 2 * Math.PI) phase -= 2 * Math.PI;
      let sample = Math.sin(phase) * (tone + (nextTone - tone) * t);
      if (voice > 0) {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        const x = seed / 2147483648 - 1;
        const y = gain * (x - x2) + a * y1 - b * y2;
        x2 = x1; x1 = x;
        y2 = y1; y1 = y;
        sample += y * (hiss + (nextHiss - hiss) * t);
      }
      mix[i] += sample;
    }
    speed = nextSpeed;
    tone = nextTone;
    hiss = nextHiss;
  }
}

export function renderRhythm(parts: number[][][], durationMs: number) {
  if (!parts.length) return null;
  const mix = new Float32Array(Math.ceil(durationMs * RATE / 1000));
  parts.forEach((part, voice) => addVoice(mix, part, voice));

  let predictor = -2;
  let index = 0;
  for (let i = 0; i < mix.length; i++) {
    const step = steps[index];
    const error = Math.round(mix[i] * 2048) - predictor;
    const code = Math.min(7, Math.floor(Math.abs(error) * 4 / step));
    const delta = (step >> 3) + (code & 4 ? step : 0) +
      (code & 2 ? step >> 1 : 0) + (code & 1 ? step >> 2 : 0);
    predictor = Math.max(-2048, Math.min(2047, predictor + (error < 0 ? -delta : delta)));
    index = Math.max(0, Math.min(48, index + change[code]));
    mix[i] = predictor / 2048;
  }
  return mix;
}
