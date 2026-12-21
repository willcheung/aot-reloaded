# Importing motion

The offline importer reads a self-contained GLB or a single BVH. Use a source with Y up, Z forward and a compatible neutral pose. It transfers selected rotations to the common rest axes in [rig.mjs](../../src/animation/rig.mjs). The controller still supplies root motion and timing. The target retains its own bone lengths, foot placement and reach.

List the available clips, then bake selected rotations with a JSON recipe. File names in the recipe are relative to the recipe itself.

```sh
node scripts/import-motion.mjs motions.glb
node scripts/import-motion.mjs recipe.json rotations.json
```

For a Quaternius Universal Animation Library Standard rig, a torso layer might use the following recipe.

```json
{
  "cross": {
    "file": "UAL1_Standard.glb",
    "clip": "Punch_Cross",
    "reference": "first",
    "frames": 24,
    "map": { "chest": "spine_03" }
  }
}
```

- A name includes the whole chain from scene space. A pair such as `["spine_01", "spine_03"]` removes the first joint's motion and collapses the intervening rotations. Avoid counting a parent twice.
- `first` measures changes from the opening pose. Use `last` to return to the underlying pose at the end of a recovery. The default `bind` measures from rest. For a T-pose source and a target with lowered arms, use `first` for the arms and check the bend planes. Bind deltas alone cannot correct arbitrary differences in neutral posture.
- Optional `"range": [1.25, 2.0]` selects an excerpt in seconds. Both endpoints must lie inside the clip. The `first` and `last` references use those endpoints.
- `frames` sets the number of equal intervals across the selected duration. Both endpoints are stored. Omit the clip name for a single clip. BVH joint names must be unique.
- Compile once with `const cross = rotationLayer(bank.cross)` from [retarget.mjs](../../src/animation/retarget.mjs). Call `cross(model, progress, weight)` on a freshly posed rig before solving hand targets. Both arguments are normalized to 0–1. Applying twice without resetting the base pose accumulates rotation.
- Match the motion to the existing event clock. Check attack contact, interruptions, loop seams, blade clearance and both planted feet using the [movement review](movement.md). Select only the channels that the action can safely change.

Keep source files, trial banks and review builds separate from the public game. Check the license for every source before shipping any baked data.

## Layer a strike on an existing blade path

Start with one chest track relative to the pelvis. The game already supplies the hip turn. Use the [strike layer](../../src/animation/strike-layer.mjs) when an imported turn would pull the weapon off its target.

```js
// Compile once. These settings are an example for a short cut.
const accent = strikeLayer(bank.cut, { contact: 0.46, weight: 0.55, hold: 0.055, fade: 0.08 });

// On a fresh pose, after lower-body placement and before final hand targets.
accent(model, secondsFromHit, windupSeconds, recoverySeconds, actionWeight, leftHanded);
```

`contact` is the fraction of the source excerpt where the hit occurs. The signed time comes from gameplay. The layer fades to zero for `hold` seconds on either side of the hit and at both ends of the action. `fade` controls how long each transition takes. The chest can move the shoulder sockets outside that interval. The layer counter-rotates the upper arms to preserve blade angles on the Scout rig. Check the tips against both the target and hip gear before selecting a clip.

## Rebuild the game bank

Use the two CC0 Standard GLBs from Quaternius, [Universal Animation Library](https://quaternius.com/packs/universalanimationlibrary.html) and [Universal Animation Library 2](https://quaternius.com/packs/universalanimationlibrary2.html). Place `UAL1_Standard.glb` and `UAL2_Standard.glb` from the Unreal-Godot exports together in a source directory. Pass that directory as the third argument to override recipe-relative paths.

```sh
node scripts/import-motion.mjs scripts/quaternius.json src/animation/quaternius.json /path/to/sources
```

The [recipe](../../scripts/quaternius.json) extracts sixteen unique clips. The Normal uses the same loop twice, once for the spine from bind and once for the arms relative to their starting pose. The [runtime layers](../../src/animation/imported-motion.mjs) use the original action windows.

| Action | Channels and timing |
| --- | --- |
| Scout running jump | NinjaJump_Start lifts the chest over the pushing leg during the first 370 ms. A standing jump or step off a ledge keeps its original pose. |
| Scout landing | NinjaJump_Land adds compression during the impact clock. |
| Scout ground slide | Slide_Start lowers the shoulder and Slide_Loop carries the turn through the skid. Both arms counter-rotate before the blade clearance pass. |
| Scout dodge and gas climb | Slide_Exit folds the ribs during the burst. ClimbUp_1m contributes only the chest turn relative to the pelvis. |
| Normal pursuit | Zombie_Walk_Fwd_Loop follows the existing stride in the first Normal slot. |
| Street Titans and Attack grab | Zombie_Scratch loads the chest at a different rate for each gait after the first 32% of the windup. The turn ends by 23% of the sweep, before the first possible contact. |
| Armored, Attack and Female guard | Sword_Block turns the shoulder under the chin. The turn survives a blocked hit and fades before a counter connects. The game positions both gloves. |
| Beast throw | OverhandThrow loads the torso after pickup. In Clash, the turn waits until the target locks at 53% of the windup. The stone solver has the full release window from 30% through 66% of the throw. The shoulders then follow through. |
| Titan stagger and recovery | Hit_Chest adds recoil to face cuts and heavy grounded staggers. An arm cut leads with the elbow for 70 ms before the ribs react. The second half of LayToIdle adds a shoulder turn as the hand unloads. Jaw retains four-point support. |
| Armored, Attack and Female | Punch_Jab, Punch_Cross and Melee_Hook load the torso. Melee_Hook_Rec returns to guard. The imported turn fades out between 40% and 47% of the punch to preserve contact at 43%. |
