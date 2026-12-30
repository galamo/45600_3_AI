"""Build blender/drone-studio.blend: lighting, sweep and camera around the drone.

Run from any folder, in a fresh background process:
  Blender --background --factory-startup --python-exit-code 1 \
    --python scripts/build_drone_studio.py -- [--no-tests] [--final]

Starts from a copy of blender/drone-model.blend each time, so the model file is never
written and nothing is duplicated. Edits made by hand in drone-studio.blend are replaced.
--no-tests skips the comparison stills. --final also renders one 1920x1080 still.
"""
import argparse
import hashlib
import json
import math
import subprocess
import sys
import time
from pathlib import Path

import bpy
import numpy as np
from bpy_extras.object_utils import world_to_camera_view
from mathutils import Vector

ROOT = Path(__file__).resolve().parents[1]
MODEL = ROOT / "blender" / "drone-model.blend"
OUTPUT = ROOT / "blender" / "drone-studio.blend"
STILLS = ROOT / "blender" / "studio-tests"

FLOOR_Z = -0.0345  # the drone's feet
PRESETS = {
    "preview": dict(engine="EEVEE", samples=32, size=(640, 360)),
    "final": dict(engine="CYCLES", samples=128, size=(1920, 1080)),
}
ROUGHNESS_VARIANTS = (0.25, 0.60)  # the model's own graphite is 0.42


def linear(hex_color):
    def channel(c):
        return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4
    return (*(channel((hex_color >> s & 255) / 255) for s in (16, 8, 0)), 1.0)


def fingerprint():
    """Names, parents, data and transforms of the exportable model."""
    rows = [(o.name, o.parent.name if o.parent else "", o.data.name if o.data else "",
             [round(v, 6) for row in o.matrix_world for v in row])
            for o in bpy.data.collections["Drone"].all_objects]
    return hashlib.sha256(json.dumps(sorted(rows)).encode()).hexdigest()


# ------------------------------------------------------------------- studio

def add(collection, name, data, location=(0, 0, 0)):
    obj = bpy.data.objects.new(name, data)
    obj.location = location
    collection.objects.link(obj)
    return obj


def track(obj, target):
    constraint = obj.constraints.new("TRACK_TO")
    constraint.target, constraint.track_axis, constraint.up_axis = target, "TRACK_NEGATIVE_Z", "UP_Y"


