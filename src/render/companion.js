import { Group, Vector3 } from "three";
import { createActor } from "../characters/actor.js";
import { placeScout } from "./scout-placement.mjs";
import { tethers } from "./tethers.js";
import { exhaust } from "./exhaust.js";

export function companion(scene) {
  const group = new Group();
  const beacon = new Vector3();
  let actor;
  const lines = tethers(group),
    wake = exhaust(group);
  scene.add(group);
  function clear() {
    group.visible = false;
    wake.reset();
    lines.clear();
  }
  function draw(g, cam, reduced, sparks) {
    const scout = g.levi || g.escape;
    if (scout.departed || scout.p.pos.distanceTo(cam.position) < 1.8) {
      if (group.visible) clear();
      return;
    }
    if (!actor) {
      actor = createActor("rider", 0, "Levi");
      group.add(actor.root);
    }
    group.visible = true;
    placeScout(actor, scout.p, g.time);
    if (g.escape) {
      // A small amber light on the harness picks out the Scout against
      // the tree trunks. It stays behind the Titan when the Scout does.
      actor.bones.chest.localToWorld(beacon.set(0, 0.075, -0.25));
      if (g.story.rescued) {
        sparks.add(beacon, 1.17, 1.6, 0.67, 0.16, 0.46);
        sparks.add(beacon, 0.29, 2.2, 1.32, 0.31, 1.15);
      } else {
        sparks.add(beacon, 1.34, 0.13, 1.44, 0.72, 0.56);
        sparks.add(beacon, 0.31, 0.49, 1.8, 0.97, 1.5);
      }
    }
    lines.draw(scout.p, null, actor, cam.position, scout.time, sparks, reduced);
    wake.draw(scout, cam, actor, reduced, sparks);
  }
  return { clear, draw };
}
