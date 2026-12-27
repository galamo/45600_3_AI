# web-basic: the inspection drone in Three.js

Workshop prompts 03 (object) and 04 (motion). Vanilla TypeScript and Vite.

```bash
npm install
npm run dev -- --host 127.0.0.1 --port 5173   # http://127.0.0.1:5173
npm test                                      # deterministic tests, no browser needed
npm run build                                 # type check and production build
```

## How the motion works

```txt
frame time → SimulationClock → samplePose(seconds) → applyPose(drone, pose)
             adds up time      pure function          writes to the scene
```

- `src/clock.ts` is the only source of time. It adds the elapsed time multiplied by the speed. One frame adds at most 0.25 s of real time, so a suspended tab does not cause a jump.
- `src/motion.ts` turns a time into a pose: hover height and four rotor angles. The same time always gives the same pose, at any frame rate.
- At 0.125 s every rotor has made a quarter turn. At 2 s they have made four full turns and the drone is at the top of its hover. The motion repeats every 4 s.
- With reduced motion turned on in the system, the drone starts paused.

## Rotating the wrong parent

Turn on "Rotate the wrong parent" in the page. The front left rotor leaves its guard and orbits the chassis.

```txt
Wrong                                    Corrected
DroneRoot                                DroneRoot
└ WrongPivot  at the center, turns       └ Rotor_FL  at the hub, turns
  └ Rotor_FL  offset to the hub            └ blades  centered on it
    └ blades
```

A node always turns around its own origin. The origin of `WrongPivot` is the chassis center, so the distance to the hub becomes the radius of an orbit. `Rotor_FL` has its origin on the hub, so its blades spin in place. All rotors are children of `DroneRoot`, so they still follow the hover.

The mistake lives only in `src/wrong-parent.ts`. The page always starts with the corrected version.
