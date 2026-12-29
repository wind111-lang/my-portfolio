// トナカイ. Pitch and vowel resonances transcribed from the supplied clip.
// Milliseconds, fundamental (Hz), breath level, then the first ten harmonics.
// Reset the oscillators on each call, truncating after ナ for the two pickups.
const chant = [
  [  0, 580,  0,  0,  0,  0,  0,  0,  0,  0,  0,  0,  0],
  [  6, 580, 52,  0,  0,  0,  0,  0,  0,  0,  0,  0,  0],
  [ 21, 575, 28,  8,  4,  3,  2,  3,  4,  9,  7,  6,  2],
  [ 32, 552, 12, 51, 25, 13,  7,  5,  6,  8,  6,  6,  7],
  [ 44, 518,  6, 56, 35, 10,  8,  4,  2,  3, 14,  4,  4],
  [ 52, 510,  4, 51, 13,  4,  2,  3,  1,  2, 13,  1,  2],
  [ 68, 522,  4, 73, 27,  5,  2,  6,  2,  3,  9,  1,  2],
  [ 87, 533,  6, 86, 49,  8,  3, 17,  5,  2,  6,  2,  3],
  [102, 548,  8, 82, 62, 30, 28, 28, 11,  4,  7,  4,  4],
  [117, 558,  9, 85, 49, 43, 40, 19, 34,  9,  7,  5,  3],
  [132, 571,  6, 84, 50, 39, 26, 15, 21,  8,  4,  6,  7],
  [145, 570,  4, 57, 29, 10,  9,  4,  4, 10,  3,  4,  2],
  [165, 552,  2, 12,  6,  2,  1,  0,  0,  0,  0,  0,  0],
  [177, 540,  0,  0,  0,  0,  0,  0,  0,  0,  0,  0,  0],
  [200, 530,  0,  0,  0,  0,  0,  0,  0,  0,  0,  0,  0],
  [205, 523, 43,  0,  0,  0,  0,  0,  0,  0,  0,  0,  0],
  [220, 516, 31,  5,  2,  2,  2,  8, 13, 14,  6,  2,  3],
  [231, 507, 13, 63, 29, 36, 32, 15, 20, 30, 17,  7,  6],
  [240, 495,  9, 66, 36, 43, 66, 18, 31, 46, 11,  2, 10],
  [250, 476,  6, 72, 34, 26, 58, 30, 24, 15, 12,  4,  3],
  [260, 449,  6, 73, 34, 28, 59, 56, 15, 22, 31, 15,  6],
  [270, 420,  5, 65, 27, 23, 33, 40, 12,  5, 14, 15, 12],
  [282, 395,  5, 57, 22, 22, 27, 31,  9,  6,  3,  9, 14],
  [296, 375,  4, 51, 18, 25, 19,  7,  3,  1,  3, 12, 25],
  [311, 380,  4, 45,  9, 18,  3,  2,  1,  1,  1, 10, 22],
  [329, 360,  2, 18,  3,  8,  2,  1,  1,  1,  1,  2,  8],
  [351, 355,  0,  0,  0,  0,  0,  0,  0,  0,  0,  0,  0],
];

export function renderChant(rate: number) {
  const voice = new Float32Array(Math.ceil(rate * chant[chant.length - 1][0] / 1000));
  let phase = 0, seed = 773, filtered = 0;
  for (let j = 1; j < chant.length; j++) {
    const a = chant[j - 1], b = chant[j];
    const start = Math.round(a[0] * rate / 1000);
    const end = Math.round(b[0] * rate / 1000);
    for (let i = start; i < end; i++) {
      const f = (i - start) / (end - start);
      phase += 2 * Math.PI * (a[1] + (b[1] - a[1]) * f) / rate;
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      const noise = seed / 2147483648 - 1;
      filtered += 0.47 * (noise - filtered);
      let value = (noise - filtered) * (a[2] + (b[2] - a[2]) * f) * 2.4;
      for (let h = 1; h <= 10; h++) {
        const amplitude = a[h + 2] + (b[h + 2] - a[h + 2]) * f;
        value += amplitude * Math.sin(phase * h + 0.49 * h * h);
      }
      voice[i] = 0.30 * Math.tanh(value / 155);
    }
  }
  return voice;
}

// The opening crash sweeps down through two resonances over a low B.
export function renderSweep(rate: number) {
  const sweep = new Float32Array(Math.round(rate * 1.58));
  let seed = 911, prev = 0, y1 = 0, y2 = 0, z1 = 0, z2 = 0;
  for (let i = 0; i < sweep.length; i++) {
    const t = i / rate;
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const noise = seed / 2147483648 - 1;
    const edge = noise - prev;
    prev = noise;
    const w = 2 * Math.PI * (350 + 4350 * Math.exp(-3.05 * t)) / rate;
    const y = edge + 1.92 * Math.cos(w) * y1 - 0.96 ** 2 * y2;
    const z = edge + 1.96 * Math.cos(w * 0.63) * z1 - 0.98 ** 2 * z2;
    y2 = y1; y1 = y; z2 = z1; z1 = z;
    const p = 2 * Math.PI * 61.74 * t;
    const growl = 1.4 * Math.sin(p) + Math.sin(2 * p) + 0.67 * Math.sin(3 * p)
      + 0.45 * Math.sin(4 * p) + 0.42 * Math.sin(5 * p + 0.6 * Math.sin(3 * p));
    const crash = noise * 0.42 * Math.exp(-6.2 * t) + (0.064 * y + 0.042 * z) * Math.exp(-2.85 * t);
    sweep[i] = (crash + 0.15 * growl * Math.exp(-1.25 * t)) * Math.min(1, i / 28, (sweep.length - i) / 1600);
  }
  return sweep;
}
