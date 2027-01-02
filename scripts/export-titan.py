"""Blender 4.3 background export. Load a private .blend, pass -- Armature output.glb."""

from array import array
from math import floor, log2
from pathlib import Path
import sys

import bmesh
import bpy


def bake_form(part):
    # Bake the current shape mix before joining. Applying the whole modifier
    # stack would also bake the pose and lose the original skin binding.
    if part.data.shape_keys:
        mix = part.shape_key_add(name="Export", from_mix=True)
        coords = array("f", [0]) * (3 * len(mix.data))
        mix.data.foreach_get("co", coords)
        part.shape_key_clear()
        part.data.vertices.foreach_set("co", coords)
        part.data.update()


def round_weights(surface, rig):
    # gltfpack stores normalized weights in bytes. Round cumulative totals
    # in tree order so a thigh and its muscle helpers share one rounding
    # error against the pelvis when the leg folds.
    paths = {}
    for group in surface.vertex_groups:
        bone = rig.data.bones.get(group.name)
        if bone:
            paths[group.index] = tuple(p.name for p in reversed(bone.parent_recursive)) + (bone.name,)
    for vertex in surface.data.vertices:
        groups = [g for g in vertex.groups if g.group in paths and g.weight > 0]
        if not 1 <= len(groups) <= 4:
            raise ValueError(f"Expected one to four skin weights on vertex {vertex.index}")
        if len(groups) <= 2:
            continue
        groups.sort(key=lambda g: paths[g.group])
        unit = 255.0 / sum(g.weight for g in groups)
        total = 0
        for group in groups:
            end = total + group.weight * unit
            group.weight = (round(end) - round(total)) / 255.0
            total = end


def clean_surface(data):
    # Match gltfpack -vpf -vp 16. Split the quads and cull collapsed tips
    # on this grid before packing. A zero-length edge breaks the closest
    # point calculation used by blade contact tests.
    mesh = bmesh.new()
    mesh.from_mesh(data)
    bmesh.ops.triangulate(mesh, faces=list(mesh.faces))
    grid = [2 ** (15 - floor(log2(max(abs(v.co[i]) for v in mesh.verts)))) for i in range(3)]
    for vertex in mesh.verts:
        for axis, scale in enumerate(grid):
            vertex.co[axis] = round(vertex.co[axis] * scale) / scale
    flat = [face for face in mesh.faces if face.calc_area() == 0]
    bmesh.ops.delete(mesh, geom=flat, context="FACES")
    mesh.normal_update()
    mesh.to_mesh(data)
    mesh.free()


def export(name, path):
    if not bpy.app.background or path.suffix != ".glb":
        raise ValueError("Run Blender in background mode and specify a .glb output")
    rig = bpy.data.objects[name]
    parts = [
        obj for obj in bpy.context.scene.objects
        if obj.type == "MESH" and obj.find_armature() == rig and not obj.hide_render
    ]
    if rig.type != "ARMATURE" or not parts:
        raise ValueError("Expected one armature with bound meshes")

    # Work on the loaded scene in memory. Leave its editable parts, animation,
    # reference views and studio materials in the original file.
    rig.animation_data_clear()
    rig.data.pose_position = "REST"
    bpy.context.view_layer.update()
    bpy.ops.object.select_all(action="DESELECT")
    for part in parts:
        data = part.data
        if "Pigment" not in data.color_attributes or "Response" not in data.uv_layers:
            raise ValueError(f"Missing Pigment or Response on {part.name}")
        bake_form(part)
        # glTF assigns TEXCOORD_0 by layer order. A default UVMap or a
        # studio-only projection must never displace the hardening mask.
        for layer in list(data.uv_layers.keys()):
            if layer != "Response":
                data.uv_layers.remove(data.uv_layers[layer])
        data.materials.clear()
        part.hide_set(False)
        part.select_set(True)
    bpy.context.view_layer.objects.active = surface = parts[0]
    if len(parts) > 1:
        bpy.ops.object.join()
    round_weights(surface, rig)
    clean_surface(surface.data)
    surface.name = surface.data.name = "TitanSurface"
    surface.data.color_attributes.active_color = surface.data.color_attributes["Pigment"]
    surface.data.uv_layers.active = surface.data.uv_layers["Response"]
    rig.select_set(True)
    bpy.ops.export_scene.gltf(
        filepath=str(path),
        export_format="GLB",
        use_selection=True,
        export_yup=True,
        export_rest_position_armature=True,
        export_armature_object_remove=True,
        export_skins=True,
        export_influence_nb=4,
        export_animations=False,
        export_morph=False,
        export_extras=False,
        export_cameras=False,
        export_lights=False,
        export_normals=True,
        export_texcoords=True,
        export_vertex_color="ACTIVE",
        export_active_vertex_color_when_no_material=True,
        export_materials="NONE",
    )


if __name__ == "__main__":
    rig_name, output = sys.argv[sys.argv.index("--") + 1:]
    export(rig_name, Path(output).resolve())
