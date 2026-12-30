"""Build blender/drone-shot.blend: a four-second shot of the drone, 120 frames at 30 fps.

Run from any folder, in a fresh background process:
  Blender --background --factory-startup --python-exit-code 1 \
    --python scripts/build_drone_shot.py -- [--render proofs|motions|preview|flicker] [--frames 1-60]

Without --render it builds the shot from blender/drone-studio.blend, measures it and saves.
With --render it opens the saved shot and only writes pictures to blender/shot-proofs:
  proofs    frames 1, 31, 91 and 120 at 640x360
  motions   object motion alone and camera motion alone, for comparison
  preview   small frames at 320x180; use --frames to split the work over processes
  flicker   checks the brightness of the finished preview frames

Time is (frame - 1) / 30, so frame 1 is 0 s, 31 is 1 s and 91 is 3 s. Frame 120 starts at
3.967 s and stays on screen until 4 s. Frame 121 holds end keys and is never rendered.
"""
import argparse
import json
import math
import sys
from pathlib import Path

import bpy
import numpy as np
from bpy_extras.anim_utils import action_get_channelbag_for_slot
from bpy_extras.object_utils import world_to_camera_view
from mathutils import Vector
from mathutils.bvhtree import BVHTree

ROOT = Path(__file__).resolve().parents[1]
STUDIO = ROOT / "blender" / "drone-studio.blend"
OUTPUT = ROOT / "blender" / "drone-shot.blend"
PROOFS = ROOT / "blender" / "shot-proofs"

FPS, FIRST, LAST, LOOP_KEY = 30, 1, 120, 121
TURNS_PER_SECOND = 2
HOVER_HEIGHT = 0.012  # same hover as web-basic/src/motion.ts: up and down once in 4 s
ROTORS = ("FL", "FR", "RL", "RR")
FLOOR_Z = -0.0345


def seconds(frame):
    return (frame - 1) / FPS


def orbit(azimuth, elevation, distance, target):
    """Camera position around a target. Azimuth 0 is straight in front of the lens (-Y)."""
    a, e = math.radians(azimuth), math.radians(elevation)
    return Vector(target) + distance * Vector((math.cos(e) * math.sin(a), -math.cos(e) * math.cos(a), math.sin(e)))


# ---------------------------------------------------------------- animation

def animate(owner, path, keys, action, interpolation="BEZIER", index=-1):
    """Key owner.path at {frame: value}. BEZIER keys are flat, so every move eases in and out."""
    data = owner.animation_data or owner.animation_data_create()
    data.action = action
    for frame, value in keys.items():
        if index >= 0:
            getattr(owner, path)[index] = value
        else:
            setattr(owner, path, value)
        owner.keyframe_insert(path, index=index, frame=frame)
    for curve in action_get_channelbag_for_slot(action, data.action_slot).fcurves:
        if curve.data_path != path or (index >= 0 and curve.array_index != index):
            continue
        for key in curve.keyframe_points:
            key.interpolation = interpolation
            key.handle_left_type = key.handle_right_type = "AUTO_CLAMPED"
        curve.update()


