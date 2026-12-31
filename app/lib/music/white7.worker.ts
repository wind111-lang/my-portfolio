import { renderChant, renderSweep } from "./white7_intro";
import { midiToFrequency } from "~/lib/fm_synth";

// ハローサンタ スーパートナカイVer. 白7 BIG → JAC → ボーナス終了
// One pass through the BIG and JAC sections. Times are in sixteenth notes.
const RATE = 32_000;
const TAU = 2 * Math.PI;
const BIG = 15 / 152;
const JAC = 15 / 168;
const END = 15 / 158;
const jacTick = 51 * 16;
const outro = jacTick + 18 * 16;
const jacStart = jacTick * BIG;
const endStart = jacStart + (outro - jacTick) * JAC;
const frames = Math.ceil((endStart + 32 * END + 4.4) * RATE);
const left = new Float32Array(frames);
const right = new Float32Array(frames);
// Saturate the centered bass and kick separately so they don't modulate the lead.
const bottom = new Float32Array(frames);

function frame(tick: number) {
  const time = tick < jacTick ? tick * BIG : tick < outro
    ? jacStart + (tick - jacTick) * JAC : endStart + (tick - outro) * END;
  return Math.round(time * RATE);
}

// Relative partial amplitudes for the sustained tone and its brighter attack.
// Keep the chord fundamentals prominent underneath the octave-rich lead.
const patches = {
  bass:  { level: 0.127, body: [1, .56, .27, .17, .16, .11], attack: [.15, .14, .21, .18, .08, .09] },
  lead:  { level: 0.095, body: [1, .69, .34, .62, .22, .19, .17, .28, .13, .12, .10, .09],
           attack: [.15, .19, .13, .21, .21, .17, .08, .12, .12, .11, .09, .08] },
  brass: { level: 0.072, body: [1, .58, .36, .31, .23, .18, .16, .12, .10, .08],
           attack: [.15, .20, .16, .18, .16, .13, .12, .12, .11, .09] },
  section: { level: 0.088, body: [1, .45, .27, .19, .14, .12, .10, .09, .06, .06],
             attack: [.14, .18, .23, .26, .13, .11, .1, .12, .10, .07] },
  ensemble: { level: 0.10, body: [1, .84, .29, .46, .23, .24, .17, .23, .14, .14, .1, .12],
              attack: [.10, .16, .15, .19, .16, .13, .1, .1, .08, .06, .06, .05] },
  horn:  { level: 0.089, body: [1, .72, .32, .23, .12, .09, .07, .045],
           attack: [.23, .22, .26, .21, .15, .12, .09, .08] },
  keys:  { level: 0.066, body: [1, .52, .28, .26, .18, .12], attack: [.32, .21, .31, .20, .07, .08] },
  pick:  { level: 0.095, body: [1, .34, .17, .08, .12, .04, .03, .02],
           attack: [.15, .35, .26, .08, .19, .16, .11, .09] },
  strings: { level: 0.060, body: [1, .38, .24, .26, .14, .12, .08, .11, .07, .07, .05, .06],
             attack: [.08, .12, .11, .1, .09, .08, .07, .06, .05, .04, .03, .02] },
  bell:  { level: 0.031, body: [1, .35], attack: [.12, .18, .09, .23] },
};
type Voice = keyof typeof patches;
const samples = new Map<string, Float32Array>();

