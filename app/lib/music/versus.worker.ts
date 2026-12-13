import { midiToFrequency } from "~/lib/fm_synth";

// VERSUS (4号機). One tick is a sixteenth note at 152.4 BPM.
const RATE = 32_000;
const STEP = Math.round(RATE * 15 / 152.4);
const BIG = 32;
const PHRASE = 64;
const JAC = BIG + 4 * PHRASE;
const JAC_REPEATS = 4;
const END = JAC + JAC_REPEATS * PHRASE;
const mix = new Float32Array((END + 41) * STEP);
const TAU = Math.PI * 2;
const sin = Math.sin;

type Voice = "brass" | "bass" | "pluck" | "lead" | "sub" | "chord" | "keys" | "reed" | "jacLead" | "jacKeys" | "horn" | "bell";

// Parallel FM operators for the bright attacks. The pitch LFO runs across
// notes, while each operator's amplitude and modulation reset on key-on.
function note(voice: Voice, tick: number, gate: number, pitch: number, level = 1, release = 0.12) {
  const start = Math.round(tick * STEP);
  const held = Math.round(gate * STEP);
  const frames = Math.min(held + Math.round(release * STEP), mix.length - start);
  const bigBass = voice === "bass" && tick >= BIG && tick < JAC;
  const rise = voice === "jacLead" ? Math.round(0.008 * RATE) :
    voice === "lead" || voice === "reed" ? Math.round(0.005 * RATE) : 38;
  const speed = TAU * midiToFrequency(pitch - 0.11) / RATE;
  // Keep the horn and lead in tune when they double a note or octave.
  const vibrato = voice === "brass" || voice === "chord" ? 0.006 :
    voice === "reed" || voice === "jacLead" || voice === "horn" ? 0.005 : 0;
  let phase = 0;
  for (let i = 0; i < frames; i++) {
    const t = i / RATE;
    phase += speed * (1 + vibrato * sin((start + i) * TAU * 6.4 / RATE));
    const env = Math.min(1, i / rise, (frames - i) / 96) *
      (i <= held ? 1 : Math.exp(-3.4 * (i - held) / (frames - held)));
    const attack = Math.exp(-16 * t);
    let sample: number;
    switch (voice) {
      case "horn": {
        // A bright pick transient over two sustained FM carriers.
        const bloom = Math.exp(-5.8 * t);
        const mod = sin(phase + (0.46 + 0.28 * attack) * sin(phase));
        const body = sin(phase + (1.3 + 1.5 * bloom) * mod);
        const octave = sin(2 * phase + (1.1 + 1.3 * bloom) * sin(2 * phase));
        const pick = sin(phase + 2.6 * sin(3 * phase));
        sample = (0.036 * body + 0.025 * octave) * (0.62 + 0.38 * bloom) +
          0.023 * attack * pick;
        break;
      }
      case "jacKeys": {
        // Soften the chord attacks and let the upper partials decay first.
        const depth = (pitch >= 80 ? 0.55 : 0.86) + 0.58 * attack;
        const tone = sin(phase + depth * sin(phase + 0.22 * sin(2 * phase)));
        sample = 0.046 * tone * (1 - Math.exp(-280 * t)) * (0.54 + 0.46 * Math.exp(-8 * t));
        break;
      }
      case "jacLead": {
        // A bright FM attack gives way to a softer, wider octave pair.
        const top = sin(phase + (0.91 + 0.18 * attack) * sin(7 * phase));
        // A short, bright chime doubles each attack above the sustained lead.
        const chime = sin(2 * phase + 0.74 * sin(4 * phase));
        const lower = phase * 0.5;
        const body = sin(lower + (0.54 + 0.42 * attack) * sin(2 * lower));
        const swell = 1 - Math.exp(-27 * t);
        const second = phase * 1.00035 + 0.32;
        const brass = sin(second + (1.60 - 0.46 * swell) * sin(second + 0.64 * sin(second)));
        sample = (0.032 + 0.006 * attack) * top +
          (0.010 + 0.004 * attack) * body + (0.009 + 0.006 * swell) * brass +
          (0.002 + 0.012 * attack) * chime;
        break;
      }
      case "reed":
        sample = 0.032 * sin(phase + (0.66 + 0.14 * attack) * sin(7 * phase));
        break;
      case "bell":
        sample = 0.067 * (sin(phase) + (0.25 + 0.11 * attack) * sin(2 * phase) +
          0.055 * sin(3 * phase)) * (0.95 + 0.05 * attack);
        break;
      case "chord": {
        const mod = sin(phase * 2 + 0.45 * sin(phase * 2));
        sample = (0.068 * sin(2 * phase + (2.65 + 0.2 * attack) * mod) +
          0.031 * sin(phase + 2.1 * sin(phase * 2))) * (0.88 + 0.12 * attack);
        break;
      }
      case "brass": {
        const depth = 3.48 + 0.23 * attack;
        const mod = sin(phase + 0.9 * sin(phase));
        sample = (0.066 * sin(phase + depth * mod) - 0.004 * sin(phase)) * (0.81 + 0.19 * attack);
        break;
      }
      case "bass":
        sample = 0.119 * sin(phase + (0.39 + 0.45 * attack) * sin(phase)) *
          (bigBass ? 0.58 + 0.18 * attack : Math.exp(-3.6 * t));
        break;
      case "keys":
        sample = 0.083 * sin(phase + (0.82 + 0.35 * attack) * sin(phase)) * (0.65 + 0.35 * attack);
        break;
      case "pluck": {
        const body = sin(phase + 0.32 * sin(phase));
        const edge = sin(phase + (5.95 + 0.14 * attack) * sin(3 * phase));
        const ring = sin(phase + 2.3 * sin(5 * phase));
        sample = (0.79 + 0.08 * attack) *
          ((pitch < 60 ? 0.05 : 0.03) * body + 0.07 * edge + 0.019 * ring);
        break;
      }
      case "lead":
        sample = 0.051 * sin(phase + (0.78 + 0.5 * attack) * sin(4 * phase)) * (0.81 + 0.09 * attack);
        break;
      case "sub":
        sample = 0.15 * sin(phase + (tick >= END && pitch === 41 ? 0.41 : 0.18) * sin(2 * phase));
        break;
    }
    mix[start + i] += sample * env * level;
  }
}

