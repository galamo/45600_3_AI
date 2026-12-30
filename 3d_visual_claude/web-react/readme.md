# web-react: playing the Blender drone in the browser

Workshop prompt 13. React, TypeScript, Vite, React Three Fiber and Drei.

```bash
npm install
npm run dev        # copies ../assets/*.glb to public/models, then starts
npm test           # loads the GLB with Three.js and checks clip, size, axes, hubs and guards
npm run validate   # Khronos glTF Validator
npm run build
```

`assets/drone-blender.glb` comes from `scripts/export_drone_glb.py` (prompt 12). `drone-web.glb` (prompt 07) appears in the model list too, and shows a message until that file exists.

## Where things live

| File | Responsibility |
|---|---|
| `src/App.tsx` | Page state: chosen model, clip, play, speed. File picker and messages |
| `src/Viewer.tsx` | Canvas, orbit controls, loading and error boundary |
| `src/Model.tsx` | Loads the GLB, plays clips, fits the camera |
| `src/studio.ts`, `src/framing.ts` | Lights, floor and camera math, copied from `web-basic` |

## If a rotor does not turn, check the chain

1. Does the clip list on the page show a clip?
2. Does the clip have tracks? `DroneShot` has five: one hover and four rotors.
3. Does each track name match a node? `Rotor_FL.quaternion` needs a node called `Rotor_FL`.
4. Is that node below the mixer's root? `useAnimations` gets the group that wraps the model.

`useAnimations` already advances the mixer every frame. Calling `mixer.update()` as well doubles the speed.

## What the GLB does not carry

| Stays behind in Blender | Rebuilt here |
|---|---|
| Lights, sweep, world | `studio.ts` |
| Camera move, tracking, framing | Orbit controls and a camera fitted to the bounds |
| The status strip lighting up | Not rebuilt; the strip is always on |
| AgX color and exposure | Neutral tone mapping, so colors look slightly different |
| Modifiers and curves | Exported as finished geometry |
| Play, speed, clicks | React state and the mixer |

Three.js stays on 0.187 because the bloom library planned for prompt 06 does not support 0.188 yet.
