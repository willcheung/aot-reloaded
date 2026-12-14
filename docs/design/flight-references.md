# Scout animation

These timings refer to the optional [flight comparison](../../studio/README.md#historical-comparisons).

## Mikasa in the current game

The [head model](../../src/characters/mikasa.js) uses a separate face texture and four sets of moving hair strands. [Head motion](../../src/animation/scout-detail.mjs) uses the same velocity history as the scarf. Only the body joints are stored in a Flight Trial ghost, so earlier runs still play back.

In the supplied gameplay clip around 2:02, the scout folds one knee as the line tightens. The hip leads the turn, and the free arm catches up. To see that sequence in the game, launch from the terrace, steer across the line and release it. The [flight controller](../../src/game/flight.mjs) lets the shoulder, elbow and wrist relax in order. On landing, the knees take the weight while the hands swing clear of the roof.

## What to watch

| Time | Shot | Detail |
| --- | --- | --- |
| 0:00 | Cyclone at full speed | The scout enters on one shoulder, folds one knee and opens the opposite leg on the second turn. |
| 0:02 | Vault and strike at half speed | The knees close at different times. The head comes up as the scout finds the exit, before the trailing boot drops. |
| 0:06.8 | Crosscut at half speed | The hips change direction before the chest. The first arm finishes its arc while the other takes over. Watch the follow-through after the second contact. |
| 0:11.6 | Cyclone at half speed | The body opens between rotations. The scarf trails the direction of travel even when the scout is upside down. |
| 0:15.6 | Rooftop to air at full speed | The scout loads one foot, recovers, changes sides, then launches. Watch the free arm as the grapple releases. |
| 0:20 | Scout hunt at full speed | The updated build in the regular gameplay camera, with the HUD visible. Vault flows into Crosscut on the Female Titan. |

To explore the poses from another angle, open either game, press **I**, then **6**. Use **1**, **2** and **3** to switch moves. **L** changes speed, **Space** pauses, dragging orbits the camera and **R** restarts the move.

## Animation references

- Masahiro Sakurai separates anticipation, the active frames and recovery in [Breaking Down Attack Animations at 0:14](https://www.youtube.com/watch?v=LewXWM7HDd8&t=14s). [The recovery discussion at 1:44](https://www.youtube.com/watch?v=LewXWM7HDd8&t=104s) and the [timestamped transcript](https://github.com/flossbud/sakurai-game-design/blob/main/episodes/transcripts/036-breaking-down-attack-animations.md) informed how the outgoing pose blends into a queued move. The hit can finish while the body is still in motion.
- The spine example in [Animation Mentor’s guide to overlapping action](https://www.animationmentor.com/blog/follow-through-and-overlapping-action-the-12-basic-principles-of-animation/) informed the staggered timing of the pelvis, chest, head and hands. The scarf uses the last few changes of velocity and bends around the shoulders.
- Helen Bayne’s [Vaulting Into History](https://www.helenbayne.com/post/olympics-gymnastics) describes how different body shapes and unequal arm positions affect rotation. The game uses a changing axis, different timings for the two legs and a visible opening at the exit.
- The [Plus Maths explanation of rotation in gymnastics](https://plus.maths.org/simone-biles) informed the speed curve. A compact shape rotates faster. I estimated the moving rig’s inertia around the spin axis and fitted the resulting curve to one turn for Vault and two for Cyclone.
- [PlatinumGames’ animation team](https://www.platinumgames.com/official-blog/article/8997) describes fitting expressive animation into the available frames. AoT Evolution preserves the original move windows, gas costs, control bindings and cooldowns. A small path adjustment over the low Jaw Titan lets the animation reach the moving target without a sudden sideways correction.

## How the comparison was made

Both halves come from the standalone games. The [recorder](../../studio/flight-film.cjs) drives the original **First moves** file on the left and the revised file on the right. Both receive the same controls, orbit input and 60 Hz capture clock. The first four shots use the playable Inspect replays. **Half speed** uses the in-game time control. The fifth shot is the same Scout hunt input sequence in both builds. Only the final full-width shot shows a single edition.

The animation runs on the existing Three.js skeleton. [Flight state](../../src/game/flight.mjs) follows the controller. [Joint controls](../../src/animation/articulation.mjs) estimate a balance point and angular speed from the rig. [Move poses](../../src/animation/choreography.mjs), [foot placement](../../src/animation/footwork.mjs) and [scarf motion](../../src/game/slipstream.mjs) are evaluated in game time. The mass distribution and joint timing are artistic approximations. The original game controller still determines the trajectory. No motion capture, reference footage or interpolated video frames are used.

The soundtrack combines the updated game’s effects with the [original score](../../studio/score/README.md). To reproduce the comparison, install the game dependencies, Chrome and FFmpeg, run `npm run build`, then `npm run preview:flight`. The [pose checks](../../tests/unit/flight.test.mjs) run as part of `npm test`.
