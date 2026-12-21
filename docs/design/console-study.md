# From the review to the playable build

These timestamps refer to the [gameplay review](https://www.youtube.com/watch?v=91XTHZVzTbw) used to study movement and camera framing.

| In the review | What I looked for | How to feel it in Attack on Titan Reloaded |
| --- | --- | --- |
| 1:03–1:38 | The scout changes altitude without stopping to pick a target. A short kick carries the body away from a wall, and a dive flows into a low landing. | In Vesper Ward, right-click to jump, hold to rise and use **S + right mouse** to descend. Carry speed through contact, slide, then push off again. Turn off **Grapple assist** in Pause and hold **Space** on a solid cyan diamond to swing around the exact spot. |
| 1:59–2:08 | The camera follows the turn around a shoulder. A lit contour keeps the target readable through the fast pass. | Hold **Space** and let the camera frame the approach. Look for the gold silhouette turning blue at the opening. Strike on blue, then watch the scout's hips unwind. Move the mouse at any point to take over. |
| 2:12–2:18 | In a crouch the shoulders roll over the hips. One arm keeps moving while the weight shifts to a bent leg. | Watch the shoulder follow the scout's hips out of a dive. Look for a staggered boot plant when the scout hits the street. |
| 2:26–2:31 | The camera keeps the scout visible on the descent around the upper arm. The giant reaches toward its head. | When the Titan covers its nape, keep holding **Space**. The line follows the raised forearm automatically. Click on blue and watch the Scout clear the elbow. |
| 2:34–2:42 | On the low passes the giant tips to one side. The leg dips before the upper body rolls over. | Hit a single leg until its diamonds empty, then repeat on the other side in another run. The knee gives way first, the far foot tries to catch the weight and the arms react to nearby walls and the ground. |
| 3:25–3:44 | A brief flash gives the player a choice between a counter and an evasive move. | Start on the roof opposite Beast. Click on gold to shatter the stone. Getting the timing right earns 150 points. Watch for red on heavier attacks, then **Shift** through Colossal's steam. |
| 10:13–10:21 | A second flier, massive trees, changes in height and timed gates give speed a visible reference. | Try Flight trial. Follow two lines into each gate. Boost on gold and bank toward the feathers at night. On the next run, chase the pale violet scout flying your fastest route. You can also fight all seven bosses in the Elderwood clearings. |
| 11:48–11:51 | A planted foot starts a turn. The hips and shoulders wind up in sequence, and the arm continues past contact. | In **Inspect → Attack** use half speed. Compare the loaded knee, shoulder rotation and wrist follow-through. In a hunt, interrupt the motion to see the Titan recoil from the pose it reached. |

## Blade passes

For the second pass I stepped through the supplied [Three-Dimensional Maneuver Action clip](https://www.youtube.com/watch?v=77xxT_3_hOs). Frame numbers start at zero and refer to the 59.94 fps copy. The left column records what is visible. The game makes its own choices about input, damage and timing.

| In the clip | What to watch in **Inspect → Mikasa → Perfect cut** |
| --- | --- |
| **3396–3414.** A diagonal flash crosses the arm. The arm draws back before the chest opens and the head follows. A dark line is still visible as the camera comes around. | **Arm**. Watch the struck elbow during the flash, then look at the other shoulder. Pause and switch to **Wide view** to see how the forearm carries the cut as it turns. |
| **3472–3530.** The scout reaches out on opposite sides, leads with one knee, then tucks into the turn. The boots trail the hips. | **Arm**. Step through the release. A fast, clear pass lets Mikasa roll along the exit path. Close to the ground she banks to keep her boots and blades clear. |
| **3685–3692.** A second bright edge crosses the first at the leg. Flecks linger as the bright center clears. A mark is still visible around frame 3979. | **Leg**. The paired blades score once. The first hit unloads the foot. On the second pass the injured knee folds and the other side tries to catch the weight. |
| **4295–4300.** A tight star of light at the neck clears as the scout exits over the shoulder. | **Nape**. Look at the change of speed during the flash and the angle of the exit. The scout carries speed through the hit and the camera opens up for the next decision. |

### Why attack a limb?

A direct nape pass costs less gas. Breaking an arm can remove a guard, and a leg strike can bring a tall target down to street level. Finishing that setup with a nape hit before the timer expires earns extra points. A wall can still spoil the angle. The wound shows which side took the hit, and the countdown tells you when to commit or let go.

### Reusing the motion

The [pass planner](../../src/game/pass.mjs) carries velocity into and out of a moving contact. A tight limb pass banks outside the target. The cable can steer around a moving joint until the blades take over. The game still checks the actual position at contact. The [approach tests](../../tests/unit/pass.test.mjs) measure the turn on each simulation tick. The [surface checks](../../tests/helpers/blade-surface.mjs) compare both blades and the hands with the moving skin at different click timings.

[Blade contact](../../src/game/blade.mjs) describes the surface and sweep in the resting skeleton. The [recoil layer](../../src/animation/reaction.mjs) and [skin material](../../src/render/cuts.js) use that record independently. [Replay inputs](../../src/animation/scout-study.mjs) drive the same simulation as a hunt, so the viewer can expose changes to movement, blade alignment and balance.
