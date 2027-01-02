"""Blender rest-shape controls for a Titan on the game's render rig."""
import argparse
import json
from pathlib import Path
import sys

import bpy
import numpy as np


def ramp(a, b, values):
    t = np.clip((values - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def band(a, b, c, d, x):
    return ramp(a, b, x) * ramp(d, c, x)


def fields(points, groups, bones, crown):
    """Relative displacement per channel, in Blender bind space, at unit gain."""
    # Mirror the two sides around the spine. The render rigs face -Y.
    side = np.where(points[:, 0] < 0, -1, 1)
    x = np.abs(points[:, 0])
    front = -points[:, 1]
    z = points[:, 2]
    skull, arm, leg, contact, lock = groups.T
    # A point with any palm, finger, foot or toe weight stays on its
    # contact surface, even when another channel influences its neighbours.
    movable = (contact == 0) * (1 - lock)
    body = (1 - skull) * movable
    shoulder = bones["arm1"]
    span = shoulder[0]
    height = shoulder[2] - bones["hips"][2]
    # t=0 at the arm pivots, t=1 at the pelvis.
    t = (shoulder[2] - z) / height
    w = x / span
    f = front / span
    torso = np.clip(1 - arm - leg, 0, 1)
    collar = 1 - ramp(.31, .14, w) * ramp(.0, -.09, f) * ramp(.01, -.076, t)

    def delta(dx=0, dy=0, dz=0):
        return np.stack(np.broadcast_arrays(dx * side, -dy, dz), axis=1) * body[:, None]

    # Scale facial components together about the crown.
    # Anchor depth between the head pivot and the front of the face.
    origin = np.array([0, bones["head"][1] - .21 * span, crown])
    yield "Head", (points - origin) * (skull * movable)[:, None]

    trap = band(-.48, -.30, -.17, .04, t) * ramp(.98, .58, w) * collar
    ridge = band(-.52, -.37, -.25, -.02, t - .17 * (w - .45))
    ridge *= ramp(.15, .46, w) * ramp(1.1, .74, w) * collar
    yield "Trapezius", delta(x * trap, front * trap * .73, span * ridge * .50)

    slope = band(-.56, -.24, -.12, .26, t) * ramp(1.56, .94, w)
    yield "ShoulderRise", delta(0, 0, span * slope * collar * (.52 + .48 * ramp(.10, .52, w)))
    cap = arm * band(-.24, -.14, .055, .287, t)
    yield "Deltoids", delta((x - span) * cap, front * cap, (z - shoulder[2] + span * .18) * cap)

    pec = band(-.21, -.07, .17, .35, t) * torso * ramp(0, .16, w) * collar
    yield "Chest", delta(x * pec * .54, front * pec, 0)
    # A lower, flatter inner edge to the pectoral fan.
    center = band(-.075, .098, .19, .36, t) * torso * ramp(.38, .05, w) * ramp(.12, .44, f)
    yield "Sternum", delta(0, span * .46 * center, span * -.47 * center)
    lift = band(-.22, .207, .28, .75, t) * ramp(1.2, .54, w) * ramp(-.43, .14, f) * collar
    yield "RibHeight", delta(0, 0, height * lift)
    ribs = band(.065, .29, .34, .60, t) * torso
    yield "Ribs", delta(x * ribs, front * ribs * .78)
    middle = band(.30, .52, .685, 1.065, t) * torso
    yield "Waist", delta(x * middle, front * middle * .83)

    wall = band(.205, .315, .978, 1.19, t) * torso * ramp(.67, .28, w) * ramp(.055, .39, f)
    yield "Abdominals", delta(x * wall * (.97 + .68 * ramp(.6, .974, t)), span * .13 * wall)
    core = band(.11, .37, .696, 1.02, t) * torso
    yield "CoreDepth", delta(0, front * core)

    # Work perpendicular to each bone's actual axis. The creases and the
    # skin use the same field, even across different mesh parts.
    def muscle(start, end, window, region, depth=1, inner=1):
        a, b = bones[start], bones[end]
        dx, dz = b[0] - a[0], b[2] - a[2]
        length = np.hypot(dx, dz)
        if not length > 0:
            raise ValueError(f"Degenerate segment from {start} to {end}")
        u = ((x - a[0]) * dx + (z - a[2]) * dz) / (length * length)
        radius = (-(x - a[0]) * dz + (z - a[2]) * dx) / length
        line = front + a[1] + u * (b[1] - a[1])
        weight = band(*window, u) * region
        offset = radius * weight * np.where(radius > 0, 1, inner)
        return delta(-offset * dz / length, line * weight * depth, offset * dx / length)

    yield "Biceps", muscle("arm1", "fore1", (.03, .39, .59, 1.015), arm, 1.04)
    yield "Forearms", muscle("fore1", "hand1", (-.025, .28, .515, .88), arm, .74)
    # Avoid moving the midline twice at the adductor seam. Keep the feet,
    # kneecaps and upper shin on the contact surfaces used in combat.
    legs = ramp(0, .64 * bones["thigh1"][0], x) * leg
    yield "Thighs", muscle("thigh1", "shin1", (-.17, .225, .689, .98), legs, 1, .72)
    yield "Calves", muscle("shin1", "foot1", (.14, .325, .546, .897), legs, 1.02)


def landmarks(rig):
    names = "head hips chest spine arm1 fore1 hand1 thigh1 shin1 foot1".split()
    bones = {n: np.array(rig.data.bones[n].head_local) for n in names}
    if bones["arm1"][0] <= 0 or bones["arm1"][2] <= bones["hips"][2]:
        raise ValueError("Expected the Titan bind axes and shoulder pivots")
    return bones


def parts(rig):
    if rig.type != "ARMATURE":
        raise ValueError("Specify the render armature")
    meshes = [o for o in bpy.context.scene.objects
              if o.type == "MESH" and not o.hide_render and o.find_armature() == rig]
    if not meshes:
        raise ValueError("No visible meshes bound to this armature")
    for obj in [rig, *meshes]:
        if not np.allclose(obj.matrix_world, np.eye(4), atol=1e-6):
            raise ValueError(f"Apply the object transforms on {obj.name} first")
    return meshes


def regions(obj, rig):
    """Continuous body masks shared by the skin, crease geometry and hair."""
    def descendants(*names):
        for name in names:
            bone = rig.data.bones.get(name)
            if bone:
                yield bone.name
                yield from (child.name for child in bone.children_recursive)

    def pair(*prefixes):
        return set(descendants(*(name + side for name in prefixes for side in ("1", "-1"))))

    # FormLock is an optional artist-painted mask, independent of skinning.
    # A Scout may pass close to the back and shoulder after the nape cut.
    groups = [set(descendants("head")), pair("arm", "deltoid", "upperTwist"),
              pair("thigh", "hipFold"), pair("hand", "foot"), {"FormLock"}]
    lookup = np.array([[g.name in region for region in groups] for g in obj.vertex_groups], float)
    result = np.zeros((len(obj.data.vertices), len(groups)))
    for v in obj.data.vertices:
        for g in v.groups:
            result[v.index] += g.weight * lookup[g.group]
    return np.clip(result, 0, 1)


def coordinates(obj, from_mix=False):
    source = obj.data.vertices
    mix = None
    if from_mix and obj.data.shape_keys:
        mix = obj.shape_key_add(name="Measure", from_mix=True)
        source = mix.data
    try:
        coords = np.empty((len(source), 3), np.float32)
        source.foreach_get("co", coords.ravel())
        return coords.astype(float)
    finally:
        if mix:
            obj.shape_key_remove(mix)


def fit(rig, recipe):
    """Create independent, editable shape keys and one slider per region."""
    if not isinstance(recipe, dict) or not recipe:
        raise ValueError("Expected channel names and fractional gains")
    for label, gain in recipe.items():
        if type(gain) not in (float, int) or not -1 < gain < 1:
            raise ValueError(f"Expected a fractional change between -1 and 1 for {label}")
        if "Form " + label in rig:
            raise ValueError(f"An existing control already uses the name Form {label}")
    meshes = parts(rig)
    if any(o.data.shape_keys for o in meshes):
        raise ValueError('Apply a recipe once, or reopen the original mesh to refit')
    joints = landmarks(rig)
    blocks = [(o, coordinates(o), regions(o, rig)) for o in meshes]
    head_z = np.concatenate([p[g[:, 0] > .5, 2] for _, p, g in blocks])
    if not head_z.size:
        raise ValueError("No head weights")
    active = set()
    for obj, points, groups in blocks:
        for label, offset in fields(points, groups, joints, head_z.max()):
            if label not in recipe or not np.any(np.abs(offset) > 1e-8):
                continue
            name = "Form " + label
            if name not in active:
                rig[name] = 1.0
                rig.id_properties_ui(name).update(min=0., max=1.5, default=1.,
                                                   description=f'{label} from 0 (original) to 1 (fitted)')
                active.add(name)
            if not obj.data.shape_keys:
                obj.shape_key_add(name="Basis", from_mix=False)
            key = obj.shape_key_add(name=label, from_mix=False)
            key.data.foreach_set("co", np.asarray(points + recipe[label] * offset, dtype=np.float32).ravel())
            key.slider_max = 1.5
            key.value = 1.0
            # A single-property driver works with Python auto-execution disabled.
            driver = key.driver_add("value").driver
            driver.type = "AVERAGE"
            variable = driver.variables.new()
            variable.targets[0].id = rig
            variable.targets[0].data_path = f'["{name}"]'
    missing = {"Form " + key for key in recipe} - active
    if missing:
        raise ValueError(f"Unknown channel or no matching geometry for {sorted(missing)}")
    rig.update_tag()
    bpy.context.view_layer.update()


def measure(rig):
    """Measure the visible shape-key mix, independent of the active pose."""
    # Sampling the mix directly leaves animation, armature and modifiers alone.
    bpy.context.view_layer.update()
    points, weights, edges, roles = [], [], [], []
    offset = 0
    for obj in parts(rig):
        mesh = obj.data
        coords = coordinates(obj, from_mix=True)
        points.append(coords)
        weights.append(regions(obj, rig))
        indices = np.empty((len(mesh.edges), 2), np.int32)
        mesh.edges.foreach_get("vertices", indices.ravel())
        edges.append(indices + offset)
        offset += len(coords)
        layer = mesh.uv_layers["Response"]
        vertex = np.empty(len(mesh.loops), np.int32)
        mesh.loops.foreach_get("vertex_index", vertex)
        uv = np.empty((len(vertex), 2), np.float32)
        layer.data.foreach_get("uv", uv.ravel())
        role = np.full(len(coords), -1.)
        role[vertex] = 8 * uv[:, 0]
        roles.append(role)

    p = np.concatenate(points)
    skull, arms, legs = np.concatenate(weights).T[:3]
    role = np.concatenate(roles)
    head = skull > .5
    face = head & ((role < 4) | (role >= 5))
    if not np.any(face):
        raise ValueError("Need facial geometry weighted to the head or its children")
    crown = p[head, 2].max()
    height = np.ptp(p[:, 2])
    unit = crown - p[face, 2].min()
    if not unit > 0:
        raise ValueError("The visible head must have positive height")
    a, b = np.concatenate(edges).T
    body = (role == 0) & ~head
    bones = landmarks(rig)
    report = {"height": height, "head": unit, "headsTall": height / unit}
    right = p[:, 0] > 0
    torso = (arms < .5) & (legs < .5)

    # Cut edges at a reproducible bind-space plane. Limb widths are
    # perpendicular to the segment in the frontal plane, not the world X span.
    def section(label, mask, start, end=None, u=0):
        origin = bones[start]
        axis = np.array([0., 0., -1.])
        if end:
            axis = bones[end] - origin
            origin = origin + u * axis
            axis[1] = 0
            axis /= np.linalg.norm(axis)
        across = np.array([-axis[2], 0., axis[0]])
        dist = (p - origin) @ axis
        select = mask & body
        hits = select[a] & select[b] & ((dist[a] < 0) != (dist[b] < 0))
        if not np.any(hits):
            return
        i, j = a[hits], b[hits]
        t = dist[i] / (dist[i] - dist[j])
        cut = p[i] + (p[j] - p[i]) * t[:, None]
        report[label] = {"width": np.ptp(cut @ across), "depth": np.ptp(cut[:, 1])}

    section("shoulders", body, "arm1")
    section("ribs", torso, "chest")
    section("waist", torso, "spine")
    section("upperArm", right & (arms > .5), "arm1", "fore1", .5)
    section("forearm", right & (arms > .5), "fore1", "hand1", .35)
    section("thigh", right & (legs > .5), "thigh1", "shin1", .5)
    section("calf", right & (legs > .5), "shin1", "foot1", .35)
    return report


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("armature")
    parser.add_argument("--recipe", type=Path)
    parser.add_argument("--save", type=Path)
    parser.add_argument("--report", type=Path)
    args = parser.parse_args(sys.argv[sys.argv.index("--") + 1:])
    if not bpy.app.background or bool(args.recipe) != bool(args.save):
        parser.error("Use background mode. Fit with both --recipe and --save or omit both to measure.")
    for path, suffix in [(args.save, ".blend"), (args.report, ".json")]:
        if path and (path.suffix != suffix or path.exists()):
            parser.error(f"Choose a new {suffix} path")
    rig = bpy.data.objects[args.armature]
    if args.recipe:
        fit(rig, json.loads(args.recipe.read_text()))
    report = json.dumps(measure(rig), indent=2, allow_nan=False)
    if args.report:
        args.report.write_text(report + "\n")
    print(report)
    if args.save:
        bpy.ops.wm.save_as_mainfile(filepath=str(args.save.resolve()), compress=True, relative_remap=False)