function melody(start: number, voice: Voice, changes: number[][], end: number, level = 1) {
  for (const [i, [at, pitch]] of changes.entries()) {
    const duration = (changes[i + 1]?.[0] ?? end) - at;
    if (!pitch) continue;
    const next = changes[i + 1]?.[1];
    // Let moving notes overlap; keep rests and repeated notes articulate.
    const connected = next !== undefined ? next !== 0 && next !== pitch : start === BIG || start === JAC;
    const release = voice === "jacLead" ? 0.62 : voice === "lead" ? 0.5 : 0.36;
    note(voice, start + at, duration - (connected ? 0.02 : 0.07), pitch, level,
      connected ? release : 0.15);
  }
}

// Render the pickup last so its release only overlaps the first BIG phrase.
function fanfare() {
  // Fanfare. Bass retriggers independently underneath the long chords.
  for (const [at, gate, root, ...chord] of [
    [0, 4, 52, 76, 79], [6, 4, 50, 74, 78], [10, 2, 0, 74, 78],
    [12, 4, 50, 74, 78], [16, 4, 48, 72, 76, 79], [22, 6, 50, 74, 78],
    [28, 2, 50, 74, 78], [30, 2, 47, 76, 83],
  ]) {
    if (root) {
      note("bass", at, Math.min(3, gate), root);
      if (gate > 3) note("bass", at + 3, gate - 3, root);
    }
    for (const key of chord) note("brass", at, gate - 0.04, key, 1, 1.08);
  }
  note("brass", 6, 4, 78, 0.38);
  note("brass", 22, 4, 78, 0.38);
  note("keys", 28, 3.96, 55, 1.2);
  melody(0, "brass", [[8,78],[10,79],[11,0],[12,79],[14,81],[15,78]], 16, 0.73);
}