// Render each pitch to PCM once, extending it only when a longer gate occurs.
function instrument(voice: Voice, key: number, length: number) {
  const id = voice + key;
  const cached = samples.get(id);
  if (cached && cached.length >= length) return cached;
  const sample = new Float32Array(Math.max(RATE / 4, length));
  if (cached) sample.set(cached);
  const { level, body, attack } = patches[voice];
  const frequency = midiToFrequency(key);
  const partials = Math.min(attack.length, Math.floor(13_500 / frequency));
  const speed = TAU * frequency / RATE;
  const highRegister = Math.min(1, Math.max(0, (key - 72) / 7));
  const rise = voice === "ensemble" ? 0.006 : voice === "brass" ? 0.005 : 0.0018;
  // Ease the octave emphasis out as the pitch rises.
  const warmth = 1 / (1 + Math.exp((key - 71) / 3));
  for (let i = cached?.length ?? 0; i < sample.length; i++) {
    const t = i / RATE;
    const hit = Math.exp(-t * (voice === "brass" ? 10 : 22));
    const vibrato = voice === "lead" || voice === "ensemble" ? 0.002 * frequency * (1 - hit) * Math.sin(TAU * 5.4 * t) : 0;
    const scoop = voice === "horn" ? 0.00031 * (1 - Math.exp(-t * 78)) : 0;
    const p = speed * (i - RATE * scoop) + vibrato;
    let tone = 0;
    for (let h = 0; h < partials; h++) {
      const phase = (h + 1) * p + h * h * (voice === "brass" ? 0.09 : 0.32);
      const rolloff = voice === "ensemble" && h >= 4 ? 1 - 0.22 * highRegister : 1;
      tone += ((body[h] ?? 0) + hit * attack[h]) * Math.sin(phase) * rolloff;
    }
    if (voice === "lead" || voice === "brass") {
      // Pair a detuned reed with the main oscillator. Keep the octave strong on low leads.
      const phase = p * (voice === "lead" ? 0.995 : 1.007) + 0.3;
      const reed = Math.sin(phase + 0.85 * Math.sin(2 * phase));
      tone = 0.93 * tone + 0.33 * reed;
      if (voice === "lead" && key < 72) tone += 0.60 * Math.sin(4.007 * p + 0.70 * Math.sin(4 * p));
    }
    if (voice === "brass") {
      const twin = p * 0.994;
      tone += 0.22 * Math.sin(2 * twin + 0.91 * Math.sin(twin));
    }
    if (voice === "section") {
      const twin = 1.005 * p + 0.46;
      tone += 0.41 * Math.sin(twin + 0.48 * Math.sin(twin));
      tone += 0.19 * Math.sin(1.989 * p + 0.6 * Math.sin(p));
    }
    if (voice === "horn") {
      // The upper and lower reeds drift apart during the long accents.
      const twin = p * 0.994 + 0.65 * Math.sin(TAU * 5.5 * t);
      tone += 0.48 * Math.sin(twin + 0.55 * Math.sin(2 * twin));
      tone += 0.39 * Math.sin(2.009 * p + 0.81 * Math.sin(1.0045 * p));
      tone *= 0.93 + 0.07 * hit;
    }
    if (voice === "ensemble") {
      const twin = p * 0.996 + 0.24;
      tone += 0.36 * Math.sin(twin + 0.65 * Math.sin(2 * twin));
      // Reinforce the upper partials of the same note through its sustain.
      tone += 0.68 * warmth * Math.sin(4.007 * p + 0.69 * Math.sin(4 * p));
      tone += 0.28 * Math.sin(2.005 * p + 0.35 * Math.sin(2 * p));
      tone *= 1 - 0.38 * highRegister * (1 - Math.exp(-t * 4));
    }
    if (voice === "pick") {
      // Short, slightly inharmonic attack followed by the muted string.
      tone += 0.24 * hit * Math.sin(5.029 * p + 1.2 * Math.sin(2.01 * p));
      tone *= 0.21 + 0.79 * Math.exp(-13 * t);
    }
    if (voice === "strings") {
      const drift = 0.43 * Math.sin(TAU * 4.8 * t);
      tone += 0.46 * Math.sin(0.996 * p + drift + 0.3);
      tone += 0.29 * Math.sin(2.009 * p - drift);
      tone *= 1 - Math.exp(-42 * t);
    }
    if (voice === "bell") tone *= Math.exp(-5.5 * t);
    if (voice === "keys") {
      // A tine on the attack separates the broken chords from sustained reeds.
      const tine = Math.sin(3.013 * p + 0.58 * Math.sin(2 * p));
      tone *= 0.52 + 0.48 * Math.exp(-13 * t);
      tone += hit * (0.38 * tine + 0.24 * Math.sin(6.037 * p + 0.4));
    }
    sample[i] = level * tone * Math.min(1, t / rise);
  }
  samples.set(id, sample);
  return sample;
}

function note(voice: Voice, at: number, gate: number, pitch: number, level = 1, release = 0.018, pan = 0) {
  const start = frame(at);
  const held = frame(at + gate) - start;
  const length = Math.min(left.length - start, held + Math.round(release * RATE));
  const sample = instrument(voice, pitch, length);
  const gainL = level * Math.sqrt(1 - pan);
  const gainR = level * Math.sqrt(1 + pan);
  for (let i = 0; i < length; i++) {
    const env = i < held ? 1 : ((length - i) / (length - held)) ** 2;
    if (voice === "bass") {
      bottom[start + i] += sample[i] * env * level;
      continue;
    }
    left[start + i] += sample[i] * env * gainL;
    right[start + i] += sample[i] * env * gainR;
  }
}

function chord(at: number, gate: number, keys: number[], level = 1) {
  // Spread the inner voices away from the melody without moving the bass.
  keys.forEach((key, i) => {
    const pan = [0.48, -0.77, 0.76, -0.46][i % 4];
    note("brass", at, gate, key, level, 0.017, pan);
  });
}

type Melody = [tick: number, key: number, duration?: number][];
function melody(at: number, notes: Melody, length = 16, level = 1) {
  notes.forEach(([tick, key, duration], i) => {
    const gap = (notes[i + 1]?.[0] ?? length) - tick;
    const repeated = notes[i + 1]?.[1] === key;
    const gate = duration ?? gap - (repeated ? 0.14 : 0.025);
    note("lead", at + tick, gate, key, level, repeated ? 0.016 : 0.044);
    note("bell", at + tick, gate, key + 12, level * (key < 72 ? 0.80 : 0.42), 0.035, 0.32);
  });
}

