# War Hammer motion study

The camera opens on the left hand. The thumb crosses the front of the handle, and four fingers curl across the rear. The turn uses the live 3D model in **Inspect**. To compare either side at your own pace, choose War Hammer, press **I**, pause with **Space** and press **4** twice.

![Front and rear of the same paused pose](../../docs/images/hand-detail.jpg)

| Seconds | What to watch |
| --- | --- |
| 0.00–3.00 | The camera turns from the thumb to the four fingers. |
| 3.00–4.80 | The full figure comes into view. The hand stays nearly in line with the forearm as the shoulders rise. |
| 4.80–7.50 | The shoulder lifts into the cast. The ribs turn with the arm and the figure settles back. |
| 7.50–9.90 | The hammer retracts, the thumb moves clear and the fingers uncurl during the tower fall. |
| 9.90 | The continuous Scout hunt begins. War Hammer has four HP. |
| 11.45 | The first hit removes a left-leg marker. |
| 12.87 | The second hit buckles the leg. The camera follows the nape down. |
| 15.47–17.93 | War Hammer recovers. The scout leaves the nape alone so all four HP remain. |

## Playback checks

The [capture script](../war-hammer.cjs) advances the standalone game at 60 Hz and checks the visible responses to both hits. The 18-second MP4 contains 1,080 H.264 frames at 1920 × 1080. The stereo AAC mix combines the supplied music with the game’s sound effects at 44.1 kHz for local playback.

FFmpeg decoded the full video and audio. It found no black interval lasting at least 80 ms. All eight frames in the low-motion interval from 7.37 to 7.50 seconds had distinct checksums. The audio measured −22.7 LUFS integrated and −5.0 dB true peak.

HyperFrames passed lint, runtime and layout checks. I reviewed all four cuts, the 360-pixel preview and the final recovery frames. The fixed capture clock is independent of [real-time game performance](../../docs/testing.md).

## Repeat or edit

From the game folder, run `npm run stills:grip` to capture the paused hand and fall sequence. Use `node studio/war-hammer.cjs --plan` for a rehearsal or `npm run preview:war` for the full recording.

The [editable HyperFrames timeline](index.html) uses five clips from one local source. The capture script updates that source in `assets` on every run. From this folder, `npm run dev` opens the preview, `npm run check` checks the timeline and `npm run render` exports an edited version.

[Capture and timeline setup](../README.md) · [Editable timeline](index.html)
