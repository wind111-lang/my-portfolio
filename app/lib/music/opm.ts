// X68000 OPM: 4 MHz, 64 clocks per output sample, one envelope tick per three samples.
export const OPM_RATE = 4_000_000 / 64;
export type Patch = {
  algorithm: number;
  feedback: number;
  pan: number;
  mask: number;
  operators: number[][];
  lfo?: number[];
};
export type Note = [startMs: number, pitch64: number, gateMs: number, patch: number, bends?: number[]];

const sine = Float64Array.from({ length: 1024 }, (_, i) => Math.sin((i + 0.5) * Math.PI / 512));
const amplitude = Float64Array.from({ length: 2048 }, (_, i) => 2 ** (-i / 64));
const fineDetune = [
  [0,0,0,0,1,1,1,1,1,1,1,1,2,2,2,2,2,3,3,3,4,4,4,5,5,6,6,7,8,8,8,8],
  [1,1,1,1,2,2,2,2,2,3,3,3,4,4,4,5,5,6,6,7,8,8,9,10,11,12,13,14,16,16,16,16],
  [2,2,2,2,2,3,3,3,4,4,4,5,5,6,6,7,8,8,9,10,11,12,13,14,16,17,19,20,22,22,22,22],
];

// Fractional envelope rates distribute extra steps over an eight-tick cycle.
const patterns = [0b10101010, 0b10111010, 0b11101110, 0b11111110];
function increment(rate: number, tick: number) {
  if (rate < 2) return 0;
  if (rate >= 60) return 8;
  const shift = Math.max(0, 11 - (rate >> 2));
  if (tick & ((1 << shift) - 1)) return 0;
  const index = (tick >> shift) & 7;
  if (rate < 48) {
    const pattern = rate < 6 ? 0 : rate < 8 ? 2 : rate & 3;
    return (patterns[pattern] >> index) & 1;
  }
  const extra = ([0, 0x88, 0xaa, 0xee][rate & 3] >> index) & 1;
  return (1 + extra) << ((rate >> 2) - 12);
}

class Operator {
  phase = 0;
  step = 0;
  level = 1023;
  gain = 0;
  stage = 3;
  rates = [0, 0, 0, 0];
  total = 0;
  sustain = 0;
  am = 0;

  tune(pitch64: number, params: number[]) {
    const [ratio, fine, cents, tl, scale, ar, dr, sr, sl, rr, am] = params;
    const key = Math.max(0, Math.min(31, Math.floor((pitch64 / 64 - 13) / 3)));
    const ksr = key >> (3 - scale);
    const detune = fine ? Math.sign(fine) * fineDetune[Math.abs(fine) - 1][key] : 0;
    // MIDI names use the nominal 3.579545 MHz tuning. Scale the phase accumulator
    // to the machine clock by clocking it at OPM_RATE, including DT2 before MUL.
    const hz = 440 * 2 ** ((pitch64 / 64 - 69 + cents / 100) / 12);
    const base = Math.round(hz * 2 ** 20 * 64 / 3_579_545);
    this.step = Math.floor((base + detune) * ratio);
    this.total = tl * 8;
    this.sustain = (sl === 15 ? 31 : sl) * 32;
    this.am = am;
    this.rates = [ar * 2, dr * 2, sr * 2, rr * 4 + 2].map(rate =>
      rate === 0 ? 0 : Math.min(63, rate + ksr));
  }

  start(enabled: boolean) {
    this.phase = 0;
    this.stage = enabled ? 0 : 3;
    if (!enabled) this.level = 1023;
    else if (this.rates[0] >= 62) this.level = 0;
    this.gain = 0;
  }

  envelope(tick: number, am: number) {
    if (this.stage === 0 && this.level === 0) this.stage = 1;
    if (this.stage === 1 && this.level >= this.sustain) this.stage = 2;
    const delta = increment(this.rates[this.stage], tick);
    if (this.stage === 0) this.level += (~this.level * delta) >> 4;
    else this.level = Math.min(1023, this.level + delta);
    const attenuation = this.total + this.level + this.am * am;
    this.gain = attenuation >= 1023 ? 0 : amplitude[attenuation];
  }