// BIG. The offbeat figure changes direction halfway through the phrase.
melody(BIG, "lead", [
  [0,76],[12,71],[16,76],[26,78],[28,79],
  [30,81],[32,79],[38,78],[44,79],[48,81],[54,79],[60,78],
], PHRASE);
const arpeggio = [
  64,59,64,59,67,59,66,59,64,59,64,59,67,59,66,59,
  67,59,69,59,67,59,66,59,67,59,69,59,67,59,66,59,
  55,60,64,55,66,55,67,55,55,60,64,55,66,55,67,55,
  54,57,62,64,57,62,66,67,54,57,62,64,57,62,66,67,
];
arpeggio.forEach((key, i) => note("pluck", BIG + i, 1, key, key > 65 ? 0.89 : 1, 0.42));
// Retain the bass accents but hold each one until the next attack.
const bigBassNotes = [
  [0,52],[3,52],[6,52],[10,52],[12,52],[13,50],[15,50],
  [16,52],[19,52],[22,52],[26,52],[28,52],[29,50],[31,50],
  [32,48],[35,48],[38,48],[42,48],[44,52],[45,55],
  [48,50],[51,50],[54,48],[58,48],[60,45],
];
for (const [i, [at, pitch]] of bigBassNotes.entries()) {
  const gate = (bigBassNotes[i + 1]?.[0] ?? PHRASE) - at;
  note("bass", BIG + at, gate, pitch, pitch === 52 ? 0.78 : 1, 0.16);
}
note("sub", BIG + 60, 3.99, 45, 0.49, 0.01);

// JAC. The sub-bass changes register every two sixteenths.
melody(JAC, "jacLead", [
  [0,77],[6,81],[12,84],[14,88],[16,86],[22,83],[28,79],[32,81],
  [38,84],[44,88],[51,0],[52,86],[56,84],[60,83],
], PHRASE);
const roots = [41,41,41,41,43,43,43,43,45,45,45,45,45,43,45,47];
for (const [i, root] of roots.entries()) {
  const at = JAC + i * 4;
  note("sub", at, 1.95, root, root === 41 ? 0.44 : root === 43 ? 0.78 : 0.98, 0.05);
  note("keys", at + 2, 1.82, root + 12, root === 41 ? 0.64 : 0.39);
}
// Leave the top note of each chord to the lead.
for (const [at, ...chord] of [
  [0,69,72], [16,67,71], [32,69,76], [48,72,76],
]) {
  for (const [index, key] of chord.entries()) {
    note("horn", JAC + at + index * 0.07, 3.5, key, 0.95, 3.2);
  }
}
for (const [at, gate, ...chord] of [
  [10,1,72,84],[22,2,74,79,86],[26,1,74,79],[38,1,76,81],
  [42,1,81],[50,6,72,76,84],[58,1,81],
]) {
  for (const key of chord) {
    note("jacKeys", JAC + at, gate, key, 0.72, 1.1);
    note("brass", JAC + at, gate, key, 0.26, 0.68);
  }
}

// BIG end. The two lines diverge over the F and G bass notes.
melody(END, "reed", [
  [0,67],[2,71],[4,74],[6,79],[8,77],[10,76],[12,74],[14,79],
  [16,72],[18,71],[20,72],[22,74],[24,76],[26,74],[28,72],
], 30, 0.94);
for (const [at, gate, pitch] of [
  [0,2,67],[2,2,71],[4,2,74],[6,2,79],[8,4,77],[14,2,79],
  [18,2,79],[22,2,79],[24,2,81],[30,4,81],
]) {
  note("chord", END + at, gate - 0.04, pitch, pitch < 77 ? 0.82 : 1.05, at === 30 ? 6 : 1.05);
}
for (const [i, root] of [43,43,41,41,43,43].entries()) {
  const at = END + i * 4;
  note("sub", at, 1.94, root, root === 41 ? 0.41 : 0.54);
  note("bell", at, 1.98, root + 12, 1.13);
  note("keys", at + 2, 1.94, root + 12, 1.55);
  note("keys", at, 1.92, root + 19, 0.35);
}
note("keys", END + 24, 1.96, 57, 1.13);
note("bell", END + 24, 1.96, 76, 0.31);
note("sub", END + 26, 5.98, 45, 0.72);
note("sub", END + 32, 2, 45, 0.38, 6);
note("bell", END + 26, 7.98, 57, 0.87, 9);
note("reed", END + 30, 4, 72, 1.29, 8);

