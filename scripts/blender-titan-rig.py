"""Create an editable rest armature from scripts/titan-rig.mjs output."""

import json
from pathlib import Path
import sys

import bpy
from mathutils import Vector


def build(spec, output):
    if not bpy.app.background or output.suffix != ".blend" or output.exists():
        raise ValueError("Use background mode and a new .blend path")
    bpy.ops.wm.read_factory_settings(use_empty=True)
    data = bpy.data.armatures.new(spec["id"])
    rig = bpy.data.objects.new(spec["id"].capitalize(), data)
    bpy.context.scene.collection.objects.link(rig)
    bpy.context.view_layer.objects.active = rig
    rig.select_set(True)
    rig.show_in_front = True
    data.display_type = "STICK"
    bpy.ops.object.mode_set(mode="EDIT")
    bones = []
    for joint in spec["bones"]:
        bone = data.edit_bones.new(joint["name"])
        bone.head = Vector(joint["head"])
        # Pivot positions matter for binding. A short tail keeps coincident
        # helper joints editable without shifting the heads of their children.
        bone.tail = bone.head + Vector((0, 0, -0.022))
        parent = joint["parent"]
        if parent is not None:
            bone.parent = bones[parent]
            if len(bone.parent.children) == 1 and (bone.head - bone.parent.head).length > 0.002:
                bone.parent.tail = bone.head
        bones.append(bone)
    bpy.ops.object.mode_set(mode="OBJECT")
    bpy.ops.wm.save_as_mainfile(filepath=str(output), compress=True)


if __name__ == "__main__":
    source, destination = sys.argv[sys.argv.index("--") + 1:]
    build(json.loads(Path(source).read_text()), Path(destination).resolve())
