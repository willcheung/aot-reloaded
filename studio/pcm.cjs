const fs = require("node:fs");
const { once } = require("node:events");
// Export stereo from the game's deterministic Web Audio clock.
module.exports = async function audio(page, frames, path, gain, fps = 30) {
  const length = await page.evaluate(
    async ([samples, gain]) => {
      const audio = await window.mixdown.startRendering();
      const a = audio.getChannelData(0),
        b = audio.getChannelData(1);
      if (samples > a.length) throw Error("Audio duration exceeded");
      let buf = new Int16Array(samples * 2);
      // Leave headroom for inter-sample peaks when the stereo mix is encoded.
      const pcm = (x) => Math.trunc(32767 * Math.min(1, Math.max(-1, x * gain)));
      for (let i = 0; i < samples; i++) {
        buf[2 * i] = pcm(a[i]);
        buf[2 * i + 1] = pcm(b[i]);
      }
      window.streamBytes = new Uint8Array(buf.buffer);
      return streamBytes.length;
    },
    [Math.round((frames * 44100) / fps), gain],
  );
  const wr = fs.createWriteStream(path);
  const size = 491520;
  for (let start = 0; start < length; start += size) {
    const value = await page.evaluate(
      ([at, n]) => {
        let bytes = window.streamBytes,
          chunk = "";
        let end = Math.min(bytes.length, at + n);
        for (let i = at; i < end; i += 24576)
          chunk += String.fromCharCode(...bytes.subarray(i, Math.min(i + 24576, end)));
        return btoa(chunk);
      },
      [start, size],
    );
    if (!wr.write(Buffer.from(value, "base64"))) await once(wr, "drain");
  }
  wr.end();
  await once(wr, "finish");
};
