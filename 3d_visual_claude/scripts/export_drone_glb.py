"""Export assets/drone-blender.glb from blender/drone-shot.blend, then check the result.

Run from any folder, in a fresh background process:
  Blender --background --factory-startup --python-exit-code 1 --python scripts/export_drone_glb.py

The work happens on a temporary copy, so drone-shot.blend is never written. Only DroneRoot and
its descendants are exported. The file is then imported into an empty scene and compared with
the source at several times.
"""
import hashlib
import json
import math
import struct
import subprocess
import tempfile
from pathlib import Path

import bpy
from mathutils import Vector

ROOT = Path(__file__).resolve().parents[1]
SHOT = ROOT / "blender" / "drone-shot.blend"
OUTPUT = ROOT / "assets" / "drone-blender.glb"
FPS, FIRST, LOOP_KEY = 30, 1, 121
ROTORS = ("FL", "FR", "RL", "RR")
# Quarter turns catch a wrong direction. 1/60 s falls between two samples.
TIMES = (0, 1 / 60, 0.125, 0.25, 1, 2, 2.625, 3.5, 119 / 30, 4)
COMPARED = ("DroneRoot", "Body", "Lens", *(f"{kind}_{r}" for kind in ("Rotor", "Guard") for r in ROTORS))


def snapshot(start_frame):
    """World matrices, exact bounds and lens direction at each time."""
    scene, result = bpy.context.scene, []
    root = bpy.data.objects["DroneRoot"]
    meshes = [o for o in root.children_recursive if o.type in {"MESH", "CURVE"}]
    for t in TIMES:
        frame = start_frame + t * scene.render.fps
        whole = math.floor(frame + 1e-6)
        scene.frame_set(whole, subframe=max(0.0, frame - whole))
        depsgraph = bpy.context.evaluated_depsgraph_get()
        points = []
        for obj in meshes:
            ev = obj.evaluated_get(depsgraph)
            mesh = ev.to_mesh()
            points += [ev.matrix_world @ v.co for v in mesh.vertices]
            ev.to_mesh_clear()
        result.append({
            "matrices": {n: bpy.data.objects[n].matrix_world.copy() for n in COMPARED},
            "bounds": [f(p[i] for p in points) for f in (min, max) for i in range(3)],
            "lens": (bpy.data.objects["Lens"].matrix_world.to_3x3() @ Vector((0, 0, 1))).normalized()})
    return result


def prepare_and_export():
    scene = bpy.context.scene
    root = bpy.data.objects["DroneRoot"]
    # The light-up of the strip belongs to the film. Export its final look, without animation.
    tree = bpy.data.materials["StatusCyan"].node_tree
    if tree.animation_data:
        scene.frame_set(LOOP_KEY)
        tree.animation_data_clear()
    scene.frame_start, scene.frame_end = FIRST, LOOP_KEY  # include the closing key, so the loop is seamless
    scene.frame_set(FIRST)
    bpy.ops.object.select_all(action="DESELECT")
    selected = [root, *root.children_recursive]
    for obj in selected:
        obj.hide_set(False)
        obj.select_set(True)
    bpy.context.view_layer.objects.active = root
    OUTPUT.parent.mkdir(exist_ok=True)
    options = dict(
        export_format="GLB", use_selection=True, export_cameras=False, export_lights=False,
        export_yup=True,              # the only axis conversion: Blender -Y front becomes glTF +Z
        export_apply=True,            # bevels, solidify and weld become real geometry
        export_animations=True, export_animation_mode="ACTIONS",
        export_force_sampling=True, export_frame_step=1,  # 24 degrees of rotor turn per sample
        export_anim_slide_to_zero=True,  # frame 1 becomes 0 s instead of 1/30 s
        export_extras=False)
    bpy.ops.export_scene.gltf(filepath=str(OUTPUT), **options)
    return options, len(selected)


def read_glb(path):
    data = path.read_bytes()
    length = struct.unpack_from("<I", data, 12)[0]
    return json.loads(data[20:20 + length])


