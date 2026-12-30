"""Blender smoke test: works through MCP or in a fresh background process.

Builds a 0.1 m cube in its own scene, checks its world bounds, then removes
only the data it created. Existing scenes are compared before and after.
"""
import uuid

import bpy
from mathutils import Vector

SIZE = 0.1  # metres


def snapshot(scenes):
    return {
        s.name: {o.name: [round(v, 6) for row in o.matrix_world for v in row]
                 for o in s.objects}
        for s in scenes
    }


def run():
    tag = "MCP_SmokeTest_" + uuid.uuid4().hex[:8]
    before = snapshot(bpy.data.scenes)
    h = SIZE / 2
    verts = [(x, y, z) for x in (-h, h) for y in (-h, h) for z in (-h, h)]
    faces = [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1),
             (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)]
    scene = mesh = obj = None
    try:
        scene = bpy.data.scenes.new(tag)
        mesh = bpy.data.meshes.new(tag + "_Cube")
        mesh.from_pydata(verts, [], faces)
        mesh.update()
        obj = bpy.data.objects.new(tag + "_Cube", mesh)
        scene.collection.objects.link(obj)

        layer = scene.view_layers[0]
        layer.update()
        ev = obj.evaluated_get(layer.depsgraph)
        pts = [ev.matrix_world @ Vector(c) for c in ev.bound_box]
        lo = [min(p[i] for p in pts) for i in range(3)]
        hi = [max(p[i] for p in pts) for i in range(3)]
        report = {
            "scene": scene.name,
            "object": obj.name,
            "min": [round(v, 6) for v in lo],
            "max": [round(v, 6) for v in hi],
            "bounds_ok": all(abs(a + h) < 1e-5 and abs(b - h) < 1e-5
                             for a, b in zip(lo, hi)),
        }
    finally:
        if obj:
            bpy.data.objects.remove(obj)
        if mesh:
            bpy.data.meshes.remove(mesh)
        if scene:
            bpy.data.scenes.remove(scene)

    report["existing_scenes_unchanged"] = snapshot(bpy.data.scenes) == before
    report["blender"] = bpy.app.version_string
    report["background"] = bpy.app.background
    report["passed"] = report["bounds_ok"] and report["existing_scenes_unchanged"]
    return report


result = run()
print("SMOKE_TEST", result)
if bpy.app.background and not result["passed"]:
    raise SystemExit(1)
