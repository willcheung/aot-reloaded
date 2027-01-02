# Author a Titan surface in Blender

The [character engine](character-engine.md) can bind a mesh to a boss's existing render rig. Attack is the first example. The game still owns time, root motion, posing, ground contact, strikes, damage and recovery. Keep the editable scene, source art and review renders under the ignored `local/` directory. Only the packed mesh goes into `assets/titans/`.

## Start from the render rig

Use the same profile ID throughout. Run these commands from the repository root with Blender 4.3 or a compatible version.

```sh
mkdir -p local/models
node scripts/titan-rig.mjs attack > local/models/rig.json
blender -b --factory-startup --disable-autoexec --python-exit-code 2 \
  -P scripts/blender-titan-rig.py -- local/models/rig.json local/models/rest.blend
```

The generator supplies [figureRig](../../src/animation/rig.mjs) with its render pivots and adds the [detail joints](../../src/characters/titan-hinges.mjs). It refuses to overwrite a scene. Use **Save As** for the working file. Check these points before skinning.

- The neutral figure is 1.8 units tall before the actor scales it to world height. The game uses Y up and Z forward. Map a game point `(x, y, z)` to Blender `(x, -z, y)`. Keep the armature and mesh object transforms at identity.
- Keep bone heads, parents and names. Periods in finger names become underscores before export. Blender tail orientation is for posing in the editor. [The loader](../../src/characters/titan-model.mjs) verifies rest positions and resolves skin indices by name. Each actor binds its own skeleton in the game's rest axes.
- Attach each render mesh with an Armature modifier. Use normalized weights on up to four bones per vertex. Blend the shoulder into the pectoral, scapula and deltoid. Keep twists, hand pads, fingers, kneecaps, thigh muscles and foot rolls weighted. Preserve the nape strip, blade paths, grip and sole contact from the existing surface.
- For Attack, weight the lower teeth and chin to `jawFlex`, the upper teeth and eyes to `head`, and the moving lids and folds to `browLeft` and `browRight`. Keep the hair hinges separate. Scrub a grab and a punch before packing.

## Preview an existing motion

For an in-place action, sample the [actor](character-engine.md) on consecutive frames after the detail pass. For each bone record its local position minus `userData.rest`, quaternion and scale. Reorder the Three.js quaternion from XYZW to WXYZ for Blender. Convert the local delta into the edit bone's axes before keying the pose.

```py
from math import pi
from mathutils import Matrix, Quaternion, Vector

def pose_sample(bone, offset, xyzw, scale):
    x, y, z, w = xyzw
    delta = Matrix.LocRotScale(Vector(offset), Quaternion((w, x, y, z)), Vector(scale))
    basis = bone.bone.matrix_local.copy()
    basis.translation = (0, 0, 0)
    up = Matrix.Rotation(pi / 2, 4, "X")
    bone.matrix_basis = basis.inverted() @ up @ delta @ up.inverted() @ basis
```

Use quaternion rotation mode and keep adjacent keys in the same quaternion hemisphere. Key location, rotation and scale. For a fall, apply the actor root transform relative to the first sample to the hips before extracting the local delta. Replay the real inputs to capture procedural contact. Keep actions in the working scene.

## Paint and light the model

Use a point-domain float color attribute named `Pigment` for linear RGBA with opaque alpha. Paint local pigment and recesses. Use scene lights for key, rim and specular response. The [live material](../../src/characters/titan-pigment.js) adds grain, pressure, hardening and eye highlights. The renderer attaches targeting and damage to the same mesh.

Use one UV layer named `Response`. In Blender set U to `role / 8` and V to `1 - coverage`. The glTF exporter flips V. Keep each triangle within one role.

| Role | Surface | Coverage |
| --- | --- | --- |
| 0, 5 | Skin, crease | 0 for ordinary skin. Carry the existing 0–1 crystal mask across fingers, palms and forearms (also shins where applicable), including any overlying creases. |
| 1, 2, 3 | Teeth, sclera, iris | 0 |
| 4 to below 5 | Hair | Root to tip. The fractional part of the role runs across the lock. |
| 6, 7 | Mouth, eye glint | 0 |

For Attack, `skinLoad` carries independent left and right hardening, leg power and effort. [Titan detail](../../src/animation/titan-detail.mjs) animates these values. Keep both fists on their original sides in bind space. Use the [shared finish](../../src/characters/titan-finish.js) to light the advancing crystal boundary.

## Fit proportions on the existing skeleton

[The Blender fitting tool](../../scripts/titan-form.py) works on the visible skinned parts of a single rig. Start with a saved, weighted surface with the `Response` layer and no shape keys. First measure the neutral proportions. Then fit a new copy using only the channels you need.

```sh
blender -b --factory-startup --disable-autoexec local/models/sculpt.blend \
  --python-exit-code 2 -P scripts/titan-form.py -- Attack --report local/models/before.json
printf '%s\n' '{"Head":-0.06,"Waist":0.15,"Thighs":0.12}' > local/models/form.json
blender -b --factory-startup --disable-autoexec local/models/sculpt.blend \
  --python-exit-code 2 -P scripts/titan-form.py -- Attack --recipe local/models/form.json \
  --save local/models/Attack.blend --report local/models/after.json
```

