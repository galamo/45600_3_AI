"""Build blender/drone-model.blend: the graphite inspection drone.

Run from any folder, in a fresh background process:
  Blender --background --factory-startup --python-exit-code 1 \
    --python scripts/build_drone_model.py -- [--output FILE.blend] [--no-previews]

Meters, Z up, lens toward -Y. Left and right are the drone's own, so Rotor_FL is
at (+X, -Y). Dimensions match web-basic/src/drone.ts (Three x, y, z -> x, -z, y).

An existing output file is opened and only the objects this script made are
replaced. Everything else in the file is kept. Needs only Blender's own Python.
"""
import argparse
import json
import math
import sys
from pathlib import Path

import bpy
from mathutils import Vector
from mathutils.bvhtree import BVHTree

ROOT = Path(__file__).resolve().parents[1]
TAG = "drone_generated"
COLLECTION = "Drone"

SPAN = 0.32
GUARD_OUTER, GUARD_INNER, GUARD_HALF_HEIGHT = 0.066, 0.061, 0.0075
HUB = SPAN / 2 - GUARD_OUTER  # hub + guard reaches exactly SPAN / 2
GUARD_Z, ROTOR_Z, STRUT_Z = 0.018, 0.0205, 0.0125
BLADE_ROOT, BLADE_TIP, BLADE_THICKNESS, BLADE_PITCH = 0.004, 0.054, 0.0014, 0.2
# id: (x side, y side, spin). +1 is counterclockwise seen from above.
ROTORS = {"FL": (1, -1, 1), "FR": (-1, -1, -1), "RL": (1, 1, -1), "RR": (-1, 1, 1)}
CLEARANCE_ANGLES = range(0, 180, 15)  # two opposite blades repeat after 180 degrees


# ---------------------------------------------------------------- materials

def linear(hex_color):
    """sRGB hex (as used on the web) to the linear RGBA Blender expects."""
    def channel(c):
        return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4
    return (*(channel((hex_color >> s & 255) / 255) for s in (16, 8, 0)), 1.0)


def make_materials():
    specs = {
        "Graphite": dict(color=0x34383D, metallic=0.45, roughness=0.42),
        "Carbon": dict(color=0x15171A, metallic=0.2, roughness=0.55),
        "Metal": dict(color=0x9298A0, metallic=1.0, roughness=0.28),
        "Amber": dict(color=0xFF8A00, roughness=0.3, emission=(0xFF8A00, 0.3)),
        "LensGlass": dict(color=0xFFF0D8, roughness=0.03, transmission=1.0),
        "StatusCyan": dict(color=0x00A5C4, roughness=0.4, emission=(0x00C8EE, 2.0)),
        "BladeMark": dict(color=0xE9EBED, roughness=0.5),
    }
    result = {}
    for name, spec in specs.items():
        mat = bpy.data.materials.get(name)
        if mat and TAG not in mat:
            raise RuntimeError(f"Material '{name}' already exists and is not ours; rename it first")
        mat = mat or bpy.data.materials.new(name)
        mat[TAG] = True
        if mat.node_tree is None:
            mat.use_nodes = True
        nodes, links = mat.node_tree.nodes, mat.node_tree.links
        nodes.clear()
        shader = nodes.new("ShaderNodeBsdfPrincipled")
        output = nodes.new("ShaderNodeOutputMaterial")
        output.location.x = 300
        links.new(shader.outputs["BSDF"], output.inputs["Surface"])
        color = linear(spec["color"])
        shader.inputs["Base Color"].default_value = color
        shader.inputs["Metallic"].default_value = spec.get("metallic", 0.0)
        shader.inputs["Roughness"].default_value = spec["roughness"]
        shader.inputs["Transmission Weight"].default_value = spec.get("transmission", 0.0)
        if "emission" in spec:
            shader.inputs["Emission Color"].default_value = linear(spec["emission"][0])
            shader.inputs["Emission Strength"].default_value = spec["emission"][1]
        mat.diffuse_color = color  # solid viewport display
        result[name] = mat
    return result


# ----------------------------------------------------------------- geometry

def new_mesh(name, verts, faces):
    mesh = bpy.data.meshes.new(name)
    mesh[TAG] = True
    mesh.from_pydata(verts, [], faces)
    mesh.validate()
    mesh.shade_smooth()
    return mesh


