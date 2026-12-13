import { watchPlayback } from "./watch_playback";
import { createLimitedOutput } from "~/lib/audio_output";

const tracks = [
  {
    title: "THUNDER V RedBB",
    create: () => new Worker(new URL("./music/redbb.worker.ts", import.meta.url), { type: "module" }),
  },
  {
    title: "VERSUS（4号機）",
    create: () => new Worker(new URL("./music/versus.worker.ts", import.meta.url), { type: "module" }),
  },
];

export function pickBonusTrack() {
  return tracks[Math.floor(Math.random() * tracks.length)];
}

export function playBonusTrack(
  context: AudioContext,
  track: (typeof tracks)[number],
  onComplete: () => void,
): () => void {
  const worker = track.create();
  const unwatch = watchPlayback(context);
  const output = createLimitedOutput(context, context.currentTime, 1);
  const source = context.createBufferSource();
  let started = false;
  let stopped = false;

  const finish = () => {
    unwatch();
    worker.terminate();
    source.disconnect();
    output.disconnect();
    if (!stopped) onComplete();
  };
  worker.onerror = finish;
  worker.onmessage = ({ data }: MessageEvent<{ samples: Float32Array<ArrayBuffer>; rate: number }>) => {
    if (stopped) return;
    worker.terminate();
    const buffer = context.createBuffer(1, data.samples.length, data.rate);
    buffer.copyToChannel(data.samples, 0);
    source.buffer = buffer;
    source.connect(output.input);
    source.onended = finish;
    source.start();
    started = true;
  };

  return () => {
    stopped = true;
    unwatch();
    if (!started) return finish();
    output.input.gain.setTargetAtTime(0, context.currentTime, 0.005);
    source.stop(context.currentTime + 0.035);
  };
}