def make_sweep(collection):
    """Floor, quarter-circle curve and wall in one smooth sheet."""
    front, bend, radius, top, half = -1.6, 0.9, 0.6, 2.0, 2.5
    profile = [(front, 0), (bend, 0)]
    profile += [(bend + radius * math.sin(a), radius - radius * math.cos(a))
                for a in (math.pi / 2 * i / 32 for i in range(1, 33))]
    profile.append((bend + radius, top))
    verts = [(x, y, FLOOR_Z + z) for y, z in profile for x in (-half, half)]
    faces = [(2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2) for i in range(len(profile) - 1)]
    mesh = bpy.data.meshes.new("Sweep")
    mesh.from_pydata(verts, [], faces)
    mesh.shade_smooth()
    material = bpy.data.materials.new("SweepDark")
    if material.node_tree is None:
        material.use_nodes = True
    shader = next(n for n in material.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    shader.inputs["Base Color"].default_value = linear(0x3A3F47)
    shader.inputs["Roughness"].default_value = 0.75
    mesh.materials.append(material)
    return add(collection, "Sweep", mesh)


def make_studio():
    scene = bpy.context.scene
    if "Studio" in bpy.data.collections:
        raise RuntimeError("The model file already has a 'Studio' collection; rename it first")
    studio = bpy.data.collections.new("Studio")
    scene.collection.children.link(studio)
    make_sweep(studio)

    target = add(studio, "CameraTarget", None, (0, 0, -0.004))
    target.empty_display_size = 0.03
    data = bpy.data.cameras.new("StudioCamera")
    data.lens, data.clip_start, data.clip_end = 70, 0.01, 20
    azimuth, elevation, distance = math.radians(17), math.radians(21), 0.98
    camera = add(studio, "StudioCamera", data, (
        distance * math.cos(elevation) * math.sin(azimuth),
        -distance * math.cos(elevation) * math.cos(azimuth),
        distance * math.sin(elevation)))
    track(camera, target)
    scene.camera = camera

    # name: watts, width, height, color, position
    lights = {
        "KeySoft": (17, 0.9, 0.9, 0xFFF4E6, (-0.75, -0.55, 0.95)),
        "FillWeak": (2.2, 0.8, 0.8, 0xDCE8FF, (0.95, -0.7, 0.35)),
        "RimNarrow": (22, 0.9, 0.06, 0xDCEBFF, (0.25, 0.75, 0.55)),
    }
    for name, (watts, width, height, color, position) in lights.items():
        light = bpy.data.lights.new(name, "AREA")
        light.shape, light.size, light.size_y = "RECTANGLE", width, height
        light.energy, light.color = watts, linear(color)[:3]
        obj = add(studio, name, light, position)
        obj.visible_camera = False
        track(obj, target)

    world = bpy.data.worlds.new("StudioWorld")
    if world.node_tree is None:
        world.use_nodes = True
    background = next(n for n in world.node_tree.nodes if n.type == "BACKGROUND")
    background.inputs["Color"].default_value = linear(0x8A93A0)
    background.inputs["Strength"].default_value = 0.06
    scene.world = world

    scene.view_settings.view_transform = "AgX"
    scene.view_settings.look = "AgX - Medium High Contrast"
    scene.view_settings.exposure, scene.view_settings.gamma = 0, 1
    scene.render.image_settings.file_format = "PNG"
    # Lets EEVEE trace through the lens. Cycles ignores it; geometry is untouched.
    bpy.data.materials["LensGlass"].use_raytrace_refraction = True


def engine_id(kind):
    """The identifier this Blender version really uses."""
    scene = bpy.context.scene
    for name in (("BLENDER_EEVEE", "BLENDER_EEVEE_NEXT") if kind == "EEVEE" else ("CYCLES",)):
        try:
            scene.render.engine = name
            return name
        except TypeError:
            continue
    raise RuntimeError(f"No {kind} engine in this Blender")


def apply_preset(name, size=None, samples=None):
    scene, preset = bpy.context.scene, PRESETS[name]
    identifier = engine_id(preset["engine"])
    count = samples or preset["samples"]
    if identifier == "CYCLES":
        scene.cycles.samples, scene.cycles.seed = count, 0
        scene.cycles.use_adaptive_sampling = True
        scene.cycles.adaptive_threshold = 0.01
        scene.cycles.use_denoising = True
    else:
        scene.eevee.taa_render_samples = count
        scene.eevee.use_raytracing = True
    scene.render.resolution_x, scene.render.resolution_y = size or preset["size"]
    scene.render.resolution_percentage = 100
    return identifier


# -------------------------------------------------------------- measurements

def render(path):
    bpy.context.scene.render.filepath = str(path)
    start = time.perf_counter()
    bpy.ops.render.render(write_still=True)
    return round(time.perf_counter() - start, 2)


def pixels(path):
    image = bpy.data.images.load(str(path), check_existing=False)
    width, height = image.size
    data = np.empty(width * height * 4, np.float32)
    image.pixels.foreach_get(data)
    bpy.data.images.remove(image)
    return data.reshape(height, width, 4)  # display values, bottom row first


def box_mean(a, r=1):
    shifts = range(-r, r + 1)
    return sum(np.roll(a, (y, x), (0, 1)) for y in shifts for x in shifts) / (2 * r + 1) ** 2


def model_mask():
    """Alpha of the drone alone, at the test size."""
    scene = bpy.context.scene
    apply_preset("final", (640, 360), 16)
    sweep = bpy.data.objects["Sweep"]
    sweep.hide_render, scene.render.film_transparent = True, True
    mode, scene.render.image_settings.color_mode = scene.render.image_settings.color_mode, "RGBA"
    path = Path(bpy.app.tempdir) / "mask.png"
    render(path)
    sweep.hide_render, scene.render.film_transparent = False, False
    scene.render.image_settings.color_mode = mode
    return pixels(path)[..., 3] > 0.5


def lens_pixels(shape):
    """Pixels where the camera sees the lens optics first, split into iris and pupil."""
    scene, depsgraph = bpy.context.scene, bpy.context.evaluated_depsgraph_get()
    camera, lens = scene.camera, bpy.data.objects["Lens"]
    height, width = shape
    regions, seen, total = {"iris": set(), "pupil": set()}, 0, 0
    origin = camera.matrix_world.translation
    for ring in range(1, 13):
        for step in range(48):
            radius, angle = 0.0122 * ring / 12, math.tau * step / 48
            point = lens.matrix_world @ Vector((radius * math.cos(angle), radius * math.sin(angle), 0.0045))
            total += 1
            hit = scene.ray_cast(depsgraph, origin, (point - origin).normalized())
            if not (hit[0] and hit[4].name in ("LensGlass", "LensIris", "LensPupil")):
                continue
            seen += 1
            uv = world_to_camera_view(scene, camera, point)
            pixel = (int(uv.y * height), int(uv.x * width))
            if radius < 0.0045:
                regions["pupil"].add(pixel)
            elif 0.0068 < radius < 0.0112:
                regions["iris"].add(pixel)
    return {k: tuple(np.array(sorted(v)).T) for k, v in regions.items()}, seen / total


def measure(path, mask, lens):
    rgb = pixels(path)[..., :3]
    luma = rgb @ np.array([0.2126, 0.7152, 0.0722], np.float32)
    grown, shrunk = box_mean(mask.astype(np.float32)) > 0.01, box_mean(mask.astype(np.float32)) > 0.99
    inner, outer = mask & ~shrunk, grown & ~mask
    near_out = box_mean(np.where(outer, luma, 0), 2) / np.maximum(box_mean(outer.astype(np.float32), 2), 1e-6)
    contrast = np.abs(luma - near_out)[inner]
    # Shadow on the floor: darkest fifth of the sweep in the lower half of the picture.
    floor = ~(box_mean(mask.astype(np.float32), 3) > 0)
    floor[luma.shape[0] // 2:] = False
    shadow = floor & (luma <= np.quantile(luma[floor], 0.2))
    grain = (luma - box_mean(luma))[shadow]
    iris, pupil = rgb[lens["iris"]].mean(0), rgb[lens["pupil"]].mean(0)
    return {
        "clipped_white_pct": round(100 * float((rgb.min(-1) >= 0.996).mean()), 3),
        "any_channel_clipped_pct": round(100 * float((rgb.max(-1) >= 0.996).mean()), 3),
        "outline_visible_pct": round(100 * float((contrast > 0.03).mean()), 1),
        "outline_median_contrast": round(float(np.median(contrast)), 3),
        "shadow_grain_8bit": round(float(grain.std() * 255), 2),
        "iris_rgb": [round(float(v) * 255) for v in iris],
        "pupil_rgb": [round(float(v) * 255) for v in pupil],
    }


def run_tests():
    STILLS.mkdir(parents=True, exist_ok=True)
    size = (640, 360)
    mask = model_mask()
    lens, visible = lens_pixels(mask.shape)
    report = {"lens_unobstructed_pct": round(100 * visible, 1), "exposure": bpy.context.scene.view_settings.exposure,
              "cycles_device": bpy.context.scene.cycles.device, "stills": {}}

    def shot(name, preset, samples=None):
        identifier = apply_preset(preset, size, samples)
        path = STILLS / f"{name}.png"
        seconds = render(path)
        report["stills"][name] = {"engine": identifier, "seconds": seconds, **measure(path, mask, lens)}

    roughness = next(n for n in bpy.data.materials["Graphite"].node_tree.nodes
                     if n.type == "BSDF_PRINCIPLED").inputs["Roughness"]
    original = roughness.default_value
    for value in ROUGHNESS_VARIANTS:
        roughness.default_value = value
        shot(f"roughness-{value:.2f}", "final")
    roughness.default_value = original
    shot("engine-cycles", "final")
    shot("engine-eevee", "preview")  # first EEVEE render also compiles shaders
    report["stills"]["engine-eevee"]["seconds_first_run"] = report["stills"]["engine-eevee"]["seconds"]
    report["stills"]["engine-eevee"]["seconds"] = render(STILLS / "engine-eevee.png")
    return report


def main():
    if not bpy.app.background:
        raise SystemExit("Run this with --background: it opens and saves its own file.")
    parser = argparse.ArgumentParser()
    parser.add_argument("--no-tests", action="store_true")
    parser.add_argument("--final", action="store_true")
    options = parser.parse_args(sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else [])

    if not MODEL.exists():
        subprocess.run([bpy.app.binary_path, "--background", "--factory-startup", "--python-exit-code", "1",
                        "--python", str(ROOT / "scripts" / "build_drone_model.py"), "--", "--no-previews"], check=True)
    source_hash = hashlib.sha256(MODEL.read_bytes()).hexdigest()
    bpy.ops.wm.open_mainfile(filepath=str(MODEL))
    before = fingerprint()
    make_studio()
    apply_preset("preview")
    bpy.context.view_layer.update()

    drone = set(bpy.data.collections["Drone"].all_objects)
    studio = set(bpy.data.collections["Studio"].all_objects)
    checks = {
        "model_unchanged": fingerprint() == before,
        "studio_separate": not drone & studio and not any(o.parent in drone for o in studio),
        "feet_on_floor": abs(min((o.matrix_world @ Vector(c)).z for o in drone if o.name.startswith("Foot_")
                                 for c in o.bound_box) - FLOOR_Z) < 5e-4,
    }
    corners = [world_to_camera_view(bpy.context.scene, bpy.context.scene.camera, o.matrix_world @ Vector(c))
               for o in drone if o.type != "EMPTY" for c in o.bound_box]
    checks["drone_in_frame"] = all(0.03 < p.x < 0.97 and 0.03 < p.y < 0.97 for p in corners)
    if not all(checks.values()):
        raise SystemExit(f"Checks failed, nothing saved: {checks}")
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.wm.save_as_mainfile(filepath=str(OUTPUT))

    report = {"blender": bpy.app.version_string, "presets": PRESETS, "checks": checks}
    if not options.no_tests:
        report.update(run_tests())
    if options.final:
        STILLS.mkdir(parents=True, exist_ok=True)
        apply_preset("final")
        report["final_seconds"] = render(STILLS / "final-1920x1080.png")
    checks["model_file_untouched"] = hashlib.sha256(MODEL.read_bytes()).hexdigest() == source_hash
    print("STUDIO_REPORT", json.dumps(report, indent=1))
    if not all(checks.values()):
        raise SystemExit(1)


main()
