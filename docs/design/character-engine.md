# Character engine

You can put a character in a Three.js scene without starting a match. The browser code lives in [actor.js](../../src/characters/actor.js). It uses the project's existing bundler and local artwork.

## Pose two independent actors

From a browser module at the project root, pass in a lit Three.js scene. Load the shared textures once. Each actor gets its own skeleton, so two copies can use different motion clocks.

```js
import { createActor, loadTextures } from "./src/characters/actor.js";

await loadTextures();
const left = createActor("attack");
const right = createActor("attack");
left.root.position.x = -7;
right.root.position.x = 7;
scene.add(left.root, right.root);

function sample(seconds) {
  left.poseAt(seconds, { walk: 1 });
  right.poseAt(seconds + 0.5, { walk: 1 });
}
sample(0.25);
```

Call `sample` before drawing a frame. The host owns the camera, lighting and clock. A static scout preview uses `createActor("rider").poseAt(0, { menu: true })`. Use a recorded input track to reproduce a maneuver that depends on earlier velocity, cable tension or planted feet. Jumping straight to a timestamp in a pose function cannot reconstruct that history.

## Where each decision lives

| Part | Responsibility |
| --- | --- |
| [Profiles](../../src/characters/blueprints.mjs) and [street variants](../../src/characters/swarm-cast.mjs) | Body proportions, atlas locations, contact dimensions, appearance and variant slots. |
| [Skeleton](../../src/animation/rig.mjs), [forms](../../src/characters/forms.js) and [costume](../../src/characters/costume.js) | Build named bones, bind mesh weights and attach the gear. |
| [Tracks](../../src/animation/tracks.mjs), [reach](../../src/animation/reach.mjs) and [motion](../../src/animation/motion.mjs) | Sample timed poses, place joint chains and layer movement, attacks and reactions. |
| [Scout movement](../../src/game/scout.mjs), [flight state](../../src/game/flight.mjs) and [pose](../../src/animation/scout-pose.mjs) | Keep the input and resource rules in the simulation. Use the resulting speed, support, grip and strike phase to position the body. |
| [Titan state](../../src/characters/giant.mjs), [falls](../../src/animation/fall.mjs) and [fracture](../../src/world/fracture.mjs) | Drive the simulation rig, expose moving targets and resolve ground, limb and structure contacts. |
| [Skin contact](../../src/characters/collar.mjs) and [marks](../../src/render/cuts.js) | Store a cut in undeformed coordinates. Carry the crossing with the neck and chest through recoil. |
| [Viewport](../../src/render/engine.js) | Draw the posed models in the active scene. |

## Add a character

For a new surface on an existing boss, follow the [Blender rig and export guide](titan-models.md).

1. For a new look on an existing body, follow a slot in the street cast. Check the front and rear atlas samples, eye alignment, proportions and rest positions before changing movement.
2. For a new body, register the profile and assets, then check the rig and surface weights against the named joints. Preserve the existing named joints for reusable motion. A different limb layout requires a rig adapter.
3. Reuse the locomotion and recovery channels. Author the signature attack, grip and contact window separately. A new boss also needs explicit combat logic, roster registration and test coverage. The engine does not infer these from an image.
4. Test both directions, a slow approach, a fast approach and the first recovery step. Use the [movement notes](movement.md) for reference timing. Save a short input sequence that can reproduce the move in a test.

## Verify

Run `npm test`, then `node tests/browser/blade-surface.cjs` to exercise independently posed characters and check the visible skinned geometry. A visual review at normal speed is essential for judging weight, balance and acceleration.
