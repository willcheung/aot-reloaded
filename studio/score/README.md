# Bells of Vesper

[Listen to the full mix](../../assets/audio/bells-of-vesper.mp3) · [Return to Attack on Titan Reloaded](../../README.md)

The battle theme runs for 64 bars in D minor at 150 beats per minute, or 102.4 seconds. [score.py](score.py) holds the melody, chord changes, voicings and percussion patterns. [orchestra.py](orchestra.py) renders the notes, synthesizes the choir and low drum accents, and mixes a stereo hall around the loop boundary.

The game runs two synchronized stereo recordings. [Strings](../../assets/audio/strings.mp3) carries the main theme. [Brass](../../assets/audio/brass.mp3) adds horns, voices and percussion. The [music controller](../../src/audio/score.js) changes their levels with the wave, combo, grapple, nearby attacks and player health. It lowers both during the strike prompt. Local audio selected in Settings plays in place of the two layers. The game keeps the track in memory until the player replaces it, restores the score, or closes or reloads the page.

## Rebuild the recordings

The HTML already includes both recordings. To edit the composition, use Python 3 with NumPy and SoundFile, plus curl and FFmpeg with libmp3lame. The original render used Python 3.14, NumPy 2.4.4 and SoundFile 0.13.1.

Run these commands from the game directory (`aot-reloaded`). Choose a folder outside the game for the source recordings.

```sh
samples_dir="$(mktemp -d)"
python3 studio/score/samples.py "$samples_dir"
python3 studio/score/score.py "$samples_dir"
npm run build
```

The first command that runs Python downloads 83 individual samples from the [VSCO 2 Community Edition collection](https://github.com/sgossner/VSCO-2-CE/tree/440300901dfe9275fd84e0b7763af1f8443ae62e). It verifies each Git blob ID against [notes.json](notes.json). The recordings are [CC0](https://creativecommons.org/publicdomain/zero/1.0/). Both render layers use the same timing and gain envelope. The separate full mix is encoded at 224 kbps from the uncompressed mix. Each game layer is 160 kbps.

Run `node tests/browser/score.cjs` with Chrome installed to test actual audio, silence while paused, music-only muting, imported audio, a bad file, and the return to the original score after reloading. Set `AUDITION=1` to write the browser’s audio to two WAV files in the QA directory.
