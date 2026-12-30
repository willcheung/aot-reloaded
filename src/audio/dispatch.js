import calls from "../../assets/audio/ward-calls.mp3";

// Start and end in the single mono dialogue track. The subtitle travels
// with its take, including when the audio device or connection is absent.
export const lines = {
  race: ["Levi", "Last one home buys breakfast!", 0, 2.2],
  return: ["Levi", "Go on! I’ll hold the pass.", 2.42, 5.02],
  knee: ["Levi", "Take out a knee. I can slip past.", 5.24, 8.24],
  through: ["Levi", "I’m through. I’ll take the next hit. Keep moving!", 8.46, 11.8],
  cover: ["Levi", "We’re even. Get us home!", 12.02, 13.92],
  alarm: ["Armin", "Red flare! East gate’s gone!", 14.14, 16.36],
  warning: ["Hange", "I see you. Bracing the tower now.", 16.58, 19.36],
  braced: ["Hange", "Got your warning. The brace is in.", 19.58, 22.28],
  ring: ["Hange", "I’ll ring. You keep them off the tower.", 22.5, 25.6],
  stretchers: ["Hange", "Stretchers on the bridge. Watch our backs!", 25.82, 28.92],
  last: ["Hange", "Last carts! I can see the boss from here.", 29.14, 32.24],
  stopped: ["Hange", "The wagon stopped! Two perfect cuts can mend the bell.", 32.46, 36.02],
  moving: ["Hange", "The wagon’s moving again!", 36.24, 38.29],
  held: ["Hange", "Brace held!", 38.51, 39.66],
  guard: ["Hange", "Break the guard. Cut the leg, then the nape!", 39.88, 43.16],
};

let loading;
export function prepareCalls() {
  if (!loading)
    loading = (async () => {
      const decoder = new OfflineAudioContext(1, 1, 24000);
      const data =
        typeof calls === "string" ? await (await fetch(calls)).arrayBuffer() : calls.slice().buffer;
      return decoder.decodeAudioData(data);
    })().catch(() => {
      loading = null;
    });
  return loading;
}

export function dispatch(ctx, master, background) {
  let current,
    request = 0;
  return async function say(id) {
    const ticket = ++request;
    if (current) {
      const now = ctx.currentTime;
      current.gain.gain.setTargetAtTime(0, now, 0.012);
      current.src.stop(now + 0.05);
      current = null;
      background.gain.setTargetAtTime(1, now, 0.13);
    }
    if (!id) return;
    const buffer = await prepareCalls();
    if (!buffer || ticket !== request) return;
    const [, , start, end] = lines[id];
    const src = ctx.createBufferSource(),
      gain = ctx.createGain();
    src.buffer = buffer;
    gain.gain.value = 1.3;
    src.connect(gain).connect(master);
    background.gain.setTargetAtTime(0.46, ctx.currentTime, 0.05);
    current = { src, gain };
    src.onended = () => {
      if (request !== ticket) return;
      current = null;
      background.gain.setTargetAtTime(1, ctx.currentTime, 0.14);
    };
    src.start(0, start, end - start);
  };
}