// Layer a swept kick, a pitched snare with a filtered noise tail and metallic hats.
// Cache the hits so each retrigger has the same attack.
const drumLength = Math.round(RATE * 1.25);
const kick = new Float32Array(drumLength);
const snare = new Float32Array(drumLength);
const rollHit = new Float32Array(drumLength);
const hat = new Float32Array(drumLength);
const openHat = new Float32Array(drumLength);
const cymbal = new Float32Array(drumLength);
let seed = 777;
let prev = 0, low = 0;
for (let i = 0; i < drumLength; i++) {
  const t = i / RATE;
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  const noise = seed / 2147483648 - 1;
  low += 0.48 * (noise - low);
  const edge = noise - prev;
  prev = noise;
  const fade = Math.min(1, i / 14, (drumLength - i) / 160);
  const body = Math.sin(TAU * (58 * t + 2.45 * (1 - Math.exp(-59 * t))));
  kick[i] = fade * (0.305 * body * Math.exp(-12 * t) + 0.15 * noise * Math.exp(-270 * t));
  const head = Math.sin(TAU * (175 * t + 0.76 * (1 - Math.exp(-92 * t))));
  snare[i] = fade * (0.15 * head * Math.exp(-26 * t) + 0.31 * low * Math.exp(-13 * t)
    + 0.14 * noise * Math.exp(-22 * t));
  // A short pitched roll rings below the rising triplets and the refrain.
  const shell = Math.sin(TAU * (173 * t + 1.07 * (1 - Math.exp(-58 * t))));
  const rim = Math.sin(TAU * (242 * t + 0.45 * (1 - Math.exp(-48 * t))));
  rollHit[i] = fade * ((0.28 * shell + 0.12 * rim) * Math.exp(-20 * t)
    + (0.19 * low + 0.09 * noise) * Math.exp(-27 * t));
  const ring = Math.sin(TAU * 3253 * t) + Math.sin(TAU * 5197 * t);
  hat[i] = fade * (noise - low + 0.37 * ring + 0.19 * edge) * Math.exp(-33 * t);
  openHat[i] = fade * (edge + 0.19 * ring + 0.16 * Math.sin(TAU * 7679 * t)) * Math.exp(-16 * t);
  cymbal[i] = fade * (0.115 * edge + 0.115 * low + 0.016 * ring) * Math.exp(-4.2 * t);
}

function drums(tick: number, bassDrum: boolean, backbeat: boolean, hatLevel: number, crash = false, roll = 0) {
  const start = frame(tick);
  const jac = tick >= jacTick && tick < outro;
  const length = crash ? drumLength : Math.round(RATE * 0.25);
  for (let i = 0; i < length; i++) {
    if (bassDrum && tick >= 32) bottom[start + i] += kick[i];
    if (roll) bottom[start + i] += rollHit[i] * roll;
    const center = (bassDrum && tick < 32 ? kick[i] : 0)
      + (backbeat ? (jac ? snare[i] * 1.45 : snare[i]) : 0);
    const top = hat[i] * hatLevel;
    const offbeat = tick >= 32 && tick % 4 === 2 ? openHat[i] * (jac ? 0.028 : 0.052) : 0;
    const wash = crash ? cymbal[i] : 0;
    left[start + i] += center + 0.65 * top + offbeat + 1.12 * wash;
    right[start + i] += center + 1.18 * top + 0.43 * offbeat + 0.75 * wash;
  }
}

const sweep = renderSweep(RATE);
function crashAt(tick: number, level: number) {
  const start = frame(tick);
  for (let i = 0; i < sweep.length; i++) {
    left[start + i] += sweep[i] * level;
    right[start + i] += sweep[i] * level;
  }
}
crashAt(0, 1.28);
crashAt(jacTick, 0.95);
crashAt(outro + 32, 1.22);
const chant = renderChant(RATE);
for (const tick of [16, 20, 24, 26, 28]) {
  const start = frame(tick);
  const call = tick === 24 || tick === 26 ? chant.subarray(0, frame(2)) : chant;
  left.set(call, start);
  right.set(call, start);
  drums(tick, true, false, 0.23, tick === 16);
}

const hookBass = [43, 45, 47, 45, 43, 45, 47, 45, 43, 45, 47, 45, 40, 42, 47, 47];
// The hook changes register halfway through each two-bar phrase.
// Balance the three parts so the upper voice blends into the chord.
function hookSection(at: number, gate: number, keys: number[], level = 1) {
  keys.forEach((key, i) => note("section", at, gate, key, level, 0.032, [0.15,-0.49,0.49][i]));
}