def box_mesh(name, x, y, z):
    x, y, z = x / 2, y / 2, z / 2
    verts = [(sx * x, sy * y, sz * z) for sx in (-1, 1) for sy in (-1, 1) for sz in (-1, 1)]
    faces = [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)]
    return new_mesh(name, verts, faces)


def lathe_mesh(name, profile, steps=64, ring=False, sharp=None):
    """Turn (radius, z) points around Z. Counterclockwise profiles face outward."""
    verts, rows = [], []
    for r, z in profile:
        if r < 1e-9:
            rows.append([len(verts)] * steps)
            verts.append((0, 0, z))
        else:
            rows.append(list(range(len(verts), len(verts) + steps)))
            verts += [(r * math.cos(a), r * math.sin(a), z)
                      for a in (2 * math.pi * j / steps for j in range(steps))]
    faces = []
    for i in range(len(rows) if ring else len(rows) - 1):
        low, high = rows[i], rows[(i + 1) % len(rows)]
        for j in range(steps):
            k = (j + 1) % steps
            faces.append(tuple(dict.fromkeys((low[j], low[k], high[k], high[j]))))
    mesh = new_mesh(name, verts, faces)
    if sharp:
        mesh.set_sharp_from_angle(angle=math.radians(sharp))
    return mesh


def cylinder_mesh(name, bottom, top, height, steps=40):
    h = height / 2
    return lathe_mesh(name, [(0, -h), (bottom, -h), (top, h), (0, h)], steps)


def capsule_mesh(name, radius, length, steps=24, arc=8):
    quarter = [math.pi / 2 * i / arc for i in range(arc + 1)]
    low = [(radius * math.sin(a), -length / 2 - radius * math.cos(a)) for a in quarter]
    high = [(radius * math.cos(a), length / 2 + radius * math.sin(a)) for a in quarter]
    low[0], high[-1] = (0, low[0][1]), (0, high[-1][1])
    return lathe_mesh(name, low + high, steps)


def guard_mesh():
    half = (GUARD_OUTER - GUARD_INNER) / 2
    middle, wall = GUARD_INNER + half, GUARD_HALF_HEIGHT - half
    arcs = [(math.pi * i / 12, wall) for i in range(13)]
    arcs += [(math.pi + math.pi * i / 12, -wall) for i in range(13)]
    return lathe_mesh("GuardRing", [(middle + math.cos(a) * half, lift + math.sin(a) * half)
                                    for a, lift in arcs], 96, ring=True)


def blade_mesh(name, band):
    """Flat blade outline along +X. Faces inside `band` use material slot 1."""
    def half_width(x):
        t = (x - BLADE_ROOT) / (BLADE_TIP - BLADE_ROOT)
        swell = 0.0035 + 0.0035 * math.sin(math.pi * min(1, 0.15 + t * 0.75))
        return max(0.0007, swell * math.sqrt(max(0, 1 - max(0, (t - 0.86) / 0.14) ** 2)))
    stations = {BLADE_ROOT + (BLADE_TIP - BLADE_ROOT) * i / 40 for i in range(41)}
    # Swap the nearest station for each band edge, so no sliver faces appear.
    for edge in band:
        stations.discard(min(stations, key=lambda x: abs(x - edge)))
        stations.add(edge)
    xs = sorted(stations)
    verts = [(x, s * half_width(x), 0) for x in xs for s in (-1, 1)]
    faces = [(2 * i, 2 * i + 2, 2 * i + 3, 2 * i + 1) for i in range(len(xs) - 1)]
    mesh = new_mesh(name, verts, faces)
    for i, polygon in enumerate(mesh.polygons):
        polygon.material_index = int(band[0] <= (xs[i] + xs[i + 1]) / 2 <= band[1])
    return mesh


def strip_curve():
    w, front, back, r, z = 0.0246, -0.0406, 0.026, 0.009, 0.0222
    points = [(-w, back)]
    points += [(-w + r - r * math.cos(a), front + r - r * math.sin(a))
               for a in (math.pi / 2 * i / 12 for i in range(13))]
    points += [(-x, y) for x, y in reversed(points)]
    curve = bpy.data.curves.new("StatusStrip", "CURVE")
    curve[TAG] = True
    curve.dimensions = "3D"
    curve.bevel_depth, curve.bevel_resolution, curve.use_fill_caps = 0.0013, 3, True
    spline = curve.splines.new("POLY")
    spline.points.add(len(points) - 1)
    for point, (x, y) in zip(spline.points, points):
        point.co = (x, y, z, 1)
    spline.use_smooth = True
    return curve


