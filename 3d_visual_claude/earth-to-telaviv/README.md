# Earth to Tel Aviv: 4-second film opener

1920x1080, 24 fps, 96 frames, no audio. Rendered in Blender 5.3 (Cycles).

- `earth-to-telaviv.mp4`: finished shot
- `earth-to-telaviv.blend`: editable scene (loads images from `textures/`)
- `scripts/build_scene.py`: rebuilds the scene; camera and light timing are in the "animation" section

Render stills: `blender -b -P scripts/build_scene.py -- --frames 1,50,96 --pct 50 --spp 16 --out /some/dir`

## Credits required when the film is released

- Map data © OpenStreetMap contributors (ODbL), openstreetmap.org/copyright
- EOxCloudless https://cloudless.eox.at by EOX IT Services GmbH (contains modified Copernicus Sentinel data 2016), CC BY 4.0
- Cloud texture: Solar System Scope, CC BY 4.0
- Blue Marble and night lights imagery: NASA Earth Observatory / NASA GIBS

Imagery was colour-graded and composited.

## Accuracy

Building footprints are real. About one building in six has a mapped height or floor count; the rest use
plausible low-rise heights. Facades, lit windows, cars and trees are procedural.
