"""
Blender headless geometry generator — the real Camino B/C bridge from
GeometrySpecification (src/lib/design-engine/geometry.ts) to an actual GLB.

SECURITY BY DESIGN (see the Sept 2026 audit, Fase 25): this script never
evaluates user text as code. It takes exactly one input — a JSON file path —
and reads pure DATA from it (numbers for dimensions/positions, hex strings
for colors, plain strings for ids/labels). There is no eval()/exec() call
anywhere in this file, and no user free-text ever reaches this process
directly: the caller (blender-adapter.ts) only ever passes it a
GeometrySpecification that already went through Zod validation
(DesignSpecificationSchema) and the APPROVED-status gate (assertApproved)
upstream. A malformed or hostile JSON payload can, at worst, make this
script fail to build a mesh or exit with an error — it cannot make it run
arbitrary code.

IDENTITY CONTRACT (closes Fase 7's forward-looking note in
scripts/annotate-apartment-glb.ts): each created Blender object gets a
custom property `domain_object_id` set to its GeometryNode.id. Blender's
glTF exporter carries custom properties into `extras` automatically when
export_import_convert_lighting_mode's sibling option "Custom Properties" is
enabled below — so the exported GLB's nodes carry the exact same
`extras.objectId`-shaped metadata scene-object.ts already knows how to read,
with ZERO post-export patching needed this time (unlike the annotation
script, which had to retrofit an asset that predated this contract).

Usage:
  blender --background --python scripts/blender-generate.py -- <input.json> <output.glb>
"""
import bpy
import sys
import json
import math


def hex_to_rgb(hex_color):
    h = hex_color.lstrip("#")
    if len(h) != 6:
        return (0.7, 0.7, 0.7, 1.0)
    r = int(h[0:2], 16) / 255.0
    g = int(h[2:4], 16) / 255.0
    b = int(h[4:6], 16) / 255.0
    return (r, g, b, 1.0)


def make_material(name, entry):
    """Builds a real Principled BSDF from plain numeric PBR fields —
    roughness/metallic/opacity/transmission/ior — that blender-adapter.ts
    already resolved from the design's semantic material `kind` (see that
    file's `enrichedMaterials` step). This script only ever reads numbers off
    `entry`; it has no notion of "glass" or "marble" itself, so extending the
    material vocabulary never requires touching this file, only
    material-engine.ts's MATERIAL_KIND_PRESETS.
    """
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    if bsdf is None:
        return mat

    color_hex = entry.get("colorHex") or "#b3b3b3"
    bsdf.inputs["Base Color"].default_value = hex_to_rgb(color_hex)

    if "roughness" in entry and "Roughness" in bsdf.inputs:
        bsdf.inputs["Roughness"].default_value = float(entry["roughness"])
    if "metallic" in entry and "Metallic" in bsdf.inputs:
        bsdf.inputs["Metallic"].default_value = float(entry["metallic"])
    if "ior" in entry and "IOR" in bsdf.inputs:
        bsdf.inputs["IOR"].default_value = float(entry["ior"])
    if "transmission" in entry and "Transmission Weight" in bsdf.inputs:
        bsdf.inputs["Transmission Weight"].default_value = float(entry["transmission"])
    if "opacity" in entry and "Alpha" in bsdf.inputs:
        bsdf.inputs["Alpha"].default_value = float(entry["opacity"])
        mat.blend_method = "BLEND"

    return mat


def resolve_material(materials_dict, material_ref, cache):
    if not material_ref or material_ref not in materials_dict:
        return None
    if material_ref in cache:
        return cache[material_ref]
    entry = materials_dict[material_ref]
    mat = make_material(f"mat_{material_ref}", entry)
    cache[material_ref] = mat
    return mat


def create_node(node, parent_obj, materials_dict, material_cache, created):
    primitive = node.get("primitive", "group")
    transform = node.get("transform", {})
    position = transform.get("position", [0, 0, 0])
    rotation = transform.get("rotation", [0, 0, 0])
    scale = transform.get("scale", [1, 1, 1])
    obj = None

    if primitive == "box":
        size = node.get("size") or {"width": 1, "height": 1, "depth": 1}
        bpy.ops.mesh.primitive_cube_add(size=1)
        obj = bpy.context.active_object
        obj.scale = (size.get("width", 1), size.get("depth", 1), size.get("height", 1))
    elif primitive == "plane":
        size = node.get("size") or {"width": 1, "depth": 1}
        bpy.ops.mesh.primitive_plane_add(size=1)
        obj = bpy.context.active_object
        obj.scale = (size.get("width", 1), size.get("depth", 1), 1)
    else:
        obj = bpy.data.objects.new(node.get("label", node["id"]), None)
        bpy.context.collection.objects.link(obj)

    obj.name = node["id"]
    obj["domain_object_id"] = node["id"]
    obj["domain_label"] = node.get("label", "")
    # Blender is Z-up, our GeometrySpecification is Y-up (three.js convention,
    # matching every other real asset in this project) — swap Y/Z on the way
    # in; the glTF exporter's own Y-up conversion then undoes this correctly
    # on the way out, so the exported file is Y-up like everything else.
    obj.location = (position[0], position[2], position[1])
    obj.rotation_euler = (math.radians(rotation[0]), math.radians(rotation[2]), math.radians(rotation[1]))
    if primitive in ("box", "plane"):
        obj.scale = (obj.scale[0] * scale[0], obj.scale[1] * scale[2], obj.scale[2] * scale[1])

    if parent_obj is not None:
        obj.parent = parent_obj

    material_ref = node.get("materialRef")
    if material_ref and obj.type == "MESH":
        mat = resolve_material(materials_dict, material_ref, material_cache)
        if mat is not None:
            obj.data.materials.append(mat)

    created.append(node["id"])

    for child in node.get("children", []):
        create_node(child, obj, materials_dict, material_cache, created)

    return obj


def main():
    argv = sys.argv[sys.argv.index("--") + 1:]
    input_path, output_path = argv[0], argv[1]

    with open(input_path, "r", encoding="utf-8") as f:
        payload = json.load(f)

    geometry = payload["geometry"]
    materials_dict = payload.get("materials", {})

    bpy.ops.wm.read_factory_settings(use_empty=True)

    material_cache = {}
    created = []
    create_node(geometry["root"], None, materials_dict, material_cache, created)

    sun_data = bpy.data.lights.new(name="Sol", type="SUN")
    sun_data.energy = 2.0
    sun = bpy.data.objects.new("Sol", sun_data)
    sun.location = (6, 4, 10)
    bpy.context.collection.objects.link(sun)

    cam_data = bpy.data.cameras.new(name="CamaraPrincipal")
    cam = bpy.data.objects.new("CamaraPrincipal", cam_data)
    cam.location = (10, -10, 8)
    cam.rotation_euler = (math.radians(60), 0, math.radians(45))
    bpy.context.collection.objects.link(cam)

    bpy.ops.export_scene.gltf(
        filepath=output_path,
        export_format="GLB",
        export_yup=True,
        export_extras=True,
        export_apply=True,
        export_cameras=True,
        export_lights=True,
    )

    print(json.dumps({"status": "ok", "objectCount": len(created), "objectIds": created, "outputPath": output_path}))


main()