function hookCall(t: number, last: boolean) {
  const bm = [71,74,78], a = [69,73,76];
  for (const j of [0,1,2,4,6]) {
    const held = j === 2 || j === 4;
    const voicing = last && j < 6 ? [67,71,74] : bm;
    hookSection(t + j, held ? 1.69 : 0.82, voicing, j === 1 ? 0.94 : 1.12);
  }
  for (const j of [0,2,4,6]) {
    chord(t + j, 1.86, last ? [62,67,71] : [62,67], last ? 0.95 : 0.66);
  }
  if (last) note("horn", t, 0.85, 78, 0.72);
  note("horn", t + 3.38, 0.58, 78, 0.68);
  note("keys", t + 7, 1.46, 74, 0.85, 0.035, -0.22);
  hookSection(t + 7, 0.89, a);
  hookSection(t + 8, 0.84, bm, 0.89);
  note("section", t + 8, 0.93, 69, 0.96);
  hookSection(t + 9, 0.68, a, 0.89);
  note("keys", t + 10, 0.97, 61, 1.52, 0.028, -0.39);
  note("keys", t + 12, 1.66, 61, 1.03, 0.032, -0.39);
  hookSection(t + 10, 1.81, a, 1.15);
  hookSection(t + 12, 1.85, [66,71,74], 1.06);
  hookSection(t + 14, 1.94, a, 1.11);
  // The A chord rings behind the lower inversion on beat four.
  chord(t + 12, 1.82, a, 1.14);
  chord(t + 14, 1.97, [64,66,74], 0.88);
}

function hookReply(t: number, phrase: number) {
  const variation = phrase % 2 === 1;
  const last = phrase === 3;
  const bm = [62,66,71], a = [61,64,69];
  chord(t, 1.79, [64,69,73], 0.8);
  hookSection(t, 1.86, bm);
  note("section", t + 2, 9.88, 59, 0.87, 0.024, 0.26);
  hookSection(t + 2, 3.67, bm, 1.12);
  hookSection(t + 5, 0.86, a);
  hookSection(t + 6, 1.89, bm, 1.26);
  hookSection(t + 8, 1.84, bm);
  chord(t + 10, 1.83, [66,71], 0.98);
  hookSection(t + 10, 1.86, a, 1.09);
  if (last) {
    // The fourth response holds A, then steps down into the next section.
    hookSection(t + 12, 1.86, [69,73,76], 1.06);
    hookSection(t + 14, 0.93, bm, 1.23);
    note("keys", t + 14, 0.88, 74, 1.06);
    chord(t + 15, 0.91, [61,64,73], 1.03);
  } else {
    for (let j = 12; j < 16; j++) {
      hookSection(t + j, 0.89, j % 2 ? a : bm, 0.87);
      chord(t + j, 0.92, j % 2 ? bm : a, 0.78);
    }
  }
  // The high response starts one eighth after the downbeat on alternate bars.
  const reply: Melody = variation
    ? [[2,85],[3,86],[4,85],[5,81],[6,85],[7,74],[8,73],[9,83],[10,76],
      [11,83],[12,74],[13,73],[14,74],[15,76]]
    : [[0,74,0.88],[1,76,0.71],[2,74,1.88],[6,78,1.24],[8,78,1.87],[11,74,0.9],[13,74,0.9]];
  for (const [j,key,gate] of reply) {
    if (last && j >= 12) break;
    note("horn", t + j, gate ?? 0.88, key, variation ? 0.91 : 0.77, 0.027, -0.21);
  }
  if (variation) {
    for (const j of [1,6,8]) note("keys", t + j, 0.97, 76, 1.12, 0.023, 0.57);
    note("keys", t + 9, 0.93, 74, 1.04, 0.023, 0.57);
  }
}

// Keep the hook above the backing chords when it carries the tune.
function hook(bar: number, chorus: boolean) {
  const at = bar * 16;
  for (let i = 0; i < 8; i++) {
    const t = at + 16 * i;
    const change = i % 2 === 0 || i === 7 ? 8 : 12;
    for (let j = 0; j < 16; j += 2) {
      const bass = hookBass[i * 2 + (j < change ? 0 : 1)];
      // Release the offbeat bass before the next kick. The closing roll stays full.
      const short = chorus && i !== 7 && j % 4 === 2;
      const bassGate = short ? (bar === 27 ? 1.14 : 1.36) : 1.72;
      note("bass", t + j, bassGate, bass - (j % 4 ? 0 : 12), j % 4 ? 0.78 : 0.94);
      if (!chorus) {
        if (j % 4 === 0 && i !== 7) {
          const inner = i % 2 === 0 ? (j < 8 ? 62 : 61) : (j < 12 ? 66 : 64);
          note("strings", t + j, 3.78, inner, 0.85, 0.064, -0.4);
        }
        if (j % 4 && bass !== 47) note("keys", t + j, 1.81, bass + 12, 1.13, 0.025, 0.08);
        continue;
      }
      // The pedal changes later than the bass, and continues into the next chord.
      const inner = i % 2 === 0 ? (j < 10 ? 62 : 61) : (j < 12 || i === 5 ? 66 : 64);
      note("keys", t + j + 1, 0.96, inner, 1.19, 0.027, -0.51);
    }
    if (chorus) {
      // The lower part enters behind the first accent and holds across the offbeats.
      if (i % 2 === 0) {
        note("strings", t + 2, 5.94, i === 6 ? 52 : 55, 1.32, 0.065, -0.36);
        note("strings", t + 8, 3.91, 64, 1.01, 0.055, 0.32);
        note("strings", t + 10, 5.89, i === 6 ? 54 : 57, 1.08, 0.056, -0.36);
        note("strings", t + 9, 6.86, 76, 0.83, 0.044, 0.52);
      }
      const backing = i % 2 === 0
        ? [i === 6 ? [59,62,71] : [62,67,71], [61,69,73]]
        : [[59,66,71], i === 1 || i === 5 ? [64,66,71] : [61,64,69]];
      for (let j = 0; j < 16; j += 2) {
        const keys = backing[j < change || i === 7 ? 0 : 1];
        const lift = j % 4 === 2 && i !== 7;
        chord(t + j, lift ? 1.58 : 1.72, keys, j % 4 ? 0.93 : 0.61);
      }
      continue;
    }
    if (i % 2 === 0) hookCall(t, i === 6);
    else hookReply(t, Math.floor(i / 2));
  }
}

