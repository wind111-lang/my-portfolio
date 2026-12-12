// Only musical hit descriptions are stored. Generate the mono percussion bus at
// 8 MHz / 512 and pass the mix through one 12-bit OKI adaptive predictor.
const RATE = 15_625;
const steps = Array.from({ length: 49 }, (_, i) => Math.floor(16 * 1.1 ** i));
const change = [-1, -1, -1, -1, 2, 4, 6, 8];

export function renderRhythm(hits: number[][], durationMs: number) {
  if (!hits.length) return null;
  const mix = new Float32Array(Math.ceil(durationMs * RATE / 1000));
  let seed = 6258;
  for (const [ms, instrument, midi, velocity, length] of hits) {
    const start = Math.round(ms * RATE / 1000);
    const frames = Math.min(Math.round(length * RATE / 1000), mix.length - start);
    const pitch = 440 * 2 ** ((midi - 69) / 12);
    let phase = 0;
    let low = 0;
    for (let i = 0; i < frames; i++) {
      const t = i / RATE;
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      const noise = seed / 2147483648 - 1;
      low += (noise - low) * 0.48;
      const attack = Math.exp(-t * 80);
      const bend = [1.6, 0.16, 0.08, 0, 0.01][instrument];
      phase += 2 * Math.PI * pitch * (1 + bend * attack) / RATE;
      let sample: number;
      switch (instrument) {
        case 0: // bass drum
          sample = Math.sin(phase) + 0.16 * noise * attack;
          break;
        case 1: // snare
          sample = 0.62 * Math.sin(phase) + 1.35 * (noise - low) + 0.35 * low;
          break;
        case 2: // pitched drum
          sample = Math.sin(phase + 0.6 * Math.sin(phase * 2) * attack) + 0.2 * Math.sin(phase * 1.5);
          break;
        case 3: // metallic cymbal
          sample = 1.7 * (noise - low) + 0.32 * Math.sin(phase + 2 * Math.sin(phase * 0.73));
          break;
        default: // short pitched accents
          sample = Math.sin(phase) + 0.37 * Math.sin(phase * 2.01) + 0.4 * low;
      }
      const envelope = Math.exp(-3.4 * i / frames) * Math.min(1, (frames - i) / 100);
      mix[start + i] += sample * envelope * velocity / 90;
    }
  }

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