  sample(modulation: number, vibrato: number) {
    this.phase = (this.phase + Math.round(this.step * vibrato)) & 0xfffff;
    return sine[((this.phase >> 10) + Math.floor(modulation * 4096)) & 1023] * this.gain;
  }
}

const frameAt = (ms: number) => Math.round(ms * OPM_RATE / 1000);

export class OpmChannel {
  private ops = [new Operator(), new Operator(), new Operator(), new Operator()];
  private next = 0;
  private releaseAt = Infinity;
  private bend = 0;
  private bendAt = Infinity;
  private patch?: Patch;
  private feedback = 0;
  private previous = 0;
  private older = 0;
  private am = 0;
  private vibrato = 1;
  private notes: Note[];
  private patches: Patch[];

  constructor(notes: Note[], patches: Patch[]) {
    this.notes = notes;
    this.patches = patches;
  }

  render(left: Float32Array, right: Float32Array, offset: number) {
    const [a, b, c, d] = this.ops;
    let nextAt = this.next < this.notes.length ? frameAt(this.notes[this.next][0]) : Infinity;
    for (let i = 0; i < left.length; i++) {
      const frame = offset + i;
      if (frame >= nextAt) {
        const [start, pitch, gate, id, bends] = this.notes[this.next++];
        const patch = this.patch = this.patches[id];
        this.feedback = patch.feedback ? 2 ** (patch.feedback - 9) : 0;
        this.ops.forEach((op, j) => {
          op.tune(pitch, patch.operators[j]);
          op.start(Boolean(patch.mask & (1 << j)));
        });
        this.releaseAt = frameAt(start + gate);
        this.bend = 0;
        this.bendAt = bends ? frameAt(start + bends[0]) : Infinity;
        nextAt = this.next < this.notes.length ? frameAt(this.notes[this.next][0]) : Infinity;
      }
      const patch = this.patch;
      if (!patch) continue;
      if (frame >= this.bendAt) {
        const [start, , , , bends] = this.notes[this.next - 1];
        if (bends) {
          this.ops.forEach((op, j) => op.tune(bends[this.bend + 1], patch.operators[j]));
          this.bend += 2;
          this.bendAt = this.bend < bends.length ? frameAt(start + bends[this.bend]) : Infinity;
        }
      }
      if (frame >= this.releaseAt) {
        for (const op of this.ops) op.stage = 3;
        this.releaseAt = Infinity;
      }
      if (frame % 32 === 0) {
        const [hz, pm, depth] = patch.lfo ?? [0, 0, 0];
        const phase = (frame * hz / OPM_RATE) % 1;
        const triangle = 1 - 4 * Math.abs(phase - 0.5);
        this.vibrato = pm ? 2 ** (triangle * pm / 768) : 1;
        this.am = Math.round((1 + triangle) * depth / 2);
      }
      if (frame % 3 === 0) {
        const tick = frame / 3;
        a.envelope(tick, this.am);
        b.envelope(tick, this.am);
        c.envelope(tick, this.am);
        d.envelope(tick, this.am);
      }
      const v = this.vibrato;
      const first = a.sample((this.previous + this.older) * this.feedback, v);
      this.older = this.previous;
      this.previous = first;
      const alg = patch.algorithm;
      const second = b.sample(alg === 1 || alg === 2 || alg === 7 ? 0 : first, v);
      const third = c.sample(alg === 1 ? first + second : alg <= 2 ? second : alg === 5 ? first : 0, v);
      const mod = alg === 2 ? first + third : alg === 3 ? second + third :
        alg === 5 ? first : alg >= 6 ? 0 : third;
      let out = d.sample(mod, v);
      if (alg >= 4) out += second;
      if (alg >= 5) out += third;
      if (alg === 7) out += first;
      if (patch.pan & 1) left[i] += out;
      if (patch.pan & 2) right[i] += out;
    }
  }
}
