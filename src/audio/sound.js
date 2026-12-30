import { dispatch } from "./dispatch.js";
import { battleScore, prepareScore } from "./score.js";
import { bladeFoley } from "./blades.js";
import { foley } from "./foley.js";
import belfry from "../../assets/audio/belfry.s16le";
// Foley and procedural effects share a bus. The two recorded musical
// layers follow a common transport. Menus release the score and the wind.
let track;
export let muted = false;
export let musicOn = true;
let volume = 0.8;
export function mute() {
  muted = !muted;
  track?.setMuted(muted);
}
export function music(on, level = volume) {
  musicOn = on;
  volume = level;
  track?.setMusic(on, level);
}
export function audio() {
  if (!window.AudioContext) return;
  if (!track) {
    if (musicOn) prepareScore();
    track = mix(new AudioContext());
    track.setMusic(musicOn, volume);
  }
  if (track.ctx.state === "suspended") track.ctx.resume().catch(() => {});
}
export function sound(name, event) {
  track?.sound(name, event);
}
export function breeze(speed, g) {
  track?.update(speed, g);
}
export function mix(ctx) {
  const master = ctx.createGain(),
    fx = ctx.createGain();
  const compressor = ctx.createDynamicsCompressor();
  compressor.threshold.value = -15;
  compressor.ratio.value = 5;
  compressor.attack.value = 0.003;
  compressor.release.value = 0.25;
  const background = ctx.createGain();
  fx.connect(background).connect(master);
  master.connect(compressor).connect(ctx.destination);
  master.gain.value = muted ? 0 : 0.57;
  const orchestra = battleScore(ctx, background);
  const call = dispatch(ctx, master, background);
  let seed = 731,
    previousRun,
    foot = -1,
    enemyFoot = -1,
    wasReady = false;
  let rand = () => (seed = (1664525 * seed + 1013904223) >>> 0) / 4294967296;
  const blades = bladeFoley(ctx, fx, rand);
  const {
    clips: [wall, stones, timber, bronze],
    play,
  } = foley(ctx, fx, belfry, 24000, [26880, 9600, 9600, 33600]);
  let lastWall = -1;
  const noise = ctx.createBuffer(1, Math.round(ctx.sampleRate * 3.2), ctx.sampleRate);
  let channel = noise.getChannelData(0);
  for (let i = 0; i < channel.length; i++) channel[i] = rand() * 2 - 1;
  const impulse = ctx.createBuffer(2, Math.round(ctx.sampleRate * 1.8), ctx.sampleRate);
  for (let side = 0; side < 2; side++) {
    let data = impulse.getChannelData(side);
    for (let i = 0; i < data.length; i++)
      data[i] = (rand() * 2 - 1) * Math.pow(1 - i / data.length, 3.84) * (i < 1150 ? 0.26 : 1);
  }
  const hall = ctx.createConvolver(),
    wet = ctx.createGain();
  hall.buffer = impulse;
  wet.gain.value = 0.257;
  fx.connect(hall);
  hall.connect(wet).connect(background);
  function tone(a, b, d, v, type = "sine", delay = 0, bus = fx, attack = 0.01, filter = 0) {
    let time = ctx.currentTime + delay;
    let source = ctx.createOscillator(),
      gain = ctx.createGain();
    source.type = type;
    source.frequency.setValueAtTime(a, time);
    source.frequency.exponentialRampToValueAtTime(b, time + d);
    gain.gain.setValueAtTime(0.00001, time);
    gain.gain.linearRampToValueAtTime(v, time + attack);
    gain.gain.exponentialRampToValueAtTime(0.00008, time + d);
    if (filter) {
      const eq = ctx.createBiquadFilter();
      eq.type = "lowpass";
      eq.frequency.value = filter;
      source.connect(eq).connect(gain);
    } else source.connect(gain);
    gain.connect(bus);
    source.start(time);
    source.stop(time + d + 0.047);
  }
  function noiseSweep(a, b, d, v, q = 1, delay = 0, bus = fx) {
    let time = ctx.currentTime + delay,
      src = ctx.createBufferSource(),
      amp = ctx.createGain(),
      filter = ctx.createBiquadFilter();
    src.buffer = noise;
    src.loop = true;
    filter.type = "bandpass";
    filter.Q.value = q;
    filter.frequency.setValueAtTime(a, time);
    filter.frequency.exponentialRampToValueAtTime(b, time + d);
    amp.gain.setValueAtTime(0.0001, time);
    amp.gain.linearRampToValueAtTime(v, time + 0.012);
    amp.gain.exponentialRampToValueAtTime(0.00009, time + d);
    src.connect(filter).connect(amp).connect(bus);
    src.start(time, rand() * 0.81);
    src.stop(time + d + 0.07);
  }
  function bell(f, n, volume = 0.38) {
    for (let [i, r] of [1, 1.996, 2.76, 4.14, 5.39, 6.84].entries()) {
      tone(f * r, f * r * 0.989, n / (1 + i * 0.176), volume / r, "sine", 0.007 * i);
    }
  }
  function drum(f, volume, bus = fx, delay = 0) {
    tone(f * 2.3, f * 0.58, 0.71, volume, "sine", delay, bus);
    tone(f * 3.14, f * 0.868, 0.51, volume * 0.38, "triangle", delay, bus);
    noiseSweep(646, 80, 0.48, volume * 0.69, 1.3, delay, bus);
  }
  let wind = ctx.createGain(),
    air = ctx.createBufferSource(),
    band = ctx.createBiquadFilter();
  wind.gain.value = 0;
  air.buffer = noise;
  air.loop = true;
  band.type = "lowpass";
  band.frequency.value = 890;
  air.connect(band).connect(wind).connect(fx);
  air.start();
  const note = (n) => 440 * Math.pow(2, (n - 69) / 12);
  let lastImpact = -1;
  // Keep the first transient short enough to separate a jab and cross.
  // Plate and ward contacts have a high crack over the same low body note.
  function fist(impact, incoming) {
    const { blocked, hard, heavy, force, cross } = impact;
    const level = (incoming ? 1.07 : 1) * Math.min(1.09, Math.sqrt(force / 24));
    const pitch = heavy ? 66 : cross < -0.7 ? 77 : cross > 0 ? 89 : 103;
    if (blocked) {
      tone(472, 207, 0.187, 0.145, "triangle");
      noiseSweep(3871, 690, 0.088, 0.29, 1.45);
      drum(pitch * 1.17, 0.32);
      return;
    }
    const duration = heavy ? 0.51 : 0.237;
    noiseSweep(hard ? 4808 : 2364, 479, 0.067, level * (hard ? 0.52 : 0.31), 0.98);
    noiseSweep(675, 98, duration, level * 0.46, 1.28, 0.015);
    drum(pitch, level * 0.61, fx, 0.01);
    if (hard) {
      tone(1471, 643, 0.114, level * 0.089, "triangle", 0.01);
      noiseSweep(3685, 2206, duration * 0.7, level * 0.24, 1.91, 0.063);
    }
    if (heavy) noiseSweep(217, 47, 0.97, level * 0.42, 1.28, 0.061);
  }
  function s(name, event) {
    if (event?.data?.impact) {
      fist(event.data.impact, name === "hurt");
      if (name === "break") noiseSweep(297, 54, 1.53, 0.51, 0.94, 0.16);
      return;
    }
    switch (name) {
      case "call":
        call(muted ? null : event);
        break;
      case "sling":
      case "gate": {
        const quick = name === "sling";
        const pitch = note([62, 65, 69, 74, 77, 81][Math.min(5, Math.floor((event.number - 1) / 3))]);
        tone(pitch * 0.96, pitch, 0.38, quick ? 0.117 : 0.067, "sine");
        if (quick) {
          tone(pitch * 1.48, pitch * 1.5, 0.49, 0.081, "sine", 0.057);
          noiseSweep(4160, 490, 0.38, 0.41, 0.93);
        }
        break;
      }
      case "feather":
        tone(note(79), note(81), 0.33, 0.073, "sine");
        tone(note(86), note(86), 0.65, 0.074, "sine", 0.105);
        noiseSweep(286, 1594, 0.57, 0.34, 0.76);
        break;
      case "rewind":
        tone(520, 220, 0.3, 0.081);
        break;
      case "skill":
        if (event.id === "vault") {
          tone(237, 1047, 0.38, 0.083, "triangle");
          noiseSweep(440, 4860, 0.55, 0.38, 1.06);
          noiseSweep(2400, 402, 0.43, 0.32, 0.86, 0.38);
        } else if (event.id === "crosscut" || event.id === "strike") {
          blades.metal(0.14);
          noiseSweep(1213, 5662, 0.238, 0.42, 0.79);
        } else {
          drum(71, 0.39);
          for (let j = 0; j < 3; j++) noiseSweep(350, 2098, 0.37, 0.33, 1.4, 0.2 * j);
          noiseSweep(1500, 167, 0.92, 0.48, 0.96);
        }
        break;
      case "relay":
        tone(740, 1109, 0.21, 0.105, "triangle");
        break;
      case "zone":
      case "focus":
        tone(952, 1294, 0.085, 0.059);
        break;
      case "splinter":
        play(timber, event.number === 2 ? 1.33 : 1.05, 0.62 + 0.18 * rand(), rand() * 0.5 - 0.25);
        noiseSweep(408, 69, 0.58, 0.39, 0.66);
        break;
      case "bellDrop": {
        // The loose bell's first hard collision, independent of the moment
        // its support fails. Both tower types use their own contact solver.
        const gain = event.gain ?? 1;
        play(bronze, 0.72 * gain, 0.68);
        play(stones, 0.71 * gain, 0.91);
        noiseSweep(211, 53, 0.71, 0.59 * gain, 0.54);
        break;
      }
      case "distress":
        drum(57, 0.68);
        noiseSweep(1730, 71, 2.24, 0.53, 0.7);
        play(bronze, 0.67, 0.72);
        break;
      case "signal":
        noiseSweep(230, 4100, 0.52, 0.32, 1.3);
        bell(392, 1.41, 0.19);
        break;
      case "crossing":
        play(bronze, 0.7, 1.02);
        break;
      case "breach":
        noiseSweep(819, 109, 1.3, 0.43, 0.65);
        play(bronze, 0.25, 0.78);
        break;
      case "resonate":
      case "ward":
        bell(293.66, 1.44, 0.133);
        noiseSweep(612, 3458, 0.54, 0.22);
        break;
      case "cleared":
      case "charged":
      case "bonus":
        bell(440, 1.5, 0.153);
        tone(659, 660, 0.83, 0.097, "sine", 0.128);
        break;
      case "record":
        for (const [i, pitch] of (event.first ? [62, 69, 74, 78, 81] : [62, 69, 74]).entries())
          tone(note(pitch), note(pitch), 0.17, 0.055, "square", i * 0.064);
        break;
      case "select":
        tone(904, 782, 0.119, 0.071);
        noiseSweep(3240, 1160, 0.086, 0.15);
        break;
      case "shift":
        drum(77, 0.85);
        drum(52, 0.71, fx, 0.194);
        noiseSweep(6100, 139, 1.6, 0.73, 0.47);
        noiseSweep(1760, 71, 2.7, 0.5, 0.8, 0.07);
        tone(96, 37, 2.1, 0.376, "triangle", 0.26);
        break;
      case "return":
        noiseSweep(2490, 266, 0.91, 0.45, 1.15);
        bell(587.33, 0.89, 0.084);
        break;
      case "burst":
        drum(68, 0.82);
        noiseSweep(3722, 165, 0.84, 0.72, 1.25);
        break;
      case "spawn":
        bell(136.9, 4.31, 0.23);
        noiseSweep(126, 73, 2.12, 0.32, 0.87);
        break;
      case "resist":
        blades.metal(0.46);
        break;
      case "wound":
      case "topple":
      case "daze":
      case "arm":
        blades.cut(name === "wound" ? 0.26 : 0.47);
        if (name === "topple") noiseSweep(288, 50, 1.36, 0.45, 1.09, 0.18);
        break;
      case "swat":
        noiseSweep(2410, 119, 0.41, 0.54, 1.2);
        break;
      case "disarm":
        bell(732, 0.69, 0.16);
        noiseSweep(5500, 760, 0.39, 0.38, 1.71);
        break;
      case "warn":
        bell(90, 1.4, 0.29);
        tone(142, 71, 1.28, 0.136, "triangle");
        break;
      case "ready":
        blades.metal(0.21);
        break;
      case "won":
        for (let [i, n] of [50, 57, 62, 69, 74].entries()) {
          tone(note(n), note(n), 2.91, 0.18, "triangle", 0.17 * i);
          tone(note(n) * 1.998, note(n) * 2, 2.03, 0.14, "sine", 0.17 * i);
        }
        bell(146.83, 3.7, 0.31);
        break;
      case "lost":
      case "timeout":
      case "breached":
        drum(73, 0.72);
        bell(82, 3.2, 0.26);
        tone(108, 41, 2.14, 0.311, "triangle");
        break;
      case "roof":
        noiseSweep(5552, 865, 0.34, 0.467);
        tone(440, 1512, 0.23, 0.086, "triangle");
        break;
      case "grapple":
        noiseSweep(6100, 741, 0.37, 0.56, 1.8);
        tone(226, 1047, 0.213, 0.098, "triangle");
        noiseSweep(3400, 433, 0.23, 0.36, 1.8, 0.042);
        tone(338, 730, 0.174, 0.086, "triangle", 0.043);
        break;
      case "spring":
        drum(126, 0.29);
        noiseSweep(470, 2500, 0.23, 0.34, 0.97);
        noiseSweep(1800, 310, 0.24, 0.22, 1.1, 0.05);
        break;
      case "slide":
        noiseSweep(2590, 458, 0.52, 0.39, 1.03);
        noiseSweep(810, 231, 0.45, 0.32, 0.97, 0.062);
        break;
      case "jet":
        noiseSweep(460, 4050, 0.17, 0.33, 0.95);
        noiseSweep(3500, 1740, 0.45, 0.32, 1.1, 0.058);
        break;
      case "jump":
      case "dash":
        noiseSweep(390, 5250, 0.21, 0.46, 0.92);
        noiseSweep(5100, 740, 0.689, 0.52, 1.18, 0.068);
        break;
      case "draw":
        noiseSweep(1700, 6150, 0.095, 0.22, 1.31);
        tone(1140, 1810, 0.095, 0.042, "triangle");
        break;
      case "propel":
      case "slash":
        if (event?.type === "propel" || (event?.data?.launch && !event.data.drive)) {
          // Short valve crack, widening hiss, then leave room for steel.
          noiseSweep(5750, 1280, 0.092, 0.44, 1.13);
          noiseSweep(2180, 276, 0.274, 0.52, 0.92, 0.016);
        }
        if (event?.type !== "propel") blades.sweep(Boolean(event?.id));
        break;
      case "rescueCut":
      case "counter":
        blades.metal(0.65);
        noiseSweep(4650, 790, 0.41, 0.32, 1.6);
        drum(122, 0.34);
        break;
      case "deflect":
        blades.metal(0.58);
        break;
      case "guard":
        // A pass that missed has already played its air sweep.
        break;
      case "block":
        tone(411, 110, 0.63, 0.24, "triangle");
        noiseSweep(4136, 120, 0.56, 0.36);
        break;
      case "refuel":
        // The regulator seats, then the new tank pressurises.
        noiseSweep(3020, 364, 0.085, 0.34, 1.33);
        noiseSweep(4421, 423, 0.09, 0.27, 1.62, 0.128);
        noiseSweep(576, 3460, 0.38, 0.23, 1.08, 0.161);
        break;
      case "empty":
        tone(193, 117, 0.31, 0.18, "triangle");
        tone(193, 117, 0.31, 0.133, "triangle", 0.141);
        break;
      case "hit":
      case "break":
        if (event?.data?.blade) {
          const weight =
            name === "break" ? 0.68 : event.data.power ? 0.61 : event.id === "perfect" ? 0.48 : 0.34;
          blades.cut(weight, event.data.speed);
        } else {
          // Plain score events include scripted studies without a live body.
          noiseSweep(2317, 126, 1.01, 0.66, 0.78);
          drum(name === "break" ? 68 : 88, 0.68);
        }
        if (name === "break") noiseSweep(297, 54, 1.53, 0.51, 0.94, 0.16);
        break;
      case "evade":
        tone(620, 1143, 0.263, 0.147);
        noiseSweep(1223, 185, 0.6, 0.349);
        break;
      case "ice":
        for (let i = 0; i < 8; i++) tone(1080 + i * 408, 433 + i * 49, 0.76, 0.105, "sine", i * 0.033);
        drum(94, 0.62);
        break;
      case "steam":
        noiseSweep(824, 6712, 2.91, 0.631, 0.7);
        drum(63, 0.686);
        break;
      case "swing":
        noiseSweep(286, 2430, 0.107, 0.21, 1.42);
        noiseSweep(1726, 188, event?.number === 3 ? 0.24 : 0.129, 0.22, 1.08, 0.066);
        break;
      case "throw":
        noiseSweep(184, 1767, 0.48, 0.56, 0.62);
        break;
      case "rock":
      case "pulse":
      case "hurt":
        noiseSweep(521, 66, 1.39, 0.645, 0.87);
        drum(66, 0.641);
        for (let i = 0; i < 5; i++) noiseSweep(2585, 157, 0.354, 0.198, 1.1, 0.085 * i);
        break;
      case "timber": {
        const power = (event?.number || 0.5) * (event?.gain ?? 1);
        noiseSweep(981, 133, 0.36, 0.33 * power, 1.6);
        noiseSweep(5219, 1848, 0.81, 0.19 * power, 0.6, 0.065);
        tone(212, 47, 0.26, 0.23 * power, "triangle");
        break;
      }
      case "settle": {
        // The lower courses take the load after the first crack.
        const level = Math.min(1, event.number) * (event.gain ?? 1);
        if (event.data?.home?.tower) {
          // The shaft can lose several courses in the same impact. Continue
          // the first long crumble with individual stones between courses.
          if (ctx.currentTime - lastWall > 0.78) {
            play(wall, 1.38 * level, 0.69 + rand() * 0.13);
            lastWall = ctx.currentTime;
          } else play(stones, 0.76 * level, 0.68 + rand() * 0.44, rand() * 0.6 - 0.3);
          noiseSweep(156, 41, 1.41, 0.63 * level, 0.69);
          break;
        }
        drum(43, 0.49 * level);
        noiseSweep(192, 54, 0.72, level * 0.41, 0.84);
        for (let i = 0; i < 5; i++)
          noiseSweep(
            1230 + i * 481,
            246,
            0.16,
            (0.145 * level) / (1 + i * 0.21),
            1.28,
            0.027 + i * i * 0.028,
          );
        break;
      }
      case "impact": {
        const level = Math.min(1, event?.number ?? 0.71) * (event?.gain ?? 1);
        const roof = event?.data?.stage || 0;
        if (ctx.currentTime - lastImpact < 0.077 && roof < 2) break;
        const amount = level * (ctx.currentTime - lastImpact < 0.11 ? 0.54 : 1);
        lastImpact = ctx.currentTime;
        if (event.data?.home?.tower) {
          play(stones, amount * 0.69, 0.62 + rand() * 0.35);
          noiseSweep(210, 39, 0.95, amount * 0.77, 0.59);
          break;
        }
        drum(59, amount * 0.71);
        noiseSweep(305, 49, 0.83, amount * 0.43, 0.68);
        if (roof) {
          noiseSweep(2887, 248, 0.69, amount * 0.46, 0.86, 0.012);
          for (let i = 0; i < 3 + roof * 2; i++) {
            const delay = 0.026 + i * 0.046 + (i % 3) * 0.027;
            noiseSweep(1530 + (i % 4) * 641, 311, 0.19, (amount * 0.235) / (1 + i * 0.056), 1.7, delay);
            tone(342 + (i % 4) * 63, 63, 0.12, amount * 0.133, "triangle", delay);
          }
          if (roof >= 2) drum(78, 0.38 * amount, fx, 0.177);
        }
        break;
      }
      case "land":
        drum(112, 0.28 + 0.17 * (event.number || 0));
        if (event.number > 0.6) noiseSweep(620, 80, 0.45, 0.26, 1.3, 0.04);
        noiseSweep(874, 215, 0.346, 0.36);
        break;
      case "foot":
        noiseSweep(600, 303, 0.146, 0.157);
        tone(102, 72, 0.122, 0.093);
        break;
      case "giant":
        drum(81, 0.286);
        noiseSweep(710, 103, 0.62, 0.305);
        break;
    }
  }
  return {
    ctx,
    sound: s,
    setMuted(on) {
      if (on) call(null);
      master.gain.setTargetAtTime(on ? 0 : 0.57, ctx.currentTime, 0.031);
    },
    setMusic: orchestra.setMusic,
    update(speed, g) {
      let time = ctx.currentTime;
      wind.gain.setTargetAtTime(
        g?.p?.ready ? 0.038 : g?.p ? Math.min(0.228, 0.017 + speed * 0.0056) : 0,
        time,
        0.123,
      );
      band.frequency.setTargetAtTime(644 + speed * 42, time, 0.123);
      orchestra.update(g);
      if (!g) return;
      if (previousRun !== g) {
        foot = enemyFoot = -1;
        wasReady = false;
        previousRun = g;
      }
      if (g.p.ready && !wasReady) s("ready");
      wasReady = g.p.ready;
      let step = Math.floor(g.p.phase / Math.PI);
      if (step !== foot && g.p.ground && speed > 1.34 && !g.you) s("foot");
      foot = step;
      let giant = g.you || g.e,
        q = Math.floor((giant?.phase || 0) / Math.PI);
      if (q !== enemyFoot && giant?.walk > 0.16) s("giant");
      enemyFoot = q;
    },
  };
}
