"""Replaces fused rotors with procedural blades on named pivots. Runs in Blender, without a window.

npm run repair -- input.glb output.glb [--turn 90] [--hub 0.094] [--inner 0.061] [--cut 0.0193] [--rotor 0.0233] [--no-cut]

--turn   degrees around the up axis that bring the lens to the front (see "Best match" in npm run inspect)
--hub    distance from the center to each hub, on both axes, in meters at the final 0.32 m size
--inner  free radius inside a guard
--cut    height above the middle of the model's bounding box where the old blades start. Everything above it, inside a guard, is removed.
--rotor  height of the new blades above the middle of the bounding box
--no-cut the body has no blades: delete nothing, only add the rotors

The defaults fit the phase 03 drone. Measure your own model in Blender and change them.
glTF is Y-up and Blender is Z-up: glTF (x, y, z) is Blender (x, -z, y). The lens faces -Y here.
"""
import argparse
import math
import sys

import bmesh
import bpy
from mathutils import Matrix, Vector

SPAN = 0.32
# name: (x, y) side in Blender, and spin direction
ROTORS = {"Rotor_FL": (1, -1, 1), "Rotor_FR": (-1, -1, -1), "Rotor_RL": (1, 1, -1), "Rotor_RR": (-1, 1, 1)}


def arguments():
    parser = argparse.ArgumentParser(prog="replace_rotors")
    parser.add_argument("input")
    parser.add_argument("output")
    for name, default in (("turn", 0.0), ("hub", 0.094), ("inner", 0.061), ("cut", 0.0193), ("rotor", 0.0233)):
        parser.add_argument(f"--{name}", type=float, default=default)
    parser.add_argument("--no-cut", action="store_true")
    return parser.parse_args(sys.argv[sys.argv.index("--") + 1:])


def bounds(objects):
    points = [o.matrix_world @ v.co for o in objects for v in o.data.vertices]
    return (Vector(min(p[i] for p in points) for i in range(3)), Vector(max(p[i] for p in points) for i in range(3)))


def material(name, color):
    result = bpy.data.materials.new(name)
    result.use_nodes = True
    shader = next(n for n in result.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    shader.inputs["Base Color"].default_value = (*color, 1)
    shader.inputs["Roughness"].default_value = 0.5
    return result


def new_object(name, mesh, parent, mat):
    mesh.materials.append(mat)
    result = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(result)
    result.parent = parent
    return result


def blade_mesh(name, start, end):
    """A flat, tapered blade along +X."""
    data = bmesh.new()
    bmesh.ops.create_cube(data, size=1)
    for v in data.verts:
        tip = v.co.x > 0
        v.co = Vector((end if tip else start, v.co.y * (0.008 if tip else 0.011), v.co.z * 0.0014))
    mesh = bpy.data.meshes.new(name)
    data.to_mesh(mesh)
    data.free()
    return mesh


args = arguments()
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=args.input)

# 1. Turn, scale to 0.32 m, center. Bake it into the vertices so that every node starts clean.
body = [o for o in bpy.context.scene.objects if o.type == "MESH"]
if not body:
    raise SystemExit("The file has no mesh.")
turn = Matrix.Rotation(math.radians(args.turn), 4, "Z")
for o in body:
    if o.data.users > 1:
        o.data = o.data.copy()
    world = o.matrix_world.copy()
    o.parent = None
    o.data.transform(turn @ world)
    o.matrix_world = Matrix()
for o in [o for o in bpy.context.scene.objects if o.type != "MESH"]:
    bpy.data.objects.remove(o)
low, high = bounds(body)
size = high - low
fit = Matrix.Scale(SPAN / max(size.x, size.y), 4) @ Matrix.Translation(-(low + high) / 2)
for o in body:
    o.data.transform(fit)

# 2. Delete the old blades: faces above the cut that lie inside a guard.
removed = {name: 0 for name in ROTORS}
for o in [] if args.no_cut else body:
    data = bmesh.new()
    data.from_mesh(o.data)
    doomed = []
    for face in data.faces:
        c = face.calc_center_median()
        for name, (x, y, _) in ROTORS.items():
            if c.z > args.cut and math.hypot(c.x - x * args.hub, c.y - y * args.hub) < args.inner * 0.97:
                doomed.append(face)
                removed[name] += 1
    bmesh.ops.delete(data, geom=doomed, context="FACES")
    data.to_mesh(o.data)
    data.free()
print("Removed faces:", removed)
if not args.no_cut and not all(removed.values()):
    raise SystemExit("Found no old blades at one or more hubs. Check --turn, --hub, --inner and --cut, or use --no-cut for a body without blades.")

# 3. Build the hierarchy from the brief: DroneRoot > Body, and DroneRoot > Rotor_* > blades.
root = bpy.data.objects.new("DroneRoot", None)
bpy.context.scene.collection.objects.link(root)
for i, o in enumerate(body):
    o.name = "Body" if i == 0 else f"Body_{i + 1}"
    o.parent = root

dark, amber, pale = material("Blade", (0.02, 0.022, 0.026)), material("BladeAmber", (1, 0.25, 0)), material("BladePale", (0.8, 0.82, 0.85))
reach = args.inner * 0.885
for name, (x, y, spin) in ROTORS.items():
    pivot = bpy.data.objects.new(name, None)
    bpy.context.scene.collection.objects.link(pivot)
    pivot.parent = root
    pivot.location = (x * args.hub, y * args.hub, args.rotor)

    hub = bmesh.new()
    bmesh.ops.create_cone(hub, cap_ends=True, segments=32, radius1=0.0075, radius2=0.0055, depth=0.009)
    hub_mesh = bpy.data.meshes.new(f"Hub_{name[-2:]}")
    hub.to_mesh(hub_mesh)
    hub.free()
    new_object(hub_mesh.name, hub_mesh, pivot, dark)

    for letter, yaw, tip in (("A", 0, amber), ("B", math.pi, pale)):
        for part, start, end, mat in (("Blade", 0.004, reach * 0.8, dark), ("BladeTip", reach * 0.8, reach, tip)):
            mesh = blade_mesh(f"{part}_{name[-2:]}_{letter}", start, end)
            mesh.transform(Matrix.Rotation(yaw, 4, "Z") @ Matrix.Rotation(spin * 0.2, 4, "X"))
            new_object(mesh.name, mesh, pivot, mat)

bpy.ops.export_scene.gltf(filepath=args.output, export_format="GLB", export_yup=True)
print("Saved", args.output)