These example gains are fractions of the local dimensions. Use values between −1 and 1, excluding the endpoints. Each selected region gets a **Form** slider on the armature that drives the corresponding shape keys across skin and details. Zero restores the sculpt in that region. One applies the recipe. Save the adjusted file and run the first command against it with a fresh report path to check the mix.

| Region | Available channels |
| --- | --- |
| Head and shoulder line | `Head`, `Trapezius`, `ShoulderRise`, `Deltoids` |
| Torso | `Chest`, `Sternum`, `RibHeight`, `Ribs`, `Waist`, `Abdominals`, `CoreDepth` |
| Limbs | `Biceps`, `Forearms`, `Thighs`, `Calves` |

Measure height from the standing view. The report uses the crown through the chin for one head, excluding hanging locks below the jaw. It cuts the torso at the shoulder, chest and spine pivots and measures limbs across their own axes. Divide widths by `head` to compare figures drawn at different scales. Check the side and back views for depth and the shape of the shoulder blades, hamstrings and calves. A crouched or foreshortened pose is useful for checking tension and contact.

The masks follow the current profile's joints and weights. Hand and foot influences lock their vertices. The controls leave bone lengths and animation alone. For other contact areas, paint an optional vertex group named `FormLock` before fitting. A weight of one holds the sculpt fixed. Feather the edge toward zero on both the skin and any overlying strokes. The fitting tool reads that mask when it creates the shape keys.

On Attack, a Scout exiting a nape cut skims the upper back. Protect that path across the shoulder blades and test the approach, cut and exit with `node tests/browser/blade-surface.cjs`. For each new profile, check both immediate and delayed grapple strikes and mark its own contact areas. Sculpt its muscle contours, face and hair on its own surface and tune the recipe for that figure.

## Pack and verify

With the working file saved as `local/models/Attack.blend` and the armature object named `Attack`, export in background mode. The script bakes the current shape mix in rest space, joins visible bound parts in memory, triangulates on the packing grid and removes collapsed tips. It rounds weights in bone hierarchy order to limit how much a muscle group can drift against its parent when packed into bytes. The private scene retains its original parts, controls, actions, materials, lights and cameras.

```sh
blender -b --factory-startup --disable-autoexec local/models/Attack.blend \
  --python-exit-code 2 -P scripts/export-titan.py -- Attack local/models/rest.glb
npx --yes gltfpack@1.3.0 -i local/models/rest.glb -o assets/titans/attack.glb \
  -cc -kn -kv -vpf -vp 16 -vtf -vt 11 -vn 8 -vc 12
node --test tests/unit/titan-model.test.mjs
node tests/browser/blade-surface.cjs
npm run build
npm run build:web
npm run test:web
```

Keep one indexed skinned primitive, four contiguous weights per vertex and preferably 16-bit indices. The packing flags preserve joint names, vertex color and floating-point positions and UVs in bind space. No clips or textures travel with the mesh. The browser checks use isolated headless Chromium with Pointer Lock mocked before navigation. Also compare identical inputs at normal speed in Inspect, Hunt and Arcade, including night and touch controls. Check contact, steam, recovery, both fists and the original atlas fallback.

For the next boss, generate its own rig, repeat the workflow and add its asset under the matching profile and atlas key in [assets.js](../../src/render/assets.js). Keep the procedural atlas entry. Check the profile's material and effort channels first. Jaw and War Hammer have different facial mechanisms and need their own material handling. Add per-profile tests before enabling a new mesh.

## Pose and measure a working copy

The [pose tool](../../scripts/titan-pose.mjs) creates a new display skeleton, applies a torso layer from the game's Quaternius bank when selected, solves the limbs and evaluates the same muscle helpers as the game. Keep pose recipes and sampled actions private. To transfer a held pose, use a new destination file.

```sh
node scripts/titan-pose.mjs attack local/models/pose.json > local/models/sample.json
blender -b --factory-startup --disable-autoexec local/models/Attack.blend \
  --python-exit-code 2 -P scripts/blender-titan-motion.py -- \
  Attack "Pose" local/models/sample.json local/models/posed.blend
```

- Supply `core` angles for hips, spine, chest, neck and head as XYZ triples in degrees, applied in YXZ order. The actor faces +Z. Set `height` as a fraction of leg length. Each of `negative` and `positive` describes the arm and leg on the corresponding X side.
- Leg `offset` is a pair of X and Z coordinates in leg lengths. Use `knee` for the bend direction and `yaw` for the foot direction. Set `thighRoll` and `shinRoll` in degrees. Check the soles against the actual ground after posing.
- An arm accepts a shoulder-relative `target` in arm lengths and a `pole` direction for the elbow, or explicit `upper`, `forearm` and `hand` directions. Use `thumb` as a reference for palm orientation. Set `upperRoll`, `forearmRoll`, `palmRoll` and optional `wristLift` in degrees. Profile-specific finger and hair rotations in `details[id].rotation` use local radians.
- An optional `layer` selects a torso `clip`, normalized `phase` and `weight`, and a `mirror` flag. See [imported motion](animation-import.md). For a full action, record `sample(actor)` after each detail pass and import the array with `--fps` set to the recording rate.
- Create a reader once with `const read = anatomy(actor)` from the [anatomy helper](../../scripts/titan-anatomy.mjs). Call `read()` after each pose for bend planes, wrist alignment and 28 bilateral muscle paths. Length changes are geometric estimates relative to bind pose. The human range flags are authoring guides. They never constrain gameplay or estimate muscle force.