# ----------------------------------------------------------------- assembly

def get_collection():
    scene = bpy.context.scene
    collection = bpy.data.collections.get(COLLECTION)
    if collection and TAG not in collection:
        raise RuntimeError(f"Collection '{COLLECTION}' already exists and is not ours; rename it first")
    if not collection:
        collection = bpy.data.collections.new(COLLECTION)
        collection[TAG] = True
        scene.collection.children.link(collection)
    return collection


def clear_generated():
    """Remove our old geometry. Empties stay, so anything parented to them survives."""
    for obj in [o for o in bpy.data.objects if TAG in o and o.type != "EMPTY"]:
        bpy.data.objects.remove(obj)
    for blocks in (bpy.data.meshes, bpy.data.curves):
        for block in [b for b in blocks if TAG in b and b.users == 0]:
            blocks.remove(block)


class Builder:
    def __init__(self, collection):
        self.collection = collection

    def place(self, obj, parent, location, rotation):
        obj[TAG] = True
        if obj.name not in self.collection.objects:
            self.collection.objects.link(obj)
        obj.parent = parent
        obj.matrix_parent_inverse.identity()
        obj.rotation_mode = "XYZ"
        obj.location, obj.rotation_euler, obj.scale = location, rotation, (1, 1, 1)
        return obj

    def check_name(self, name):
        if name in bpy.data.objects:
            raise RuntimeError(f"Object '{name}' already exists and is not ours; rename it first")

    def empty(self, name, parent=None, location=(0, 0, 0), rotation=(0, 0, 0), size=0.02):
        obj = bpy.data.objects.get(name)
        if not (obj and TAG in obj and obj.type == "EMPTY"):
            self.check_name(name)
            obj = bpy.data.objects.new(name, None)
        obj.empty_display_type, obj.empty_display_size = "ARROWS", size
        return self.place(obj, parent, location, rotation)

    def part(self, name, data, materials, parent, location=(0, 0, 0), rotation=(0, 0, 0), bevel=None):
        self.check_name(name)
        if not data.materials:
            for material in materials:
                data.materials.append(material)
        obj = self.place(bpy.data.objects.new(name, data), parent, location, rotation)
        if bevel:
            self.bevel(obj, *bevel)
        return obj

    @staticmethod
    def bevel(obj, width, segments):
        modifier = obj.modifiers.new("Bevel", "BEVEL")
        modifier.width, modifier.segments = width, segments
        modifier.limit_method, modifier.angle_limit = "ANGLE", math.radians(35)
        modifier.harden_normals = True

    def bar(self, name, mesh, material, parent, start, end):
        start, end = Vector(start), Vector(end)
        rotation = (end - start).to_track_quat("Z", "Y").to_euler()
        return self.part(name, mesh, [material], parent, (start + end) / 2, rotation)


