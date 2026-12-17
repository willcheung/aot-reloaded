// Packs contain consecutive mono, little-endian 16-bit recordings. Decode
// each once at its native rate, even with the score or network disabled.
export function foley(ctx, bus, bank, rate, lengths) {
  const bytes = new DataView(bank.buffer, bank.byteOffset, bank.byteLength);
  let offset = 0;
  const clips = lengths.map((frames) => {
    const clip = ctx.createBuffer(1, frames, rate);
    const dst = clip.getChannelData(0);
    for (let i = 0; i < frames; i++, offset += 2) dst[i] = bytes.getInt16(offset, true) / 32768;
    return clip;
  });
  if (offset !== bytes.byteLength) throw Error("Audio clip lengths do not match the sample bank");
  function play(buffer, level, pitch, pan = 0) {
    const source = ctx.createBufferSource();
    const gain = ctx.createGain();
    source.buffer = buffer;
    source.playbackRate.value = pitch;
    gain.gain.value = level;
    source.connect(gain);
    if (pan && ctx.createStereoPanner) {
      const spatial = ctx.createStereoPanner();
      spatial.pan.value = pan;
      gain.connect(spatial).connect(bus);
    } else gain.connect(bus);
    source.start(ctx.currentTime);
  }
  return { clips, play };
}