def main():
    if not bpy.app.background:
        raise SystemExit("Run this with --background: it opens its own files.")
    if not SHOT.exists():
        subprocess.run([bpy.app.binary_path, "--background", "--factory-startup", "--python-exit-code", "1",
                        "--python", str(ROOT / "scripts" / "build_drone_shot.py")], check=True)
    source_hash = hashlib.sha256(SHOT.read_bytes()).hexdigest()
    with tempfile.TemporaryDirectory() as folder:
        copy = Path(folder) / "drone-export.blend"
        copy.write_bytes(SHOT.read_bytes())
        bpy.ops.wm.open_mainfile(filepath=str(copy))
        source = snapshot(FIRST)
        options, count = prepare_and_export()

    gltf = read_glb(OUTPUT)
    names = [n["name"] for n in gltf["nodes"]]
    clips = []
    for clip in gltf.get("animations", []):
        ends = [gltf["accessors"][s["input"]] for s in clip["samplers"]]
        clips.append({"name": clip["name"], "first_key_s": min(a["min"][0] for a in ends),
                      "last_key_s": round(max(a["max"][0] for a in ends), 6),
                      "samples": max(a["count"] for a in ends),
                      "tracks": sorted(f'{names[c["target"]["node"]]}.{c["target"]["path"]}' for c in clip["channels"])})

    bpy.ops.wm.read_homefile(use_factory_startup=True, use_empty=True)
    bpy.context.scene.render.fps = FPS
    bpy.ops.import_scene.gltf(filepath=str(OUTPUT))
    keys = [k.co.x for a in bpy.data.actions for layer in a.layers for strip in layer.strips
            for bag in strip.channelbags for c in bag.fcurves for k in c.keyframe_points]
    back = snapshot(min(keys))

    moved = turned = bounds = 0.0
    for a, b in zip(source, back):
        bounds = max(bounds, *(abs(x - y) for x, y in zip(a["bounds"], b["bounds"])))
        for name in COMPARED:
            ma, mb = a["matrices"][name], b["matrices"][name]
            moved = max(moved, (ma.translation - mb.translation).length)
            if name != "Lens":
                turned = max(turned, math.degrees(ma.to_quaternion().rotation_difference(mb.to_quaternion()).angle) % 360)
    turned = min(turned, 360 - turned)
    lens = max(math.degrees(a["lens"].angle(b["lens"])) for a, b in zip(source, back))
    expected = sorted(["DroneRoot.translation", *(f"Rotor_{r}.rotation" for r in ROTORS)])
    checks = {
        "source_untouched": hashlib.sha256(SHOT.read_bytes()).hexdigest() == source_hash,
        "only_the_drone": len(names) == count and not gltf.get("cameras")
                          and "KHR_lights_punctual" not in gltf.get("extensionsUsed", []),
        "unique_names": len(set(names)) == len(names),
        "one_clip": len(clips) == 1,
        "expected_tracks": len(clips) == 1 and set(expected) <= set(clips[0]["tracks"]),
        "starts_at_0_lasts_4s": len(clips) == 1 and clips[0]["first_key_s"] == 0 and abs(clips[0]["last_key_s"] - 4) < 1e-4,
        "positions_match": moved < 1e-5, "rotations_match": turned < 0.1,
        "bounds_match": bounds < 1e-4, "lens_matches": lens < 0.01,
    }
    print("GLB_REPORT", json.dumps({
        "blender": bpy.app.version_string, "bytes": OUTPUT.stat().st_size, "options": options, "nodes": len(names),
        "clips": clips, "materials": [m["name"] for m in gltf["materials"]], "extensions": gltf.get("extensionsUsed", []),
        "times_compared_s": [round(t, 4) for t in TIMES], "max_position_error_m": moved, "max_rotation_error_deg": turned,
        "max_bounds_error_m": bounds, "max_lens_error_deg": lens,
        "size_at_0s_m": [round(back[0]["bounds"][i + 3] - back[0]["bounds"][i], 5) for i in range(3)],
        "checks": checks}, indent=1))
    if not all(checks.values()):
        raise SystemExit(1)


main()