// Synthetic kick, short pitched snare and noise hats.
let seed = 2413;
function drum(at: number, kick: boolean, snare: boolean, hat: number) {
  const kickGain = at >= END ? 0.04 : 0.14;
  const inBig = at >= BIG && at < JAC;
  const inJac = at >= JAC && at < END;
  // Vary the head phase where the bass and snare overlap near 121 Hz.
  const fill = inBig && at >= BIG + 32 && (at - BIG) % 16 === 7;
  const snarePhase = inJac ? -1.55 : at === BIG + 60 ? 2.65 : 0;
  const snareGain = at < BIG ? 0.123 : inBig ? 0.204 : inJac ? 0.242 :
    at < END + 36 ? 0.165 : 0.217;
  let phase = 0;
  for (let i = 0; i < STEP; i++) {
    const t = i / RATE;
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const noise = seed / 2147483648 - 1;
    phase += 2 * Math.PI * (50 + 95 * Math.exp(-90 * t)) / RATE;
    let sample = noise * hat * Math.exp(-50 * t);
    // The JAC hat has two short, inharmonic ringing components.
    if (inJac) {
      sample += 0.047 * Math.exp(-39 * t) *
        (Math.sin(2 * Math.PI * 1893 * t) + Math.sin(2 * Math.PI * 4516 * t));
    } else {
      sample += hat * Math.exp(-32 * t) *
        (0.51 * Math.sin(2 * Math.PI * 1893 * t) + 0.4 * Math.sin(2 * Math.PI * 4516 * t));
    }
    if (kick) sample += kickGain * Math.sin(phase) * Math.exp(-20 * t);
    if (snare) {
      const head = (fill ? 0.084 : snareGain) * sin(TAU * 121 * t + snarePhase);
      if (inBig || inJac) {
        const wires = (inBig ? 0.055 : 0.048) * noise;
        sample += head * Math.exp((inBig ? -17 : -13) * t) + wires * Math.exp(-10 * t);
      } else {
        sample += (head + (at >= END ? 0.046 : 0.085) * noise) * Math.exp(-15 * t);
      }
    }
    mix[at * STEP + i] += sample * Math.min(1, i / 16, (STEP - 1 - i) / 92);
  }
}
for (let i = 0; i < 32; i++) {
  drum(i, [0, 6, 8, 10, 16, 22].includes(i), [4, 7, 12, 20, 23, 24, 25, 26, 27].includes(i), i % 2 ? 0.02 : 0.1);
}
for (let i = 0; i < PHRASE; i++) {
  drum(BIG + i, [0, 6, 8, 10].includes(i % 16), [4, 7, 12].includes(i % 16), i % 2 ? 0.023 : 0.062);
  drum(JAC + i, [0, 8, 10, 11, 14].includes(i % 16), i % 8 === 4, i % 2 ? 0.039 : 0.05);
}
for (let i = 0; i < 40; i++) {
  drum(END + i, [2,6,18,22,34].includes(i), [0, 4, 12, 20, 24, 28, 33, 36, 37, 38, 39].includes(i), i >= 8 && i < 24 ? [0.085, 0.055, 0.09, 0.105][i % 4] : 0);
}
// Add the final note's release to the next downbeat, including section changes.
// Snapshot the phrase before its first repeat overlaps the source tail.
function repeatPhrase(start: number, repeats: number) {
  const offset = start * STEP;
  const length = PHRASE * STEP;
  const tail = STEP; // All phrase-ending releases fit within one sixteenth.
  const phrase = mix.slice(offset, offset + length + tail);
  for (let i = 1; i < repeats; i++) {
    const dest = offset + i * length;
    for (let j = 0; j < phrase.length; j++) {
      mix[dest + j] += phrase[j];
    }
  }
}
repeatPhrase(JAC, JAC_REPEATS);
repeatPhrase(BIG, 4);
fanfare();

// Round off the loudest attacks and roll off the top octave of the FM output.
let low = 0;
for (let i = 0; i < mix.length; i++) {
  const driven = Math.tanh(mix[i] * 2.4) / 2.3;
  low += 0.82 * (driven - low);
  mix[i] = low;
}
self.postMessage({ samples: mix, rate: RATE }, { transfer: [mix.buffer] });
