# Reading the movement

For character setup and reuse, see the [character engine](character-engine.md).

The animation runs at 120 simulation ticks per second. A normal 60 fps recording shows every second tick. Half speed samples every tick. Compare silhouettes at the original speed first. A clean slow-motion curve can still read as loss of balance in the actual camera.

## Run first, attack on command

Check the sprint from the side and from behind. Lean from the hips, keep the eyes on the route, sweep both arms behind the body and leave the points streaming aft. The leading knee and the opposite trailing boot give the flight phase its length. There is no attack cue on pickup, cruise, braking or takeoff. The [stride and brake](../../src/animation/scout-stride.mjs) and [blade attacks](../../src/animation/scout-fencing.mjs) have separate controls.

Tap back, interrupt a sidestep and change your mind halfway through the first stride. Watch the head spot the new route while the outside boot stays down. A [lightweight skeleton](../../src/animation/scout-marks.mjs) samples both soles at the interruption so a slow render or a backward seek gets the same starting marks. The other foot swings through toward the predicted stop. Both weapons stay out of the path of the new running stride.

Reverse direction at a sprint and watch the plant from the side. The [running controller](../../src/game/running.mjs) only changes acceleration on a hard, sustained reversal at speed. The [footwork](../../src/animation/scout-turn.mjs) holds the ball of the boot on the ground as the heel pivots. Hips drop, eyes pick up the exit, then the free knee comes through. On a right-angle cut the controller keeps the ordinary input response and turns the advancing foot into the new lane. Interrupt with a hook, jump, attack or new heading to check that the old turn releases.