def build():
    collection = get_collection()
    clear_generated()
    m = make_materials()
    b = Builder(collection)
    root = b.empty("DroneRoot", size=0.05)

    body = b.empty("Body", root)
    b.part("Shell", box_mesh("Shell", 0.072, 0.124, 0.044), [m["Graphite"]], body, bevel=(0.014, 8))
    b.part("Canopy", box_mesh("Canopy", 0.046, 0.078, 0.014), [m["Carbon"]], body, (0, 0, 0.022), bevel=(0.006, 6))
    b.part("BatteryHatch", box_mesh("BatteryHatch", 0.042, 0.072, 0.006), [m["Carbon"]], body,
           (0, 0.012, -0.022), bevel=(0.0025, 4))
    ring = cylinder_mesh("SensorRing", 0.006, 0.006, 0.004, 32)
    eye = cylinder_mesh("SensorEye", 0.0042, 0.0042, 0.005, 32)
    for side, x in (("L", 0.009), ("R", -0.009)):
        b.part(f"SensorRing_{side}", ring, [m["Metal"]], body, (x, -0.037, -0.0215), bevel=(0.0004, 2))
        b.part(f"SensorEye_{side}", eye, [m["Carbon"]], body, (x, -0.037, -0.0217), bevel=(0.0004, 2))
    strip = b.part("StatusStrip", strip_curve(), [m["StatusCyan"]], body)
    strip.modifiers.new("JoinCaps", "WELD").merge_threshold = 1e-6  # curve end caps start out separate

    # Local +Z of the lens points forward (-Y in the world).
    lens = b.empty("Lens", root, (0, -0.06, 0), (math.pi / 2, 0, 0))
    bezel = [(0.0125, -0.006), (0.0165, -0.006), (0.0165, 0.007), (0.0155, 0.0085),
             (0.0135, 0.0085), (0.0125, 0.0075)]
    b.part("LensBezel", lathe_mesh("LensBezel", bezel, ring=True), [m["Metal"]], lens, bevel=(0.0003, 2))
    b.part("LensIris", cylinder_mesh("LensIris", 0.0128, 0.0128, 0.002, 64), [m["Amber"]], lens, (0, 0, 0.003))
    b.part("LensPupil", cylinder_mesh("LensPupil", 0.0055, 0.0055, 0.001, 48), [m["Carbon"]], lens, (0, 0, 0.0043))
    for name in ("LensIris", "LensPupil"):
        bpy.data.objects[name].data.set_sharp_from_angle(angle=math.radians(35))
    r = 0.0126
    dome = [(0, 0)] + [(r * math.cos(a), 0.45 * r * math.sin(a)) for a in (math.pi / 2 * i / 16 for i in range(16))]
    dome.append((0, 0.45 * r))
    b.part("LensGlass", lathe_mesh("LensGlass", dome, sharp=50), [m["LensGlass"]], lens, (0, 0, 0.0055))

    # One mesh per part type, shared by all four corners.
    arm_length = math.hypot(HUB - 0.022, HUB - 0.044)
    arm = capsule_mesh("Arm", 0.0065, arm_length)
    motor = cylinder_mesh("Motor", 0.012, 0.0105, 0.026)
    guard = guard_mesh()
    foot = capsule_mesh("Foot", 0.0045, 0.021)
    strut = capsule_mesh("Strut", 0.0018, GUARD_INNER + 0.0005, 12, 5)
    cap = capsule_mesh("RotorCap", 0.005, 0.002, 32)
    blades = {"A": (0.0, blade_mesh("Blade_A", (0.043, BLADE_TIP)), m["Amber"]),
              "B": (math.pi, blade_mesh("Blade_B", (0.036, 0.04)), m["BladeMark"])}

    for rid, (sx, sy, spin) in ROTORS.items():
        hx, hy = sx * HUB, sy * HUB
        b.bar(f"Arm_{rid}", arm, m["Graphite"], root, (sx * 0.022, sy * 0.044, 0), (hx, hy, 0))
        b.part(f"Motor_{rid}", motor, [m["Graphite"]], root, (hx, hy, 0.0025), bevel=(0.0008, 3))
        b.part(f"Guard_{rid}", guard, [m["Graphite"]], root, (hx, hy, GUARD_Z))
        b.bar(f"Foot_{rid}", foot, m["Carbon"], root, (hx, hy, -0.009), (hx, hy, -0.03))
        for i in range(3):
            a = math.atan2(sy, sx) + i * math.tau / 3
            reach = GUARD_INNER + 0.0005
            b.bar(f"Strut_{rid}_{i + 1}", strut, m["Graphite"], root, (hx, hy, STRUT_Z),
                  (hx + reach * math.cos(a), hy + reach * math.sin(a), STRUT_Z))

        # Only the pivot turns, around its local Z. Guard, motor and struts stay on DroneRoot.
        pivot = b.empty(f"Rotor_{rid}", root, (hx, hy, ROTOR_Z))
        pivot["spin"] = spin
        b.part(f"RotorCap_{rid}", cap, [m["Metal"]], pivot)
        for letter, (yaw, mesh, mark) in blades.items():
            blade = b.part(f"Blade_{rid}_{letter}", mesh, [m["Carbon"], mark], pivot,
                           rotation=(spin * BLADE_PITCH, 0, yaw))  # raises the leading edge
            solid = blade.modifiers.new("Thickness", "SOLIDIFY")
            solid.thickness, solid.offset = BLADE_THICKNESS, 0
            b.bevel(blade, 0.0003, 2)
    return root