hook(2, false);
const verse: Melody[] = [
  [[0,66],[6,69,3.52],[10,71],[14,66]],
  [[0,66],[4,64],[8,62],[12,64],[14,62],[15,64]],
  [[0,66],[2,62],[6,59,10.18]],
  [], // Let the B carry across the bar line, then leave the answer to the backing.
  [[0,66],[6,69,3.52],[10,71],[14,66]],
  [[0,66],[4,64],[8,62],[12,64],[14,62],[15,64]],
  [[0,66],[2,62],[6,59],[10,69],[14,67]],
  [[0,66],[3,68],[6,70],[9,71],[12,73]],
  [[0,71],[3,73],[6,74],[10,76],[14,74]],
  [[0,73],[3,69],[6,66],[14,67]],
  [[0,67],[3,74],[6,66],[8,64],[11,62],[14,64]],
  [[0,66],[4,66],[8,67],[12,69]],
  [[0,71],[3,73],[6,74],[10,76],[14,74]],
  [[0,73],[3,69],[6,66],[14,69]],
  [[0,71],[3,71],[6,71],[11,73],[14,74]],
  [[0,74],[6,73],[10,70],[12,73]],
];
const harmony = [
  [35,59,62,66,71], [30,61,64,69,73], [40,59,62,67,71], [30,61,64,69,73],
  [31,59,62,67,71], [30,61,64,69,73], [40,59,62,67,71], [35,59,62,66,71],
];
// The first eight bars have a separate moving response beneath the long notes.
const verseAnswers = [
  [76,62,73,66, 62,71,74,78, 73,76,61,76, 78,61,69,76],
  [74,76,73,76, 61,69,74,66, 69,73,66,73, 69,61,69,73],
  [74,76,67,74, 64,71,78,64, 67,76,61,74, 78,74,69,76],
  [74,76,74,76, 73,76,74,69, 74,73,73,76, 73,73,69,76],
  [69,76,70,64, 67,70,66,71, 73,76,78,76, 78,82,66,78],
];
// Upper broken chords in the second half of the verse, two shapes per bar.
const treble = [
  [83,79,81,79, 83,79,81,79],
  [81,76,80,76, 81,76,80,76],
  [79,74,78,74, 81,76,80,76],
  [83,78,81,78, 81,76,80,76],
  [79,74,78,74, 79,74,78,74],
  [83,78,81,78, 82,78,85,78],
];
// Low plucked figures, one pair on the weak sixteenths of each beat.
const versePick = [
  [63,59], [58,54], [56,52], [58,54],
  [59,55], [58,54], [56,52], [63,59],
];
const replyInner = [69,61,64,61, 69,64,64,61, 69,61,64,64, 69,61,64,61];
verse.forEach((line, i) => {
  const t = (10 + i) * 16;
  const shape = (i < 8 ? 0 : 4) + i % 4;
  const [bass, ...keys] = [7, 15].includes(i) ? [30,58,61,66,73] : harmony[shape];
  // The inner chord changes halfway through bars 20 and 21.
  const secondHalf = i === 10 || i === 11 ? harmony[5].slice(1) : keys;
  line.forEach(([j,key,duration], k) => {
    const gap = (line[k + 1]?.[0] ?? 16) - j;
    const gate = duration ?? gap - (line[k + 1]?.[1] === key ? 0.14 : 0.03);
    note("ensemble", t + j, gate, key, 1.08, 0.048);
  });
  if (i === 3) {
    // Carry the backing chord through the break between lead phrases.
    note("keys", t, 3.28, 59, 0.92, 0.125, -0.13);
    note("section", t, 15.84, 54, 0.52, 0.041, -0.19);
    note("section", t + 5, 10.78, 69, 0.58, 0.04, 0.28);
  }
  const answer = i < 8 ? verseAnswers[i === 7 ? 4 : i % 4] : null;
  const pattern = i >= 8 ? treble[[0,1,2,3,0,1,4,5][i - 8]] : null;
  for (let j = 0; j < 16; j++) {
    if (j % 2 === 0) {
      const answerBass = i === 3 && j % 4 === 0;
      note("bass", t + j, answerBass ? 2.84 : 1.85, bass + (j % 4 ? 12 : 0), answerBass ? 1.18 : 0.85);
    }
    const inner = j < 8 ? keys : secondHalf;
    if (j % 2 && i !== 7) {
      const pair = i === 10 && j >= 8 ? [58,54] : i === 11 && j >= 8 ? [61,57]
        : versePick[i === 15 ? 1 : shape];
      note("pick", t + j, 0.89, pair[j % 4 === 1 ? 0 : 1], j % 4 === 1 ? 0.76 : 1.1, 0.036, -0.49);
    }
    if (i === 3 && answer) {
      note("keys", t + j, 0.97, replyInner[j], 1.19, 0.042, -0.34);
      note("keys", t + j, 0.91, answer[j], 0.74, 0.034, 0.39);
      if (j % 4 === 2) chord(t + j, 1.82, [61,64,69,73], 0.72);
      continue;
    }
    if (answer) {
      note("keys", t + j, 0.94, answer[j], 1.35, 0.037, 0.56);
      if (j % 2 === 1) note("keys", t + j, 0.96, keys[0], 0.74, 0.023, -0.56);
    } else {
      note("keys", t + j, 0.98, inner[[1,0,3,2][j % 4]], 1.04, 0.032, -0.66);
      if (j % 8 === 0) note("strings", t + j, 7.89, inner[2], 0.96, 0.055, 0.25);
    }
    if (j % 4 === 2) chord(t + j, 1.86, inner, 0.64);
    if (pattern) {
      const pitch = pattern[(j < 8 ? 0 : 4) + j % 4];
      note("keys", t + j, 0.96, pitch, 1.18, 0.037, 0.61);
    }
  }
});

