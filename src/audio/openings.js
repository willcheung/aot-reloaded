import compilation from "optional:openings";

// Start just before each opening's first audible beat. Leave the fades between songs intact.
const starts = [1.54, 93.5, 183.45, 273.59, 363.86, 453.19, 542.79, 634.14, 757.43];
let media,
  start = 0,
  unavailable = compilation.length === 0;
export function openingsAvailable() {
  return !unavailable;
}

export function openingNumber() {
  const at = media?.currentTime ?? starts[start];
  return Math.max(1, starts.filter((s) => s <= at + 0.01).length);
}
export function nextOpening() {
  start = openingNumber() % starts.length;
  if (media) media.currentTime = starts[start];
  return start + 1;
}

// Keep one compressed, seekable source across pauses, waves and attempts.
// Expanding 14 minutes of stereo into an AudioBuffer would cost about 285 MiB.
export function openingStream(ctx, master) {
  if (unavailable || !ctx.createMediaElementSource) return null;
  let mix,
    running = false,
    gain = -1;
  function stop() {
    if (!running) return;
    running = false;
    media.pause();
  }
  function fallback() {
    stop();
    unavailable = true;
  }
  function update(level) {
    if (unavailable) return false;
    if (!mix) {
      try {
        media = new Audio();
        if (!media.canPlayType('audio/mp4; codecs="mp4a.40.2"')) {
          fallback();
          return false;
        }
        media.loop = true;
        media.addEventListener("error", fallback);
        mix = ctx.createGain();
        mix.gain.value = 0;
        ctx.createMediaElementSource(media).connect(mix).connect(master);
        media.src = "data:audio/mp4;base64," + compilation;
        media.currentTime = starts[start];
      } catch {
        fallback();
        return false;
      }
    }
    if (level !== gain) {
      mix.gain.setTargetAtTime(level, ctx.currentTime, gain < 0 || level < gain ? 0.04 : 0.19);
      gain = level;
    }
    if (!running) {
      running = true;
      media.play().catch((error) => {
        // Pause or a song change can cancel play before the first audio packet.
        if (error.name !== "AbortError") fallback();
      });
    }
    return true;
  }
  return { stop, update };
}
