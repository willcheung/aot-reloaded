let ctx, master, wind, noise;
export let muted = false;
export function mute() {
  muted = !muted;
  if (master) master.gain.setTargetAtTime(muted ? 0 : 0.38, ctx.currentTime, 0.025);
}
export function audio() {
  if (ctx) {
    ctx.resume();
    return;
  }
  ctx = new AudioContext();
  master = ctx.createGain();
  master.gain.value = muted ? 0 : 0.38;
  master.connect(ctx.destination);
  noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  let channel = noise.getChannelData(0);
  for (let i = 0; i < channel.length; i++) channel[i] = Math.random() * 2 - 1;
  let breeze = ctx.createBufferSource(),
    filter = ctx.createBiquadFilter();
  wind = ctx.createGain();
  wind.gain.value = 0.02;
  breeze.buffer = noise;
  breeze.loop = true;
  filter.frequency.value = 850;
  breeze.connect(filter).connect(wind).connect(master);
  breeze.start();
}
function tone(from, to, len, amp, type = "sine", wait = 0) {
  let t = ctx.currentTime + wait,
    o = ctx.createOscillator(),
    g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(from, t);
  o.frequency.exponentialRampToValueAtTime(to, t + len);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(amp, t + 0.014);
  g.gain.exponentialRampToValueAtTime(0.0001, t + len);
  o.connect(g).connect(master);
  o.start(t);
  o.stop(t + len + 0.05);
}
function rush(f1, f2, len, amp) {
  let t = ctx.currentTime,
    o = ctx.createBufferSource(),
    g = ctx.createGain(),
    f = ctx.createBiquadFilter();
  o.buffer = noise;
  f.type = "bandpass";
  f.frequency.setValueAtTime(f1, t);
  f.frequency.exponentialRampToValueAtTime(f2, t + len);
  g.gain.setValueAtTime(amp, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + len);
  o.connect(f).connect(g).connect(master);
  o.start();
  o.stop(t + len);
}
export function breeze(speed) {
  if (wind) wind.gain.setTargetAtTime(speed * 0.005 + 0.012, ctx.currentTime, 0.09);
}
export function sound(event) {
  if (!ctx) return;
  switch (event) {
    case "spawn":
    case "warn":
    case "won":
      let base = event === "warn" ? 92 : event === "won" ? 220 : 146;
      for (let f of [1, 2.01, 2.76, 4.12, 5.43]) tone(base * f, base * f * 0.986, 3.7, 0.29 / f);
      if (event === "won")
        for (let i of [1, 2, 3]) tone(220 * 2 ** (i / 3), 220 * 2 ** (i / 3), 2.5, 0.22, "sine", 0.27 * i);
      break;
    case "dash":
    case "grapple":
      rush(6600, 600, 0.5, 0.57);
      tone(230, 1120, 0.25, 0.14, "triangle");
      break;
    case "slash":
      rush(730, 7800, 0.32, 0.6);
      tone(1560, 1030, 0.46, 0.1);
      break;
    case "guard":
      tone(430, 120, 0.55, 0.42, "triangle");
      rush(4800, 200, 0.46, 0.65);
      break;
    case "hit":
    case "break":
      tone(1220, 1180, 1.2, 0.22);
      tone(703, 700, 1.64, 0.25);
      rush(2900, 180, 1.2, 0.95);
      tone(170, 29, 1, 0.81);
      break;
    case "pulse":
    case "hurt":
    case "land":
      rush(315, 75, 0.79, 0.85);
      tone(124, 29, 0.79, 0.61);
      break;
  }
}