// F#–B–C# in sixteenth-note triplets over a straight eighth-note kick.
// The last two groups continue above the sustained B into the chorus.
const runStart = 26 * 16;
for (let group = 0; group < 8; group++) {
  const t = runStart + 2 * group;
  const root = group < 3 ? 66 : group < 5 ? 78 : 90;
  const level = group < 3 ? 1.66 : group < 6 ? 1.46 : 1.08;
  const intervals = group === 0 ? [0,-7,-5] : [0,5,7];
  note("bass", t, 1.74, 42, 0.84);
  note("keys", t, 1.51, 54, 1.2, 0.021, -0.48);
  note("keys", t, 1.63, 61, 1.14, 0.023, 0.39);
  for (const [j, interval] of intervals.entries()) {
    const at = t + j * 2 / 3;
    note("horn", at, 0.61, root + interval, level, 0.013);
    if (group > 0 && group < 6) note("keys", at, 0.62, 54 + interval, 0.51, 0.016, 0.37);
  }
}
note("lead", runStart + 12, 3.88, 71, 1.26, 0.035);
note("section", runStart + 12, 3.88, 83, 0.78, 0.035, 0.34);

// The first two phrases share a melody. The third climbs to D6 before resolving.
const opening: Melody = [[0,78],[3,81],[6,83],[10,78],[14,74]];
const reply: Melody = [[0,76],[2,74],[4,76],[6,78,5.84]];
const refrain: Melody[] = [
  opening, reply,
  opening, reply,
  [[0,78],[3,81],[6,83],[10,86],[12,85],[14,81]],
  [[0,83],[2,78],[4,76],[6,78],[12,78]],
  [[0,74],[3,76],[6,78],[8,81],[11,78],[14,85],[15,86]],
  [[0,85],[3,83],[10,78,2.84]],
];

// Short responses alternate with a descending fill. Leave rests between
// the responses instead of filling every sixteenth with a new attack.
const refrainAnswer: Melody = [
  [1,74],[2,71],[3,78],[4,74],[5,71],[6,78],[7,74],
  [8,78],[9,76],[10,81],[11,69],[12,76],[13,69],[14,76,1.86],
];
const resolution: Melody = [
  [0,69],[1,66],[2,71],[3,74],[5,71],[7,71],[8,74],[9,71],
  [11,74],[12,71],[13,74],[14,71],[15,74],
];
const descent: Melody = [
  [0,69],[1,76],[2,85],[3,86],[4,85],[5,81],[6,76],[7,74],
  [8,73],[9,71],[10,66],[11,64],[12,62],[13,61],[14,62],[15,64],
];
const responses = [refrainAnswer, resolution, refrainAnswer, descent];

