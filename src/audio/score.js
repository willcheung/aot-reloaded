import strings from "../../assets/audio/strings.mp3";
import brass from "../../assets/audio/brass.mp3";
import { openingStream, openingsAvailable } from "./openings.js";

let builtIn,
  localTrack,
  openings = openingsAvailable(),
  pending,
  serial = 0;
const bars = 64,
  seconds = (bars * 4 * 60) / 150;

// Decode once while textures load. No output node or playback is created
// until a user gesture starts the game's AudioContext.
export function prepareScore(fallback = false) {
  if (openings && !fallback) return;
  if (pending) return pending;
  pending = (async () => {
    const decoder = new OfflineAudioContext(2, 1, 44100);
    builtIn = await Promise.all(
      [strings, brass].map(async (asset) => {
        // The standalone player embeds bytes. The hosted player caches each stem by URL.
        if (typeof asset !== "string") return decoder.decodeAudioData(asset.slice().buffer);
        const response = await fetch(asset);
        if (!response.ok) throw Error("Music could not load (" + response.status + ")");
        return decoder.decodeAudioData(await response.arrayBuffer());
      }),
    );
  })().catch(() => {
    pending = null;
  });
  return pending;
}

export function useDefault(useOpenings) {
  ++serial;
  localTrack = null;
  openings = useOpenings && openingsAvailable();
}
export async function chooseTrack(file) {
  const id = ++serial;
  const decoder = new OfflineAudioContext(2, 1, 44100);
  const music = await decoder.decodeAudioData(await file.arrayBuffer());
  if (id !== serial) return false;
  localTrack = [music];
  return true;
}

export function battleScore(ctx, master) {
  const stream = openingStream(ctx, master);
  let current = null,
    sources = [],
    run = null,
    enabled = true,
    level = 0.8;
  function quiet() {
    stream?.stop();
    const t = ctx.currentTime;
    for (const { src, mix } of sources) {
      mix.gain.cancelScheduledValues(t);
      mix.gain.setTargetAtTime(0, t, 0.024);
      src.stop(t + 0.138);
    }
    sources = [];
    current = run = null;
  }
  function setMusic(on, volume) {
    enabled = on;
    level = volume;
    if (!on || !volume) quiet();
  }
  function update(g) {
    if (!g || !enabled || !level || g.result) {
      quiet();
      return;
    }
    const duck = g.p.ready || g.p.stun;
    if (openings && !localTrack) {
      if (current && current !== builtIn) quiet();
      if (stream?.update(level * (duck ? 0.32 : 0.52))) return;
      // Unsupported AAC decoders and OfflineAudioContext still have the orchestral score.
      prepareScore(true);
    } else stream?.stop();
    const layers = localTrack || builtIn;
    if (!layers) return;
    const t = ctx.currentTime;
    if (current !== layers || run !== g) {
      quiet();
      current = layers;
      run = g;
      // Both layers start at the same sample. The combat state controls
      // crossfades only, so even very short grapples cannot restart a bar.
      const length =
        current === builtIn
          ? Math.min(seconds, ...layers.map((layer) => layer.duration))
          : layers[0].duration;
      const at = t + 0.012;
      const offset = g.total % length;
      for (const buffer of layers) {
        const src = ctx.createBufferSource(),
          mix = ctx.createGain();
        src.buffer = buffer;
        src.loop = true;
        src.loopEnd = length;
        mix.gain.value = 0;
        src.connect(mix).connect(master);
        src.start(at, offset);
        sources.push({ src, mix, last: -1 });
      }
    }
    const boost = (g.swarm?.wave || 1) - 1;
    const danger = g.e?.wind > 0 || g.trial?.burst || g.swarm?.alarm || g.p.health < 38 || g.you?.hp < 32;
    const intensity = Math.min(
      1,
      0.49 +
        0.155 * boost +
        (g.night ? 0.13 : 0) +
        (g.you ? 0.16 : 0) +
        (danger ? 0.38 : 0) +
        (g.p.cable === "titan" ? 0.165 : 0) +
        (g.combo >= 4 ? 0.12 : 0),
    );
    for (const [i, voice] of sources.entries()) {
      const gain =
        level * (duck ? 0.71 : 1) * (current === localTrack ? 0.84 : i === 0 ? 1.37 : 1.4 * intensity);
      if (voice.last !== gain) {
        voice.mix.gain.setTargetAtTime(gain, t, voice.last === -1 ? 0.029 : duck ? 0.073 : i ? 0.39 : 0.24);
        voice.last = gain;
      }
    }
  }
  return { update, setMusic };
}
