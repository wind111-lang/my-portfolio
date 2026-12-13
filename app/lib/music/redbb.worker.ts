import { midiToFrequency } from "~/lib/fm_synth";

// One tick is a sixteenth note.
const RATE = 32_000;
const STEP = Math.round(0.098425 * RATE);
// OPLL-style two-operator voices: modulator ratio, depth, brightness decay,
// sustained level, gain. All parts share a mono output.
const voices = {
  brass: [1, 2.02, 9, 0.92, 0.076],
  accent: [1, 0.85, 18, 0.92, 0.04],
  low: [1, 0.66, 15, 0.95, 0.132],
  lead: [7, 0.97, 5, 0.51, 0.068],
  bigLead: [7, 0.97, 5, 0.82, 0.058],
  reed: [3, 1.24, 7, 0.72, 0.065],
  fifth: [1, 1.05, 16, 0.62, 0.063],
  bell: [3, 6.4, 2, 0.68, 0.039],
  pad: [1, 0.85, 7, 0.86, 0.068],
  horn: [1, 1.72, 16, 0.84, 0.062],
  chime: [7, 1.25, 19, 0.23, 0.147],
  bass: [1, 1.1, 32, 0.75, 0.129],
  pulse: [2, 0.32, 19, 0.25, 0.098],
  keys: [1, 1.5, 24, 0.72, 0.056],
} as const;

function createBonusSynth(ticks: number) {
  const mix = new Float32Array(ticks * STEP);
  function note(voice: keyof typeof voices, tick: number, length: number, midi: number, release = 0, velocity = 1) {
    const [ratio, depth, decay, sustain, gain] = voices[voice];
    const start = Math.round(tick * STEP);
    const gate = Math.round(length * STEP);
    const frames = gate + Math.round(release * STEP);
    const speed = 2 * Math.PI * midiToFrequency(midi - 0.12) / RATE;
    const fall = Math.exp(-decay / RATE);
    const brass = voice === "brass" || voice === "horn";
    const feedbackGain = brass ? 0.94 : voice === "keys" ? 0.68 : 0;
    // The upper sidebands stay in tune while the fundamental shimmers.
    const shimmer = voice === "lead" || voice === "bigLead" || voice === "chime" || voice === "pad";
    const depthFloor = brass || voice === "bell" ? 0.92 : voice === "chime" ? 0.8 : voice === "reed" ? 0.72 : 0.42;
    const lfo = 2 * Math.PI * 6.1 / RATE;
    let feedback = 0;
    let bright = 1;
    for (let i = 0; i < frames; i++) {
      const phase = speed * i;
      const vibrato = shimmer ? speed / lfo * 0.0055 * Math.sin((start + i) * lfo) : 0;
      const oscillator = Math.sin(phase * ratio + feedback);
      feedback = oscillator * feedbackGain;
      const mod = oscillator * depth * (depthFloor + (1 - depthFloor) * bright);
      const tail = i < gate ? 1 : Math.exp(-2.3 * (i - gate) / (frames - gate));
      const env = Math.min(1, i / 64, (frames - i) / 430) * (sustain + (1 - sustain) * bright);
      mix[start + i] += velocity * gain * env * tail * Math.sin(phase + vibrato + mod);
      bright *= fall;
    }
  }

  return { mix, note };
}
const INTRO = 32;
const BIG = 128;
const JAC = 64;
const JAC_START = INTRO + 2 * BIG;
const END_START = JAC_START + 4 * JAC;
const TOTAL = END_START + 40;

