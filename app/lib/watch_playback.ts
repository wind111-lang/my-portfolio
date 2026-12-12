// Keep recovery scoped to a live song. Never restart a track or reset its clock.
export function watchPlayback(context: AudioContext) {
  const session = (navigator as Navigator & { audioSession?: { type: string } }).audioSession;
  const previous = session?.type;
  function setType(type: string) {
    try {
      if (session) session.type = type;
    } catch {
      // Audio session selection is optional on older WebKit builds.
    }
  }
  setType("playback");

  const listeners = new AbortController();
  const { signal } = listeners;
  const recover = () => {
    if (signal.aborted || document.hidden || context.state === "closed" || context.state === "running") return;
    // Some platforms will only accept resume() inside a user gesture.
    void context.resume().catch(() => {});
  };

  let check: number | undefined;
  const foreground = () => {
    window.clearTimeout(check);
    if (document.hidden || context.state === "closed") return;
    recover();
    const position = context.currentTime;
    check = window.setTimeout(() => {
      if (document.hidden || context.state === "closed") return;
      if (context.state !== "running") {
        recover();
      } else if (context.currentTime === position) {
        // After an output interruption the state can say running while the
        // clock remains frozen. Restart the output without replacing its graph.
        void context.suspend().then(recover).catch(() => {});
      }
    }, 750);
  };

  document.addEventListener("visibilitychange", foreground, { signal });
  document.addEventListener("resume", foreground, { signal });
  window.addEventListener("pageshow", foreground, { signal });
  window.addEventListener("focus", foreground, { signal });
  context.addEventListener("statechange", recover, { signal });
  for (const event of ["pointerup", "click", "keydown"]) {
    window.addEventListener(event, recover, { signal, capture: true });
  }
  recover();
  return () => {
    if (signal.aborted) return;
    listeners.abort();
    window.clearTimeout(check);
    if (previous && session?.type === "playback") setType(previous);
  };
}
