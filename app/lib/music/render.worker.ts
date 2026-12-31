import { addCalls } from "./calls";
import { OPM_RATE, OpmChannel, type Note } from "./opm";
import { renderRhythm } from "./rhythm";
import korobushka from "./korobushka.json";
import strolling from "./strolling.json";
import technotris from "./technotris.json";
import karinka from "./karinka.json";
import troika from "./troika.json";
import katyusha from "./katyusha.json";
import heroes from "./heroes.json";
import forever from "./forever.json";
import destiny from "./destiny.json";
import xpower from "./xpower.json";

const scores = { korobushka, strolling, technotris, karinka, troika, katyusha, heroes, forever, destiny, xpower };
export type Track = keyof typeof scores;

// Notes are [ms, MIDI × 64, gate ms, instrument, optional pairs of ms/pitch].
// Operator parameters in M1/C1/M2/C2 order: ratio, fine detune, coarse cents,
// level, key scaling, attack, decay, sustain rate, sustain level, release, AM.

// Match the level of the quieter Tetris tracks without compressing individual notes.
const gainByTrack: Record<Track, number> = {
  korobushka: 0.16, strolling: 0.13, technotris: 0.13, karinka: 0.115,
  troika: 0.16, katyusha: 0.16, heroes: 0.13,
  forever: 0.053, destiny: 0.048, xpower: 0.074,
};

function render(track: Track) {
  // Adjust only the MSM6258 bus before mixing with the OPM channels.
  const rhythmBoostDb = track === "xpower" ? 7 : 9;
  const rhythmGain = 1.35 * 10 ** (rhythmBoostDb / 20);
  const score = scores[track];
  const channels = score.channels.map(notes => new OpmChannel(notes as Note[], score.patches));
  const rhythm = renderRhythm(score.rhythm, score.duration);
  const backing = rhythm && addCalls(rhythm, track);
  const frames = Math.round(score.duration * OPM_RATE / 1000);
  const fade = (track === "troika" ? 9.19 : track === "forever" ? 5 : 3.2) * OPM_RATE;
  let offset = 0;

  // Render ahead without waiting for main-thread ended events on the lock screen.
  while (offset < frames) {
    const count = Math.min(OPM_RATE, frames - offset);
    const left = new Float32Array(count);
    const right = new Float32Array(count);
    for (const channel of channels) channel.render(left, right, offset);
    for (let i = 0; i < count; i++) {
      const frame = offset + i;
      const fmGain = backing?.[frame >> 2] ?? 1;
      const drum = rhythm ? rhythm[frame >> 2] * rhythmGain : 0;
      const gain = Math.min(1, (frames - frame) / fade) * gainByTrack[track];
      left[i] = (left[i] * fmGain + drum) * gain;
      right[i] = (right[i] * fmGain + drum) * gain;
    }
    offset += count;
    self.postMessage({ left, right, rate: OPM_RATE, last: offset === frames }, { transfer: [left.buffer, right.buffer] });
  }
}

self.onmessage = ({ data }: MessageEvent<Track>) => render(data);