// Only the repeat has the prominent lower answering phrase.
const lowerReply: Melody = [[0,66],[3,64],[6,69],[9,66],[12,62],[14,59]];
const repeatPart: Melody[] = [
  [[0,71],[3,73],[6,74]], lowerReply,
  [[0,71],[3,73],[6,74],[10,73]], lowerReply,
  [[0,74],[3,76],[6,78],[10,83],[12,81],[14,78]],
  [[0,76],[2,74],[4,73],[6,76],[7,74],[14,67],[15,69]],
  [[0,71],[3,73],[6,74],[8,78],[11,73],[14,81],[15,83]],
  [[0,81],[3,78]],
];
for (const bar of [27, 35]) {
  hook(bar, true);
  refrain.forEach((line, i) => {
    const t = (bar + i) * 16;
    line.forEach(([j,key,duration], k) => {
      const gate = duration ?? ((line[k + 1]?.[0] ?? 16) - j - 0.06);
      note("ensemble", t + j, gate, key, key >= 85 ? 0.81 : 0.98, 0.035);
    });
    if (i % 2) {
      note("section", t + 4, 7.85, 59, 0.85, 0.025, -0.18);
      note("section", t + 7, 8.91, 71, i === 5 ? 0.63 : 1.10, 0.03, 0.14);
    }
    const response = responses[i % responses.length];
    for (const [j,key,gate] of response) {
      note("keys", t + j, gate ?? 0.91, key, response === descent ? 1.19 : 1.06, 0.032, 0.54);
    }
    if (bar === 35) {
      const lower = repeatPart[i];
      lower.forEach(([j,key], k) => {
        const gate = Math.min(3.94, (lower[k + 1]?.[0] ?? 16) - j - 0.07);
        note("brass", t + j, gate, key, 1.03, 0.03, -0.45);
      });
    }
  });
}
hook(43, false);

// JAC starts with a two-bar pickup, then alternates the A and B endings.
function horns(at: number, gate: number, keys: number[], level: number) {
  keys.forEach((key, i) => note("horn", at, gate, key, level, 0.014, [0.62,-0.48,0.13][i]));
}
const aHorn = [73,76,81];
for (const offset of [0, 16]) {
  const at = jacTick + offset;
  note("bass", at, 15.94, 33, 0.78);
  const reply = offset ? [74,79,83] : [71,76,79];
  for (let j = 0; j < 16; j += 4) {
    note("bass", at + j, 3.91, 45, 1.44);
    note("keys", at + j, 3.72, 57, 1.18, 0.022, -0.25);
  }
  for (const j of [0,1,2,3,8,10,12]) {
    const pitch = j < 4 ? (offset ? [66,64,62,64][j] : 64) : j < 12 ? 67 : 64;
    chord(at + j, 0.8, [pitch,69], 1.15);
  }
  for (const j of [4,5,6,7,9,11,13,14]) {
    horns(at + j, j === 14 ? 1.84 : 0.78, j === 11 || j === 13 ? reply : aHorn, 1.12);
  }
}

// The upper pair answers in groups of three. The running voice underneath
// moves in sixteenths even while the upper pair holds through the second tick.
const jacCounter = [74,73,74,76,74,76,74,76,78,74,74,83,79,0,76,76];
const jacChords = [
  [38,62,66,69,78,81],
  [40,64,68,71,80,83],
  [43,62,67,71,79,83],
];
for (let i = 0; i < 16; i++) {
  const at = (53 + i) * 16;
  if (i % 4 < 3) {
    const [root, low, mid, high, ...pair] = jacChords[i % 4];
    for (let j = 0; j < 16; j++) {
      if (j % 4 === 0) {
        note("bass", at + j, 3.83, root + 12, 1.11);
        note("bass", at + j, 2.43, root, 0.85);
      }
      if (j % 8 === 0) note("strings", at + j, 5.77, root + 19, 0.94, 0.038, -0.31);
      note("keys", at + j, 0.89, [low,mid,high,mid][j % 4], 1.15, 0.019, -0.63);
      if (jacCounter[j]) note("brass", at + j, 0.94, jacCounter[j], 1.32, 0.013, 0.44);
    }
    for (const j of [0,3,6]) {
      horns(at + j, 0.60, pair, 1.17);
      horns(at + j + 1, 1.62, pair, 1.09);
      const top = [86,85,83][j / 3];
      note("horn", at + j, 0.57, top, 1.32);
      note("horn", at + j + 1, j === 6 ? 0.92 : 1.59, top, 1.22);
    }
    note("horn", at + 8, 1.83, 81, 1.12);
    horns(at + 9, 0.67, [78,86], 1.06);
    horns(at + 10, 0.86, [78,81,85], 1.12);
    horns(at + 11, 0.88, [78,81,86], 1.14);
    chord(at + 12, 0.74, [74,78], 1.14);
    horns(at + 12, 0.76, [81,85,88], 1.26);
    chord(at + 14, 1.73, [74,78], 1.08);
    horns(at + 14, 1.68, i % 4 === 2 ? [81,83,86] : [81,85,88], 1.19);
  } else if (i % 8 === 3) {
    for (const j of [0,2,4,8,10,12]) {
      const gate = j % 8 === 4 ? 2.21 : 1.87;
      note("bass", at + j, gate, 33, 1.14);
      note("bass", at + j, gate, 45, 0.87);
      chord(at + j, gate, [57,64,69], 1.15);
      horns(at + j, gate, [81,85,88], 1.28);
    }
  } else {
    for (let j = 0; j < 16; j += 2) {
      note("bass", at + j, 1.9, j < 8 ? 46 : 48);
      chord(at + j, 1.73, j < 8 ? [58,65,70] : [60,67,72]);
    }
    for (const j of [0,3,6,9,12]) {
      const keys = j === 12 ? [79,84,88] : j % 6 === 0 ? [77,82,86] : [76,79,84];
      horns(at + j, 0.78, keys, 1.19);
      horns(at + j + 1, j === 12 ? 2.89 : 1.8, keys, 1.12);
    }
  }
}