The [reactive cutting study](https://pmc.ncbi.nlm.nih.gov/articles/PMC10895398/) found that a late change of direction put more of the braking work on the final step. The [shuttle run study](https://pmc.ncbi.nlm.nih.gov/articles/PMC3737904/) followed trunk inclination through a 180° pivot. These observations informed the order of the poses. The timing is tuned for direct player input and the exaggerated lean with two swords.

Vary stick pressure gradually from a walk to a sprint. The [cadence controller](../../src/animation/scout-pace.mjs) shortens the stride, gives walking a period with both boots down, and raises the recovering heel as speed increases. The [gait overview from the American Academy of Physical Medicine and Rehabilitation](https://now.aapmr.org/biomechanics-normal-gait/) informed the walking support interval. Full keyboard input retains its original sprint clock.

The [World Athletics sprint report](https://worldathletics.org/download/download?filename=152a49b1-8225-498e-8283-9c580dcd45d9.pdf&urlslug=Women%27s+100m+-+2017+IAAF+World+Championships+Biomechanical+report) provides a reference for contact and flight timing. The scout has an exaggerated lean and carries two blades. Keep those features when adjusting cadence. In the [runner gaze study](https://pmc.ncbi.nlm.nih.gov/articles/PMC4896625/), visual feedback reduced head motion. In our sprint, the [neck and head](../../src/animation/spotting.mjs) compensate for the ribs turning underneath them. Compare the head against the horizon from the front, then watch the pupils shift toward a grapple. The head camera moves with the skull, so use it only to check the eyes and expression.

## Travel and contacts

The controller owns the velocity, rope lengths, terrain, hit windows and gas supply. Each hook has its own flight time and slack. The [line solver](../../src/game/cables.mjs) removes only the excess velocity along a taut line. The movement code can still add steering, thrust and lift. This is a controlled action game with a finite gas budget. It deliberately permits more acceleration than a person could survive.

[Travel](../../src/animation/scout-flow.mjs) samples acceleration, velocity, the active side and the reaction to a reversing hook. Bank, knee compression and heel recovery each have a different response time. The pelvis turns underneath the ribs. Changing reels does not schedule a sword swing. The [gear checks](../../tests/unit/scout-motion.test.mjs) use the fitted model and the first segment of the actual outgoing cable.

The [turn around the nape](../../src/animation/scout-orbit.mjs) depends on speed, lateral load and distance to the target. The lead hip rotates first. The high elbow folds while the other hand circles its wire. Watch the target in the free camera to check head direction. When switching lines during a flip, one heel finishes the tuck as the opposite arm opens.

The [GDC traversal session](https://www.gdcvault.com/play/1026084/Concrete-Jungle-Gym-Building-Traversal) and [the director's discussion of pendulum movement](https://www.gamedeveloper.com/design/making-insomniac-s-i-spider-man-i-do-what-a-spider-can) informed the choice to tune the input, trajectory and pose together. Our case has independent attachments on opposite sides of the pelvis. Holding a second line distributes the load while the player can still drop either line.

The [fencing biomechanics review](https://journals.plos.org/plosone/article?id=10.1371/journal.pone.0171578) describes coordinated weapon-arm extension and rear-leg drive in a lunge. That relationship applies to the planted cut. In the air, the loaded line or an existing rotation supplies the impulse. The opposite boot and free arm counterbalance the reach. [Parkour precision landings](https://pubmed.ncbi.nlm.nih.gov/29690830/) informed the separation of foot contact, knee flexion and recovery. [Gymnastics gaze research](https://pubmed.ncbi.nlm.nih.gov/33307374/) informed the timing of reacquiring a landmark after the turn. The [parkour kinematics study, Table 2](https://pmc.ncbi.nlm.nih.gov/articles/PMC7126243/) distinguishes flexion on arrival from the deepest knee bend. After a flip, watch the lead knee bend before contact. The pelvis and shoulders follow as the Scout absorbs the landing. These sources informed the staging and timing. The game assembles each pose locally, including selected Quaternius rotations.

## Cutting from a loaded line

With Grapple assist on in Hunt and Swarm, press Strike once on a highlighted Titan. The order holds the line until a clear opening. A neutral nape approach from at least 20 m away climbs early. In Hunt, a Scout whose belt already clears the nape can start the climb from 15 m. The draw can begin up to 24 m out once the belt clears the neck by 7.5 m. The roll travels across the line as the gas burst drives the drop. The living target stays in view through the exit. A new press still needs reach and clear sight. Pull back to abandon the order before the draw.

For a manual pass, hold the hook and press Strike when the marker turns blue. On a high, clear first approach, leave the movement keys centred to let the hips turn over the shoulder. Hold forward through the click for a faster crossing cut. Hold back on the cable to brake with the feet forward. Release back to reel in again. Steer across the shoulder at speed for a corkscrew. To arrive from below, hold Dive during the reel, release it before the opening, then strike as the line pulls up. A later click leaves less room for the approach and can produce a cartwheel. Keep watching the target through the release.

| Situation | Visible action |
| --- | --- |
| High, open approach on a fresh line | Tuck, invert, lengthen through the dive, then open the arms into the cut. |
| Forward input or a wide neck | Cross the guards, separate the hands, close both edges and tuck on the way out. |
| Fast lateral approach with clearance | Wind the hips, release the cable early and open out of a corkscrew into the cut. |
| Above the target or descending on a knee | Fold over the leading shoulder and extend the edge down. |
| Climbing under a shoulder | Raise one knee, trail the other heel and draw the blade upward. |
| Forearm | Split the wrists high and low, then close them across the moving arm. |
| Level approach to a knee | Bank sideways and extend the outside boot opposite the blade. |
| Passing alongside a shoulder | Separate the legs and carry the turn through a side aerial if the exit is clear. |
| Exposed neck or final upright boss bar | Gather both knees, then reach down over the neck. Shorten the return for a rolling body. |

The [reticle](../../src/ui/body-aim.mjs) can preview a body surface at 60 m. The [hook](../../src/game/grapple.mjs) still needs a clear shot within 42 m. In Swarm, hovering over a distant limb cannot switch opponents. The [strike planner](../../src/game/strike-drive.mjs) gives a loaded line around twice the ordinary nape reach on a boss and less on a street Titan. The approach angle, guard, altitude and clear path still matter. Letting go a frame before Strike gives up the long reach.

The first 350 ms of visible blue earn Quick on a nape hit. [Focus](../../src/game/blade.mjs) eases back to normal speed by 1.08 s on a boss line and 0.70 s on a street Titan. An opening can close earlier or stay available after focus ends. A click starts the draw. A fresh Shift and click inside Quick spend 2 gas for one point of nape damage on a standing boss. A regular grapple cut spends 0.05 gas for half a point. The valve opens about a tenth of a second after the draw. The final swing begins 105 ms before contact. Damage, sound, marks and reactions follow the actual contact check. After a hit the next hook is available in 0.38–0.46 s of simulation time, 0.29 s after the long dive, or 0.22 s after a kill with other Swarm targets alive. Release and press Hook again to change targets. Free look can take over during the cut.

Keep timing, lift and side travel in the pilot's strike data. A Scout can override individual entries through `Run.play({ strikes })`. The [approach poses](../../src/animation/scout-commit.mjs) sample the belt, ribs and heels at different phases. They yield the last 70 ms to the existing [sword choreography](../../src/animation/choreography.mjs). The [trajectory](../../src/game/pass.mjs) follows the moving surface and tests scenery at each step. Check the [strike tests](../../tests/unit/strike-drive.test.mjs) before changing the valve, release or return of control.

For the Armored return, hold **Space** and click once on each blue opening. The line moves from the nape to the raised arm, then to the weakened knee. As the Titan falls, the belt leads the neck’s sideways movement so the boots can clear the shoulder. The blade still has to reach the moving nape.

Against a wide guard, a Scout outside the shoulder rounds the upper arm on the way to the wrist. The [camera](../../src/render/camera.mjs) follows the same bend toward the open side. To check the return, hold Space and D against Beast, strike on the first blue cue and strike again as the right arm rises. Both hands should stay visible as the blades close. Run `node tests/camera/framing.mjs --assisted` to check the assisted approach in landscape and portrait.

## How the pose reaches the screen

| Layer | Responsibility |
| --- | --- |
| [Rig](../../src/animation/rig.mjs) and [skinning](../../src/characters/forms.js) | Use the original atlas coordinates to build bone chains and bind the mesh. The scout, seven bosses and nine street Titans have individual proportions. |
| [Tracks](../../src/animation/tracks.mjs) and [springs](../../src/animation/spring.mjs) | Compile nonuniform cubic keys with tangent control. Use springs for movement that must follow a moving target. |
| [Motion](../../src/animation/motion.mjs) and [reach](../../src/animation/reach.mjs) | Combine travel, committed actions and reactions. Keep elbows and knees in their bend planes. Resolve a local grip or foot contact after the large body motion. |
| [Stride](../../src/animation/stride.mjs) and [foot support](../../src/animation/rubble-footing.mjs) | Hold loaded feet in street coordinates. Sample a heel, arch and forward pad on broken foundations. Jaw transfers weight across claw pads. A new obstruction can raise an already planted limb. |
| [Guard](../../src/animation/nape-cover.mjs), [injury](../../src/animation/injury.mjs) and [fall](../../src/animation/fall.mjs) | Read strike height, side and momentum. Let the reaction interrupt the current action. Enter a fall with the live joint positions and velocities. Restore control through a [recovery pose](../../src/animation/recovery.mjs). |
| [Render](../../src/render/engine.js) | Copy the solved joints to the detailed model, then pose the fingers and secondary parts. Keep a [blade mark](../../src/render/cuts.js) in the moving skin's local frame. |

For a weight transfer, compare the [landing on Jaw's palms](../../src/animation/jaw-landing.mjs) with [Beast's throw](../../src/animation/pitch.mjs). Follow the lead hand in the first take, then the hand holding the stone in the second. The [finger joints](../../src/animation/boulder.mjs) close from the pads and release as the throwing arm accelerates. The incoming projectile and the weapon in the hand share one release frame. The [steam attack](../../src/animation/titan-specials.mjs) uses the reverse sequence. The ribs open and lift the chin before the shoulders drop into the burst.

The [bearing model](../../src/world/bearing.mjs) distributes damage through the supports nearest the impact. The [district](../../src/world/ward.mjs) drops failed storeys in order. The [fracture simulation](../../src/world/fracture.mjs) covers large loose pieces. Dust, small fragments and [settled debris](../../src/render/settled-debris.js) use cheaper render paths. A tile can sink under a foot without lowering the entire walkable surface.

## Technology decisions

- Keep [Three.js skeletal skinning](https://threejs.org/docs/pages/SkinnedMesh.html) and the current assets. [AnimationAction](https://threejs.org/docs/pages/AnimationAction.html) offers useful clip transitions for prerecorded actions. A cable can attach or detach between any two poses here. Evaluate the rig at the game tick so the same joint positions drive both hits and rendering.
- The [Three.js CCD solver](https://threejs.org/docs/pages/CCDIKSolver.html) suits general chains. Our two-link limbs have known dimensions and explicit elbow and knee directions. Analytic reach gives direct control over contact and the bend plane. The [GDC foot IK session](https://gdcvault.com/play/1023316/Fitting-the-World-A-Biomechanical) and [procedural pose session](https://gdcvault.com/play/1022984/IK-Rig-Procedural-Pose) are useful references for extending these layers.
- The [motion importer](animation-import.md) samples GLB or BVH rotations offline. [Motion layers](../../src/animation/imported-motion.mjs) follow the existing clocks for Scout landings, dodges and gas climbs, Normal pursuit, upright Titan reactions and recovery, and three fighters’ combinations. Check both hip lines, weapon clearances and unusual limb lengths after changing a layer.
- Retain [cannon-es](https://github.com/pmndrs/cannon-es) for the bell frame and structural debris. [Rapier joints](https://rapier.rs/docs/user_guides/javascript/joints/) could drive a separate rigid-body character prototype. That would add a second solver and require contact calibration across all sizes. This was a design review, with no head-to-head benchmark of the two libraries.
- The [GDC physics-driven animation session](https://www.gdcvault.com/play/1025210/Physics-Driven-Ragdolls-and-Animation) informed the handoff between controlled movement and a constrained fall. The game uses authored balance, bracing, joint constraints and recovery. It does not run a motor on every joint or simulate a fully self-balancing biped.

## Verify a change

Run `npm test` for the simulation and `npm run test:camera` for campaign approaches. After building the game, run `node tests/browser/blade-surface.cjs` for contact with the rendered figures. Then review the same maneuvers at normal speed, ½× and one tick at a time. Pay particular attention to the first frame after input changes, the wrist and blade near the neck, clearance of the trailing boot, and the first planted step after impact.
