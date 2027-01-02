"""Bake render-rig poses to a Blender action without touching game assets."""
from math import pi, isfinite
from mathutils import Matrix, Quaternion, Vector
import argparse
import json
from pathlib import Path
import sys

import bpy

EFFORT = ('Fist L', 'Fist R', 'Shin', 'Load')


def add_action(rig, label, frames, controls=EFFORT):
    """Each frame holds a joints array and optional material channels in load."""
    if rig.type != 'ARMATURE' or not frames:
        raise ValueError("Supply a render armature and at least one frame")
    if bpy.data.actions.get(label):
        raise ValueError("Choose a fresh action name")
    convert = Matrix.Rotation(pi / 2, 4, 'X')
    bases = {}
    for b in rig.pose.bones:
        local = b.bone.matrix_local.copy()
        local.translation = (0, 0, 0)
        bases[b.name] = local.inverted() @ convert
    for frame in frames:
        names = [j[0].replace('.', '_') for j in frame['joints']]
        if len(names) != len(bases) or set(names) != bases.keys():
            raise ValueError("Each render joint must appear exactly once")
        if 'load' in frame and len(frame['load']) != len(controls):
            raise ValueError("Supply one material value per channel")
        if ('load' in frame) != ('load' in frames[0]):
            raise ValueError("Use the same material channels throughout the action")

    rig.animation_data_create()
    if rig.animation_data.action:
        rig.animation_data.action.use_fake_user = True
    action = bpy.data.actions.new(label)
    action.use_fake_user = True
    rig.animation_data.action = action
    for i, sample in enumerate(frames, 1):
        for name, offset, xyzw, scale in sample['joints']:
            bone = rig.pose.bones[name.replace('.', '_')]
            x, y, z, w = xyzw
            rotation = Quaternion((w, x, y, z))
            if abs(rotation.magnitude - 1) > .0001 or not all(map(isfinite, offset + xyzw + scale)):
                raise ValueError(f"Bad sample at {name} frame {i}")
            delta = Matrix.LocRotScale(Vector(offset), rotation, Vector(scale))
            basis = bases[bone.name]
            bone.rotation_mode = 'QUATERNION'
            previous = bone.rotation_quaternion.copy()
            bone.matrix_basis = basis @ delta @ basis.inverted()
            if i > 1 and bone.rotation_quaternion.dot(previous) < 0:
                bone.rotation_quaternion.negate()
            for field in ('location', 'rotation_quaternion', 'scale'):
                bone.keyframe_insert(data_path=field, frame=i, group=bone.name)
        for key, value in zip(controls, sample.get('load', [])):
            rig[key] = float(value)
            rig.keyframe_insert(data_path=f'["{key}"]', frame=i, group="Surface")
    for curve in action.fcurves:
        for key in curve.keyframe_points:
            key.interpolation = 'LINEAR'
    return action


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('armature')
    parser.add_argument('name')
    parser.add_argument('frames', type=Path)
    parser.add_argument('destination', type=Path)
    parser.add_argument('--fps', type=int, default=30)
    args = parser.parse_args(sys.argv[sys.argv.index('--') + 1:])
    if not bpy.app.background or args.destination.exists() or args.destination.suffix != '.blend':
        parser.error('Use a new .blend path in background mode')
    series = json.loads(args.frames.read_text())
    add_action(bpy.data.objects[args.armature], args.name, series)
    scene = bpy.context.scene
    scene.render.fps = args.fps
    scene.render.fps_base = 1.
    scene.frame_start, scene.frame_end = 1, len(series)
    scene.frame_set(1)
    bpy.ops.wm.save_as_mainfile(filepath=str(args.destination.resolve()), compress=True, relative_remap=False)
