import calls from "./calls.json";
import { RATE } from "./rhythm";

// Each 10 ms frame describes breath levels by band (10 ln(1 + 1000 rms)),
// followed by up to four [Hz, peak amplitude × 1000] pairs. No source phases.
const edges = [130, 210, 290, 370, 450, 530, 610, 700, 800, 910, 1040,
  1190, 1360, 1550, 1760, 2000, 2270, 2570, 2910, 3290, 3720, 4210,
  4770, 5400, 6100, 6900, 7700];
const tick = (frame: number) => Math.round(frame * RATE / 100);
const radians = 2 * Math.PI / RATE;

function synthesize(frames: number[][]) {
  const sound = new Float32Array(tick(frames.length));
  let seed = 6258;
  for (let band = 0; band < edges.length - 1; band++) {
    const width = edges[band + 1] - edges[band];
    const angle = radians * (edges[band] + width / 2);
    const alpha = radians * width / 2;
    const a = 2 * Math.cos(angle) / (1 + alpha);
    const b = (1 - alpha) / (1 + alpha);
    const gain = Math.sqrt(3 * alpha / (1 + alpha)) / 1000;
    let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
    let level = 0;
    frames.forEach((frame, k) => {
      const next = Math.expm1(frame[band] / 10);
      const start = tick(k), end = tick(k + 1);
      for (let i = start; i < end; i++) {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        const y = gain * (seed / 2147483648 - 1 - x2) + a * y1 - b * y2;
        x2 = x1; x1 = seed / 2147483648 - 1;
        y2 = y1; y1 = y;
        sound[i] += y * (level + (next - level) * (i - start) / (end - start));
      }
      level = next;
    });
  }

  // Crossfade partials over adjacent frames, carrying phase through pitch bends.
  let previous: { hz: number; phase: number }[] = [];
  frames.forEach((frame, k) => {
    const center = tick(k);
    const current = [];
    for (let j = edges.length - 1; j < frame.length; j += 2) {
      const hz = frame[j];
      const match = previous.findIndex(p => Math.abs(p.hz - hz) < 85);
      const prior = match < 0 ? null : previous.splice(match, 1)[0];
      const phase = prior ? prior.phase + radians * (prior.hz + hz) / 2 * (center - tick(k - 1)) : 0;
      current.push({ hz, phase });
      for (let i = Math.max(0, tick(k - 1)); i < tick(k + 1); i++) {
        const offset = i - center;
        const window = 0.5 + 0.5 * Math.cos(Math.PI * offset * 100 / RATE);
        sound[i] += window * frame[j + 1] / 1000 * Math.sin(phase + radians * hz * offset);
      }
    }
    previous = current;
  });
  return sound;
}

export function addCalls(mix: Float32Array, track: string) {
  if (track !== "xpower" && track !== "destiny") return;
  const backing = track === "destiny" ? new Float32Array(mix.length).fill(1) : null;
  const cache = new Map<keyof typeof calls, Float32Array>();
  const levels = { whoop: 1.32, love: 2.85, reply: 1.85, laugh: 1.6, doubleLaugh: 2, shout: 1.5 };
  function play(name: keyof typeof calls, ms: number, gain = 1, limit = Infinity) {
    const sound = cache.get(name) ?? synthesize(calls[name]);
    cache.set(name, sound);
    const start = Math.round(ms * RATE / 1000);
    const length = Math.min(sound.length, Math.round(limit * RATE / 1000), mix.length - start);
    for (let i = 0; i < length; i++) {
      const fade = Math.min(1, i / 65, (length - i) / 98);
      if (backing && (name === "love" || name === "reply")) {
        // Ease the FM arpeggio down under the words, with a 40 ms ramp.
        const ramp = Math.min(1, i / 625, (length - i) / 625);
        backing[start + i] = Math.min(backing[start + i], 1 - 0.38 * ramp);
      }
      // Reduce the old percussion approximation where it also models the call.
      mix[start + i] *= 1 - fade * gain * 0.68;
      mix[start + i] += sound[i] * levels[name] * gain * fade;
    }
  }

  if (track === "xpower") {
    for (const ms of [5992, 6096, 6201]) play("whoop", ms, 1, 104);
    for (const ms of [6305, 12990, 19675, 23017, 26360, 93222, 99906]) play("whoop", ms);
    play("whoop", 26151, 1, 104);
    return;
  }
  for (const ms of [13419, 133749, 155467, 162150]) play("love", ms);
  for (const ms of [14095, 134425]) play("reply", ms);
  for (const ms of [26820, 41860, 86982]) play("laugh", ms);
  for (const ms of [68590, 115383]) play("doubleLaugh", ms);
  for (const ms of [27640, 71926, 87802, 118719]) {
    play("shout", ms);
    play("shout", ms + 313, 0.54);
    play("shout", ms + 627, 0.27);
  }
  return backing;
}