def build():
    bpy.ops.wm.open_mainfile(filepath=str(STUDIO))
    scene, objects = bpy.context.scene, bpy.data.objects
    if any(o.animation_data and o.animation_data.action for o in objects):
        raise SystemExit("drone-studio.blend already contains animation; expected a still studio")
    scene.render.fps, scene.render.fps_base = FPS, 1
    scene.frame_start, scene.frame_end = FIRST, LAST

    # Object motion. One action holds the whole drone, so it can export as one clip.
    drone = bpy.data.actions.new("DroneShot")
    animate(objects["DroneRoot"], "location", {1: 0.0, 61: HOVER_HEIGHT, LOOP_KEY: 0.0}, drone, index=2)
    for rid in ROTORS:
        pivot = objects[f"Rotor_{rid}"]
        # Unwrapped: the angle keeps growing (8 full turns), it never jumps back to 0.
        total = pivot["spin"] * math.tau * TURNS_PER_SECOND * seconds(LOOP_KEY)
        animate(pivot, "rotation_euler", {1: 0.0, LOOP_KEY: total}, drone, "LINEAR", index=2)

    # Camera motion. The camera always tracks CameraTarget, so only two points are animated.
    camera, target = objects["StudioCamera"], objects["CameraTarget"]
    end_position, end_target = camera.location.copy(), target.location.copy()  # phase 10 composition
    wide = (0, 0, 0.03)
    camera_action = bpy.data.actions.new("CameraShot")
    animate(camera, "location", {
        1: orbit(-34, 3, 1.75, wide), 31: orbit(-24, 3.5, 1.5, wide),
        91: Vector((0.03, -0.31, 0.055)), LAST: end_position}, camera_action)
    animate(target, "location", {1: wide, 31: wide, 91: (0, -0.065, 0.011), LAST: end_target}, camera_action)

    # Light. The silhouette comes from a bright backdrop behind an unlit drone.
    lights = bpy.data.actions.new("LightShot")
    data = bpy.data.lights.new("SilhouetteGlow", "AREA")
    data.shape, data.size, data.size_y, data.color = "RECTANGLE", 2.4, 0.5, (0.75, 0.86, 1.0)
    glow = objects.new("SilhouetteGlow", data)
    glow.location = (0, 0.55, 0.75)
    glow.rotation_euler = (Vector((0, 1.5, 0.25)) - glow.location).to_track_quat("-Z", "Y").to_euler()
    glow.visible_camera = False
    bpy.data.collections["Studio"].objects.link(glow)
    animate(data, "energy", {1: 48.0, 31: 48.0, 80: 0.0}, lights)
    for name, start in (("KeySoft", 0.0), ("FillWeak", 0.0), ("RimNarrow", 0.35)):
        light = objects[name].data
        full = light.energy
        animate(light, "energy", {1: full * start, 31: full * start, 80: full}, lights)
    background = next(n for n in scene.world.node_tree.nodes if n.type == "BACKGROUND")
    socket = background.inputs["Strength"]
    full = socket.default_value
    tree = scene.world.node_tree
    tree.animation_data_create().action = lights
    for frame, value in {1: full * 0.1, 31: full * 0.1, 80: full}.items():
        socket.default_value = value
        socket.keyframe_insert("default_value", frame=frame)

    # The status strip lights up during the push (1.33 s to 2.67 s).
    tree = bpy.data.materials["StatusCyan"].node_tree
    socket = next(n for n in tree.nodes if n.type == "BSDF_PRINCIPLED").inputs["Emission Strength"]
    full = socket.default_value
    tree.animation_data_create().action = bpy.data.actions.new("StripShot")
    for frame, value in {1: 0.0, 41: 0.0, 81: full}.items():
        socket.default_value = value
        socket.keyframe_insert("default_value", frame=frame)
    scene.frame_set(FIRST)


# -------------------------------------------------------------------- checks

def measure():
    scene, objects = bpy.context.scene, bpy.data.objects
    root, camera = objects["DroneRoot"], objects["StudioCamera"]
    parts = [o for o in bpy.data.collections["Drone"].all_objects if o.type != "EMPTY"]
    home = {rid: objects[f"Rotor_{rid}"].location.copy() for rid in ROTORS}
    drift = roll = spin_error = aim_error = 0.0
    nearest, lowest_camera, rows, framed = 1e9, 1e9, {}, {}
    previous = None
    top_camera_speed = 0.0
    for frame in range(FIRST, LAST + 1):
        scene.frame_set(frame)
        depsgraph = bpy.context.evaluated_depsgraph_get()
        eye, view = camera.matrix_world.translation.copy(), camera.matrix_world.to_3x3()
        roll = max(roll, abs(math.degrees(math.asin(view.col[0].z))))
        look = (objects["CameraTarget"].matrix_world.translation - eye).normalized()
        aim_error = max(aim_error, math.degrees(look.angle(-view.col[2])))
        lowest_camera = min(lowest_camera, eye.z - FLOOR_Z)
        if previous:
            top_camera_speed = max(top_camera_speed, (eye - previous).length * FPS)
        previous = eye
        inverse = root.matrix_world.inverted()
        for rid in ROTORS:
            pivot = objects[f"Rotor_{rid}"]
            drift = max(drift, ((inverse @ pivot.matrix_world).translation - home[rid]).length)
            wanted = pivot["spin"] * math.tau * TURNS_PER_SECOND * seconds(frame)
            spin_error = max(spin_error, abs(pivot.rotation_euler.z - wanted))
        for part in parts:  # exact distance to every surface; 120 frames stay affordable
            tree = measure.trees.get(part.name) or measure.trees.setdefault(
                part.name, BVHTree.FromObject(part, depsgraph))
            found = tree.find_nearest(part.matrix_world.inverted() @ eye)
            nearest = min(nearest, found[3])
        if frame in (1, 31, 91, 120):
            corners = [world_to_camera_view(scene, camera, p.matrix_world @ Vector(c)) for p in parts for c in p.bound_box]
            framed[frame] = [round(min(c.x for c in corners), 2), round(max(c.x for c in corners), 2),
                             round(min(c.y for c in corners), 2), round(max(c.y for c in corners), 2)]
            lens = world_to_camera_view(scene, camera, objects["LensIris"].matrix_world.translation)
            rows[frame] = {
                "seconds": round(seconds(frame), 3), "camera_m": [round(v, 3) for v in eye],
                "camera_to_lens_m": round(lens.z, 3), "lens_in_frame": [round(lens.x, 2), round(lens.y, 2)],
                "drone_z_mm": round(root.location.z * 1000, 2),
                "rotor_FL_deg": round(math.degrees(objects["Rotor_FL"].rotation_euler.z), 1)}
    scene.frame_set(FIRST)
    whole = lambda f: framed[f][0] > 0 and framed[f][1] < 1 and framed[f][2] > 0 and framed[f][3] < 1
    checks = {
        "120_frames_at_30fps": (scene.frame_start, scene.frame_end, scene.render.fps) == (1, 120, 30),
        "pivots_do_not_drift": drift < 1e-6,
        "spin_is_linear": spin_error < 1e-4,
        "camera_does_not_roll": roll < 0.01,
        "camera_aims_at_target": aim_error < 0.01,
        "nothing_clips_near_plane": nearest > camera.data.clip_start * 2,
        "camera_above_floor": lowest_camera > 0.02,
        "whole_drone_at_1_31_120": all(whole(f) for f in (1, 31, 120)),
        "lens_centered_at_91": all(0.35 < v < 0.65 for v in rows[91]["lens_in_frame"]),
    }
    print("SHOT_REPORT", json.dumps({
        "blender": bpy.app.version_string, "beats": rows, "pivot_drift_m": drift, "max_roll_deg": round(roll, 5),
        "max_spin_error_rad": spin_error, "closest_surface_m": round(nearest, 4),
        "top_camera_speed_m_s": round(top_camera_speed, 2), "checks": checks}, indent=1))
    return all(checks.values())


