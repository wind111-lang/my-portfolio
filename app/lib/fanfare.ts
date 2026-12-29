import { watchPlayback } from "./watch_playback";
import { createLimitedOutput } from "~/lib/audio_output";

const regularTracks = [
  {
    title: "THUNDER V RedBB",
    create: () => new Worker(new URL("./music/redbb.worker.ts", import.meta.url), { type: "module" }),
  },
  {
    title: "VERSUS（4号機）",
    create: () => new Worker(new URL("./music/versus.worker.ts", import.meta.url), { type: "module" }),
  },
];

const whiteSeven = {
  title: "ハローサンタ スーパートナカイVer. 白7 BIG",
  create: () => new Worker(new URL("./music/white7.worker.ts", import.meta.url), { type: "module" }),
};

export function pickBonusTrack() {
  if (Math.random() < 1 / 32) return whiteSeven;
  return regularTracks[Math.floor(Math.random() * regularTracks.length)];
}

type Samples = Float32Array<ArrayBuffer>;
type BonusAudio = { rate: number } & ({ samples: Samples } | { left: Samples; right: Samples });

export function playBonusTrack(
  context: AudioContext,
  track: ReturnType<typeof pickBonusTrack>,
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
  worker.onmessage = ({ data }: MessageEvent<BonusAudio>) => {
    if (stopped) return;
    worker.terminate();
    const channels = "samples" in data ? [data.samples] : [data.left, data.right];
    const buffer = context.createBuffer(channels.length, channels[0].length, data.rate);
    channels.forEach((samples, index) => buffer.copyToChannel(samples, index));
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