function renderRedBB() {
  const { mix, note } = createBonusSynth(TOTAL);

  // Three syncopated calls, then a sustained C. No payout cue.
  // Each row is [sixteenth, bass pitch]. Release overlaps the rests.
  const hits = [[0, 48], [1, 48], [3, 48], [5, 50], [6, 48], [7, 48]];
  for (const [call, pitch] of [75, 79, 82].entries()) {
    for (const [offset, root] of hits) {
      const at = call * 8 + offset;
      const length = at === 23 ? 2 : 1;
      const release = offset === 1 || offset === 3 || at === 23 ? 0.9 : 0;
      note("low", at, length, root, release);
      note("brass", at, length, 67, release);
      note("brass", at, length, 70, release);
      note("accent", at, length, pitch, release);
    }
  }
  note("low", 26, 2, 48, 3);
  note("accent", 26, 6, 60);
  note("brass", 26, 6, 70);
  note("brass", 26, 6, 72);
  note("accent", 26, 6, 84);

  // Sustain the BIG lines between attacks. The bells keep the original rhythm.
  const melody = [[0, 79], [4, 78], [6, 77], [8, 75], [11, 74],
    [14, 72], [26, 71], [28, 72], [30, 74]];
  const turnaround = [[0, 82], [4, 80], [6, 79], [8, 77], [11, 79],
    [14, 85], [20, 84], [24, 82], [28, 80]];
  const phrases = [
    [44, 55, 63, 65], [46, 53, 63, 62], [48, 55, 63, 65], [49, 56, 65, 65],
  ];
  for (const [index, [root, fifth, high, answer]] of phrases.entries()) {
    const start = INTRO + index * 32;
    const line = index === 3 ? turnaround : melody;
    for (const [i, [at, pitch]] of line.entries()) {
      const end = line[i + 1]?.[0] ?? 32;
      const length = end - at;
      const release = start + end === INTRO + BIG ? 0 : 0.4;
      note("bigLead", start + at, length, pitch, release);
      // Keep the delayed double under the long notes.
      if (length > 4) note("bigLead", start + at + 0.31, length - 0.31, pitch + 0.06, release, 0.31);
    }
    for (const bar of [start, start + 16]) {
      for (const [at, level] of [[0, 1], [4, 0.94], [7, 0.91], [10, 0.83], [13, 1.12]]) {
        const gate = at === 0 ? 4 : 3;
        note("bass", bar + at, gate, root, 0, level * 0.61);
        note("bell", bar + at, at === 0 ? 1.95 : 0.95, root + 6, 0.05, 0.46);
      }
      for (const at of [2, 5, 8, 11, 14]) {
        const level = at === 2 || at === 14 ? 1 : 0.83;
        const gate = at === 14 ? (bar === start ? 4 : 2) : 3;
        const release = at === 14 ? 0 : 0.25;
        note("fifth", bar + at, gate, fifth, release, level * 0.83);
        note("bell", bar + at, 1.88, fifth + 5, 0.12, level);
        note("reed", bar + at, gate, at === 8 || at === 14 ? answer : high, release, level * 0.83);
      }
    }
  }

  // JAC game. Short chord stabs leave space for the high answering voice.
  const jacLead = [
    [0, 2, 75], [2, 1, 72], [3, 1, 75], [6, 1, 75], [7, 3, 72],
    [10, 2, 79], [12, 1, 77], [13, 2, 79], [15, 1, 77],
    [16, 2, 82], [18, 2, 79], [20, 1, 77], [21, 2, 79], [23, 3, 77],
    [26, 2, 75], [28, 2, 74], [30, 2, 75], [32, 2, 74], [34, 1, 71],
    [35, 3, 67], [38, 3, 77], [41, 3, 77], [44, 2, 74], [46, 2, 86],
    [48, 2, 72], [50, 2, 75], [52, 1, 79], [53, 2, 78], [55, 1, 77],
    [56, 3, 75], [59, 1, 74], [60, 2, 75], [62, 2, 79],
  ];
  for (const [at, gate, pitch] of jacLead) {
    note("brass", JAC_START + at, gate - 0.04, pitch);
  }
  for (const [bar, root] of [44, 46, 47].entries()) {
    const start = JAC_START + bar * 16;
    note("keys", start + 6, 6, root + 12);
    for (const [at, gate] of [[0, 3], [3, 1], [6, 3], [12, 3]]) {
      note("bass", start + at, gate, bar === 2 && at === 12 ? 43 : root, 0.75);
    }
    for (const [at, gate] of [[0, 3], [3, 1], [6, 3], [9, 3], [12, 2], [14, 2]]) {
      const chord = bar === 0 ? [68, 72, 75] : [65, root + 24, 74];
      for (const pitch of chord) {
        if (jacLead.some(([t, d, key]) => t <= bar * 16 + at && t + d > bar * 16 + at && key === pitch)) continue;
        note("horn", start + at, gate - 0.09, pitch);
      }
    }
  }
  for (const [at, root, a, b] of [[48, 48, 67, 72], [52, 47, 69, 74],
    [56, 46, 70, 75], [60, 45, 74, 79]]) {
    note("bass", JAC_START + at, 1.95, root);
    note("bass", JAC_START + at + 2, 1.95, root);
    note("horn", JAC_START + at, 3.94, a);
    note("horn", JAC_START + at, 3.94, b);
  }

  // BIG end: six four-note figures, descending thirds and a ringing final C.
  for (let i = 0; i < 24; i++) {
    const beat = i % 4;
    note("chime", END_START + i, 0.82, [78, 75, 82, 84][beat], 0.18, [1, 0.73, 1, 0.68][beat]);
    note("pulse", END_START + i, 0.8, 59.6, 0.2, beat === 3 ? 1.1 : 0.82);
  }
  for (const [at, gate, a, b] of [[10, 1.8, 75, 79], [13, 2, 74, 78],
    [16, 1.8, 73, 77], [19, 2, 72, 75], [21, 1, 72, 75], [22, 2, 71, 74]]) {
    note("horn", END_START + at, gate, a);
    note("horn", END_START + at, gate, b);
  }
  for (let i = 8; i < 21; i++) note("low", END_START + i, 1, 48);
  for (const [i, pitch] of [50, 51, 55].entries()) note("low", END_START + 21 + i, 1, pitch);
  // Let the attack fall away quickly, leaving a softer sustained fifth.
  const resolve = END_START + 24;
  note("lead", resolve, 1.6, 72, 2.2, 1.35);
  note("low", resolve, 1.1, 48, 3, 0.9);
  note("pulse", resolve, 3, 60, 7);
  note("pad", resolve, 15.6, 72, 0.4);
  note("pad", resolve + 1, 14.6, 67, 0.4, 0.9);
  note("horn", resolve + 2, 1.4, 67, 4, 0.52);
  const swell = (resolve + 4) * STEP;
  for (let i = swell; i < mix.length; i++) {
    const t = (i - swell) / RATE;
    const fade = Math.min(1, t / 0.49, (mix.length - i) / (STEP * 0.45));
    mix[i] += 0.079 * fade * Math.sin(2 * Math.PI * 130 * t);
  }

  // Rhythm mode approximation: falling kick, pitched snare and noise hats.
  let seed = 2413;
  let previous = 0;
  for (let tick = 0; tick < TOTAL; tick++) {
    if (tick >= INTRO + BIG && tick < JAC_START) continue;
    if (tick >= JAC_START + JAC && tick < END_START) continue;
    const start = tick * STEP;
    const intro = tick < INTRO;
    if (intro && (tick > 24 || tick % 4 !== 0)) continue;
    const big = tick >= INTRO && tick < JAC_START;
    const ending = tick >= END_START;
    if (ending && tick > END_START + 24) continue;
    const kick = (tick % 8 === 0 && tick !== END_START) || (!intro && !ending && tick % 16 === 10);
    const snare = tick % 8 === 4 && tick !== END_START + 4;
    const hat = intro ? 0.046 : (big ? 0.066 : 0.085) * (tick % 2 === 0 ? 1 : 0.45);
    let phase = 0;
    for (let i = 0; i < STEP; i++) {
      const t = i / RATE;
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      const noise = seed / 2147483648 - 1;
      const edge = noise - previous;
      previous = noise;
      let sample = hat * edge * Math.exp((intro ? -65 : -42) * t);
      if (kick) {
        phase += 2 * Math.PI * (46 + 113 * Math.exp(-55 * t)) / RATE;
        sample += (big ? 0.135 : 0.19) * Math.sin(phase) * Math.exp(-22 * t);
      }
      if (snare && intro) sample += 0.19 * Math.sin(670 * t) * Math.exp(-39 * t);
      if (snare) sample += ((intro ? 0.066 : 0.115) * noise + 0.05 * Math.sin(1150 * t)) * Math.exp(-29 * t);
      mix[start + i] += sample * Math.min(1, i / 16, (STEP - 1 - i) / 96);
    }
  }
  // Copy only our synthesized bars, keeping repeat boundaries sample-accurate.
  mix.copyWithin((INTRO + BIG) * STEP, INTRO * STEP, (INTRO + BIG) * STEP);
  for (let repeat = 1; repeat < 4; repeat++) {
    mix.copyWithin((JAC_START + repeat * JAC) * STEP, JAC_START * STEP, (JAC_START + JAC) * STEP);
  }
  return mix;
}

const samples = renderRedBB();
self.postMessage({ samples, rate: RATE }, { transfer: [samples.buffer] });