measure.trees = {}


# ------------------------------------------------------------------ pictures

def still(path, size, samples=32):
    scene = bpy.context.scene
    scene.render.resolution_x, scene.render.resolution_y = size
    scene.eevee.taa_render_samples = samples
    scene.render.filepath = str(path)
    bpy.ops.render.render(write_still=True)


def render(kind, first=FIRST, last=LAST):
    bpy.ops.wm.open_mainfile(filepath=str(OUTPUT))  # never saved from here on
    scene, objects = bpy.context.scene, bpy.data.objects
    PROOFS.mkdir(parents=True, exist_ok=True)
    if kind == "proofs":
        for frame in (1, 31, 91, 120):
            scene.frame_set(frame)
            still(PROOFS / f"frame-{frame:04d}.png", (640, 360))
    elif kind == "motions":
        # Full light for both rows, so motion is the only difference.
        for owner in [*bpy.data.lights, scene.world.node_tree, bpy.data.materials["StatusCyan"].node_tree]:
            if owner.animation_data:
                scene.frame_set(LAST)
                owner.animation_data.action = None
        camera_owners = [objects["StudioCamera"], objects["CameraTarget"]]
        drone_owners = [objects["DroneRoot"], *(objects[f"Rotor_{r}"] for r in ROTORS)]
        saved = {o: (o.animation_data.action, o.animation_data.action_slot) for o in camera_owners + drone_owners}
        for name, frozen, hold, frames in (("object-only", camera_owners, LAST, (1, 5, 61)),
                                           ("camera-only", drone_owners, FIRST, (31, 61, 91))):
            scene.frame_set(hold)
            for owner in frozen:
                owner.animation_data.action = None  # keeps the values of the held frame
            for frame in frames:
                scene.frame_set(frame)
                still(PROOFS / f"{name}-{frame:04d}.png", (480, 270))
            for owner in frozen:
                owner.animation_data.action, owner.animation_data.action_slot = saved[owner]
    elif kind == "preview":
        for frame in range(first, last + 1):
            scene.frame_set(frame)
            still(PROOFS / "preview" / f"{frame:04d}.png", (320, 180), 16)
    else:
        check_flicker()


def check_flicker():
    means = []
    for frame in range(FIRST, LAST + 1):
        image = bpy.data.images.load(str(PROOFS / "preview" / f"{frame:04d}.png"), check_existing=False)
        data = np.empty(len(image.pixels), np.float32)
        image.pixels.foreach_get(data)
        bpy.data.images.remove(image)
        means.append(float(data.reshape(-1, 4)[:, :3].mean()))
    # Smooth moves change brightness steadily. Flicker shows as a jump against both neighbors.
    bends = np.abs(np.array(means[1:-1]) - (np.array(means[:-2]) + np.array(means[2:])) / 2)
    print("FLICKER_REPORT", json.dumps({"largest_jump_8bit": round(float(bends.max() * 255), 3),
                                        "at_frame": int(bends.argmax()) + 2,
                                        "brightness_8bit": [round(m * 255) for m in means[::10]]}))


def main():
    if not bpy.app.background:
        raise SystemExit("Run this with --background: it opens and saves its own file.")
    parser = argparse.ArgumentParser()
    parser.add_argument("--render", choices=("proofs", "motions", "preview", "flicker"))
    parser.add_argument("--frames", default=f"{FIRST}-{LAST}")
    options = parser.parse_args(sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else [])
    if options.render:
        return render(options.render, *map(int, options.frames.split("-")))
    build()
    if not measure():
        raise SystemExit("Checks failed: nothing was saved")
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.wm.save_as_mainfile(filepath=str(OUTPUT))


main()
