/** Checks the exported file itself, with the same loader and mixer the page uses. */
import { existsSync, readFileSync } from "node:fs";
import { AnimationMixer, Matrix4, type Object3D, Vector3 } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { SkeletonUtils } from "three-stdlib";
import { describe, expect, it } from "vitest";
import { measure } from "./framing";

const ROTORS = { FL: 1, FR: -1, RL: -1, RR: 1 } as const;
const file = new URL("../public/models/drone-blender.glb", import.meta.url);

describe.runIf(existsSync(file))("drone-blender.glb", async () => {
  const bytes = readFileSync(file);
  const gltf = await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer, "");
  const model = SkeletonUtils.clone(gltf.scene);
  const node = (name: string) => model.getObjectByName(name)!;
  const mixer = new AnimationMixer(model);
  const clip = gltf.animations[0]!;
  mixer.clipAction(clip).play();
  const at = (seconds: number) => { mixer.setTime(seconds); model.updateMatrixWorld(true); };
  const inRoot = (object: Object3D) => new Matrix4().copy(node("DroneRoot").matrixWorld).invert().multiply(object.matrixWorld);

  it("holds one four-second clip whose tracks all find a node", () => {
    expect(gltf.animations.map((a) => a.name)).toEqual(["DroneShot"]);
    expect(clip.duration).toBeCloseTo(4, 4);
    expect(clip.tracks).toHaveLength(5);
    for (const track of clip.tracks) expect(node(track.name.split(".")[0]!), track.name).toBeTruthy();
  });

  it("keeps the size and points the lens to +Z", () => {
    at(0);
    const size = measure(model).box.getSize(new Vector3());
    expect(size.x).toBeCloseTo(0.32, 3);
    expect(size.z).toBeCloseTo(0.32, 3);
    expect(node("Lens").getWorldPosition(new Vector3()).z).toBeGreaterThan(0.05);
    expect(node("Rotor_FL").getWorldPosition(new Vector3()).x).toBeGreaterThan(0);
  });

  it("turns every rotor in place while its guard stays fixed to the body", () => {
    at(0);
    const guards = Object.keys(ROTORS).map((id) => inRoot(node(`Guard_${id}`)));
    const hubs = Object.keys(ROTORS).map((id) => new Vector3().setFromMatrixPosition(inRoot(node(`Rotor_${id}`))));
    for (const seconds of [0.125, 0.25, 1.375, 3.9]) {
      at(seconds);
      Object.entries(ROTORS).forEach(([id, spin], i) => {
        const matrix = inRoot(node(`Rotor_${id}`));
        const blade = new Vector3(1, 0, 0).transformDirection(matrix);
        const angle = spin * seconds * 2 * Math.PI * 2;
        expect(blade.x).toBeCloseTo(Math.cos(angle), 2);
        expect(blade.z).toBeCloseTo(-Math.sin(angle), 2);
        expect(new Vector3().setFromMatrixPosition(matrix).distanceTo(hubs[i]!)).toBeLessThan(1e-6);
        inRoot(node(`Guard_${id}`)).elements.forEach((v, k) => expect(v).toBeCloseTo(guards[i]!.elements[k]!, 6));
      });
    }
  });
});