// The ending reprises the hook over E, F#, B, A, resolving to Gmaj9.
for (const [i, root] of [40,42,35,33].entries()) {
  for (let j = 0; j < 8; j += 2) note("bass", outro + i * 8 + j, 1.85, root + (j % 4 ? 12 : 0));
}
melody(outro, [[0,78],[4,78],[7,76],[8,78],[9,76],[12,74],[14,76],
  [16,71],[21,69],[22,71],[24,74],[26,69],[28,74],[29,73],[30,71]], 32, 0.66);
for (const j of [0,2,4,6,8]) chord(outro + j, 1.7, [71,74,78]);
for (const j of [7,9,10,14]) chord(outro + j, 1.76, [69,73,76]);
for (const j of [12,16,18,20,22,24,28,30]) chord(outro + j, 1.66, [62,66,71,74]);
for (const j of [21,26,29]) chord(outro + j, 1.7, [61,64,69]);
melody(outro + 32, [[0,78],[2,85],[3,86],[5,81],[6,76],[7,74],[8,85],[9,86],[11,81],[12,76],[13,74]], 16, 0.7);
drums(outro + 32, true, false, 0, true);
note("bass", outro + 32, 6, 31, 1.45, 1.32);
for (const key of [55,62,66,71,74,81]) note("keys", outro + 32, 10, key, 1.7, 3.35);
// Short echoes of the closing chord decay behind the held keys.
for (let repeat = 0; repeat < 7; repeat++) {
  const at = outro + 35 + repeat * 6;
  const level = 0.88 * 0.49 ** repeat;
  chord(at, 1.45, [62,71,78,85], level);
  chord(at + 2, 1.38, [69,81], level);
  chord(at + 3, 1.8, [62,74,76,86], level);
}
for (let tick = 32; tick < outro + 32; tick++) {
  const bar = Math.floor(tick / 16);
  const j = tick % 16;
  const verse = bar >= 10 && bar < 27;
  const fill = [9,50,52,60,68,70].includes(bar);
  const verseRoll = (bar === 17 || bar === 26) && j >= 8;
  const refrainRoll = bar === 34 || bar === 42;
  const rollLevel = verseRoll || refrainRoll ? (j % 4 === 0 ? 1.15 : j % 2 === 0 ? 0.95 : 0.78) : 0;
  const snare = j % 8 === 4 || (fill && j >= 8 && (j % 2 === 0 || j >= 14));
  const crash = j === 0 && [2,10,18,27,35,43,51,53,61,69].includes(bar);
  const jacBreak = bar === 56 || bar === 64;
  if (jacBreak && j % 8 >= 6) continue;
  const jacFill = bar === 60 || bar === 68;
  const kickHit = bar === 51 || bar === 52 ? j === 0 : j % (bar === 26 || jacBreak || jacFill ? 2 : 4) === 0;
  const jacRoll = (bar === 52 && j >= 8) || (jacBreak && j % 8 < 5);
  const hatLevel = (verse ? 0.084 : 0.126) * (j % 2 ? 0.3 : j % 4 ? 1 : 0.55);
  const pickup = bar === 13 && (j === 13 || j === 15);
  drums(tick, kickHit || pickup, snare || jacRoll || (jacFill && (j % 2 === 0 || j >= 12)), hatLevel, crash, rollLevel);
}

// Keep the direct signal centered and the room quieter than the short notes.
const firstBeat = frame(32);
for (let i = frames - 1; i >= 0; i--) {
  const room = i < firstBeat ? 0.065 : 0.124;
  const l = left[i] + room * (right[i - 1320] ?? 0) + 0.035 * (left[i - 2710] ?? 0);
  const r = right[i] + room * (left[i - 1680] ?? 0) + 0.035 * (right[i - 2980] ?? 0);
  const bass = 0.185 * Math.tanh(4.8 * bottom[i]);
  const drive = i < firstBeat ? 4.75 : 4.85;
  left[i] = bass + Math.tanh(drive * l) * 0.25;
  right[i] = bass + Math.tanh(drive * r) * 0.25;
}
// Restore the bite of the attacks after saturation, rolling off the top octave.
for (const channel of [left, right]) {
  let low = 0, high = 0;
  for (let i = 0; i < frames; i++) {
    low += 0.51 * (channel[i] - low);
    high += 0.85 * (channel[i] + 0.55 * (channel[i] - low) - high);
    channel[i] = high * Math.min(1, (frames - i) / (0.35 * RATE));
  }
}
self.postMessage({ left, right, rate: RATE }, { transfer: [left.buffer, right.buffer] });
