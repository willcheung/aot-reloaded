# Studio

[Project overview](../README.md) · [Testing](../docs/testing.md) · [Music and orchestration](score/README.md)

The capture scripts run the offline game in a browser. Start with `npm ci` and `npm run build` in the repository root. Install Chrome and FFmpeg for recording. To use another browser channel, see [test setup](../docs/testing.md). Generated recordings stay outside version control.

## Portfolio preview

[The five-second timeline](portfolio/index.html) cuts between recorded scenes from the game. To rebuild the silent 800 × 500 preview and its still image, run the following command from the repository root.

```sh
npm run preview:portfolio
```

[Capture](portfolio/capture.cjs) sets up the camera and records gameplay. [Encode](portfolio/encode.cjs) reads the cuts from the timeline and streams them through FFmpeg. The results are `offline/aot-reloaded.mp4` and `offline/aot-reloaded.webp`. To inspect or edit the timeline after capture, use `npm --prefix studio/portfolio run dev` and `npm --prefix studio/portfolio run check`. These commands use the pinned HyperFrames CLI through npx.

## Character and motion studies

- `npm run stills:grip` captures both sides of the War Hammer grip. See the [hand and prop study](war-hammer/REVIEW.md).
- `npm run preview:war` records the War Hammer study. The [timeline](war-hammer/index.html) contains the cut and playback timing.
- The [flight study](../docs/design/flight-references.md) connects movement references to the scout animation code.
- [Bells of Vesper](score/README.md) includes the arrangement, source sample manifest and rendering instructions.

## Historical comparisons

[Classic](../legacy/classic/README.md) is a separate playable prototype. Run `npm run build:classic` from the project root to create `offline/classic/index.html`.

The optional comparison tools also read local snapshots. If you have old editions, place each original HTML file at `offline/<edition>/index.html`. The historical folders are `before`, `first-moves`, `first-physics`, `pre-elderwood`, `pre-guard`, `pre-refinement` and `swarm-before`. The snapshots and raw recordings are excluded from the public repository.

The [stance study](stances/REVIEW.md) and [Reloaded comparison](reloaded/REVIEW.md) rely on earlier editions. With the required snapshots available, use `npm run preview:reloaded` for the comparison media, `npm run build:archive` for `offline/compare.html` and `npm run test:comparison` to check the archive. The current game runs independently of the archive.