# ------------------------------------------------------------------- checks

def generated():
    return [o for o in bpy.data.objects if TAG in o]


def world_geometry(obj, depsgraph):
    """World vertices, faces, signed volume and open edge count after modifiers."""
    ev = obj.evaluated_get(depsgraph)
    mesh = ev.to_mesh()
    verts = [ev.matrix_world @ v.co for v in mesh.vertices]
    faces = [tuple(p.vertices) for p in mesh.polygons]
    ev.to_mesh_clear()
    volume, edges = 0.0, {}
    for face in faces:
        for i in range(1, len(face) - 1):
            volume += verts[face[0]].dot(verts[face[i]].cross(verts[face[i + 1]])) / 6
        for a, c in zip(face, face[1:] + face[:1]):
            edges[(a, c)] = edges.get((a, c), 0) + 1
    # On a closed, consistently wound surface every edge is used once in each direction.
    bad = sum(1 for (a, c), n in edges.items() if n != 1 or edges.get((c, a)) != 1)
    return verts, faces, volume, bad


def inspect():
    layer = bpy.context.view_layer
    layer.update()
    depsgraph = bpy.context.evaluated_depsgraph_get()
    parts = [o for o in generated() if o.type != "EMPTY"]
    geo = {o.name: world_geometry(o, depsgraph) for o in parts}
    points = [v for g in geo.values() for v in g[0]]
    low = [min(p[i] for p in points) for i in range(3)]
    high = [max(p[i] for p in points) for i in range(3)]

    # Blade clearance at several angles, against everything that stays still.
    moving = [n for n in geo if n.startswith(("Blade_", "RotorCap_"))]
    fixed = {n: BVHTree.FromPolygons(g[0], g[1]) for n, g in geo.items() if n not in moving}
    pivots = {rid: bpy.data.objects[f"Rotor_{rid}"] for rid in ROTORS}
    clearance, hits, pivot_drift = [], [], 0.0
    for degrees in CLEARANCE_ANGLES:
        for rid, pivot in pivots.items():
            pivot.rotation_euler.z = ROTORS[rid][2] * math.radians(degrees)
        layer.update()
        depsgraph = bpy.context.evaluated_depsgraph_get()
        best = {}
        for rid, pivot in pivots.items():
            home = Vector((ROTORS[rid][0] * HUB, ROTORS[rid][1] * HUB, ROTOR_Z))
            pivot_drift = max(pivot_drift, (pivot.matrix_world.translation - home).length)
            for letter in "AB":
                verts, faces, _, _ = world_geometry(bpy.data.objects[f"Blade_{rid}_{letter}"], depsgraph)
                tree = BVHTree.FromPolygons(verts, faces)
                for name, other in fixed.items():
                    if tree.overlap(other):
                        hits.append((degrees, rid, letter, name))
                    kind = name.split("_")[0]
                    near = min(other.find_nearest(v)[3] for v in verts)
                    best[kind] = min(best.get(kind, 1), near)
        clearance.append((degrees, {k: round(v * 1000, 2) for k, v in sorted(best.items(), key=lambda i: i[1])[:3]}))
    for pivot in pivots.values():
        pivot.rotation_euler.z = 0
    layer.update()

    size = [h - l for l, h in zip(low, high)]
    lens_front = min(v.y for v in geo["LensBezel"][0])
    shell_front = min(v.y for v in geo["Shell"][0])
    checks = {
        "span_is_0.32": all(abs(s - SPAN) < 5e-4 for s in size[:2]),
        "normals_outward": all(g[2] > 0 for g in geo.values()),
        "surfaces_closed": all(g[3] == 0 for g in geo.values()),
        "no_blade_contact": not hits,
        "pivots_do_not_drift": pivot_drift < 1e-6,
        "lens_faces_minus_y": lens_front < shell_front,
        "rotors_under_root": all(p.parent and p.parent.name == "DroneRoot" for p in pivots.values()),
        "guards_fixed": all(bpy.data.objects[f"Guard_{r}"].parent.name == "DroneRoot" for r in ROTORS),
    }
    report = {
        "blender": bpy.app.version_string,
        "objects": len(generated()),
        "meshes_shared": f"{len({o.data.name for o in parts})} datablocks for {len(parts)} parts",
        "triangles": sum(len(f) - 2 for g in geo.values() for f in g[1]),
        "bounds_min_m": [round(v, 5) for v in low],
        "bounds_max_m": [round(v, 5) for v in high],
        "size_m": [round(v, 5) for v in size],
        "closest_fixed_parts_mm_by_angle": dict(clearance),
        "contacts": hits[:10],
        "inward_or_open": [n for n, g in geo.items() if g[2] <= 0 or g[3]],
        "checks": checks,
    }
    print("DRONE_REPORT", json.dumps(report, indent=1))
    return all(checks.values())


