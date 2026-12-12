import { createLimitedOutput } from "../audio_output";
import RenderWorker from "./render.worker?worker";
import type { Track } from "./render.worker";

export type { Track };

type Block = { left: Float32Array<ArrayBuffer>; right: Float32Array<ArrayBuffer>; rate: number; last: boolean };

export function playTrack(context: AudioContext, track: Track): () => void {
  const worker = new RenderWorker();
  const output = createLimitedOutput(context, context.currentTime, 1);
  const active = new Set<AudioBufferSourceNode>();
  let nextStart = 0;
  let stopped = false;
  let complete = false;

  function stop() {
    if (stopped) return;
    stopped = true;
    worker.terminate();
    const now = context.currentTime;
    output.input.gain.setTargetAtTime(0, now, 0.006);
    for (const source of active) source.stop(now + 0.035);
    window.setTimeout(output.disconnect, 80);
  }

  worker.onerror = stop;
  worker.onmessage = ({ data }: MessageEvent<Block>) => {
    if (stopped) return;
    const buffer = context.createBuffer(2, data.left.length, data.rate);
    buffer.copyToChannel(data.left, 0);
    buffer.copyToChannel(data.right, 1);
    const source = context.createBufferSource();
    source.buffer = buffer;
    source.connect(output.input);
    active.add(source);
    complete = data.last;
    if (complete) worker.terminate();
    source.onended = () => {
      active.delete(source);
      source.disconnect();
      if (stopped) return;
      if (!complete) worker.postMessage(null);
      else if (!active.size) stop();
    };
    if (nextStart < context.currentTime || !nextStart) nextStart = context.currentTime + 0.06;
    source.start(nextStart);
    nextStart += buffer.duration;
  };

  // Keep four seconds queued. Refill on audio completion, even in a background tab.
  worker.postMessage(track);
  for (let i = 1; i < 4; i++) worker.postMessage(null);
  return stop;
}