# ----------------------------------------------------------------- previews

def render_previews(folder):
    """Render from a temporary scene, after saving, so none of it reaches the model file."""
    folder.mkdir(parents=True, exist_ok=True)
    scene = bpy.data.scenes.new("DronePreview")
    scene.collection.children.link(bpy.data.collections[COLLECTION])
    scene.world = bpy.data.worlds.new("DronePreview")
    if scene.world.node_tree is None:
        scene.world.use_nodes = True
    background = next(n for n in scene.world.node_tree.nodes if n.type == "BACKGROUND")
    background.inputs["Color"].default_value = linear(0xC3C6C9)
    background.inputs["Strength"].default_value = 0.8

    def aim(obj, position, target=(0, 0, 0)):
        obj.location = position
        obj.rotation_euler = (Vector(target) - Vector(position)).to_track_quat("-Z", "Y").to_euler()
        scene.collection.objects.link(obj)

    for name, energy, size, position in (("Key", 14, 0.5, (0.5, -0.7, 0.9)), ("Rim", 10, 0.3, (-0.6, 0.8, 0.5))):
        light = bpy.data.lights.new(name, "AREA")
        light.energy, light.size = energy, size
        aim(bpy.data.objects.new(name, light), position)

    camera_data = bpy.data.cameras.new("Preview")
    camera_data.clip_start, camera_data.clip_end = 0.01, 10
    camera = bpy.data.objects.new("Preview", camera_data)
    aim(camera, (0, -1, 0))
    scene.camera = camera
    scene.render.engine = "CYCLES"
    scene.cycles.samples, scene.cycles.use_denoising = 64, True
    scene.view_settings.view_transform = "Standard"
    scene.render.image_settings.file_format = "PNG"
    views = {
        "front": ("ORTHO", 0.36, (1280, 480), (0, -1, 0), (0, 0, 0)),
        "top": ("ORTHO", 0.36, (1080, 1080), (0, 0, 1), (0, 0, 0)),
        "three-quarter": ("PERSP", None, (1280, 800), (0.33, -0.62, 0.36), (0, 0, -0.005)),
    }
    for view, (kind, scale, (width, height), position, target) in views.items():
        camera_data.type = kind
        if scale:
            camera_data.ortho_scale = scale
        camera.location = position
        camera.rotation_euler = (Vector(target) - Vector(position)).to_track_quat("-Z", "Y").to_euler()
        scene.render.resolution_x, scene.render.resolution_y = width, height
        scene.render.filepath = str(folder / f"drone-{view}.png")
        bpy.ops.render.render(write_still=True, scene=scene.name)


def main():
    if not bpy.app.background:
        raise SystemExit("Run this with --background: it opens and saves its own file.")
    args = argparse.ArgumentParser()
    args.add_argument("--output", type=Path, default=ROOT / "blender" / "drone-model.blend")
    args.add_argument("--no-previews", action="store_true")
    options = args.parse_args(sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else [])
    output = options.output.resolve()

    if output.exists():
        bpy.ops.wm.open_mainfile(filepath=str(output))
    else:
        bpy.ops.wm.read_homefile(use_factory_startup=True, use_empty=True)
        units = bpy.context.scene.unit_settings
        units.system, units.scale_length, units.length_unit = "METRIC", 1, "METERS"

    build()
    if not inspect():
        raise SystemExit("Checks failed: nothing was saved")
    output.parent.mkdir(parents=True, exist_ok=True)
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.wm.save_as_mainfile(filepath=str(output), relative_remap=True)
    if not options.no_previews:
        render_previews(output.parent / "previews")


main()
