import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { createDrone, ROTOR_IDS } from "./drone";
import { HOVER_HEIGHT, samplePose } from "./motion";
import { applyPose } from "./pose";
import { WrongParentDemo } from "./wrong-parent";

const worldPosition = (object: THREE.Object3D) => object.getWorldPosition(new THREE.Vector3());
function worldCenter(object: THREE.Object3D) {
  object.updateWorldMatrix(true, true); // Box3 does not refresh the parents by itself
  return new THREE.Box3().setFromObject(object, true).getCenter(new THREE.Vector3());
}

describe("corrected hierarchy", () => {
  it("keeps every hub in place while its blades move", () => {
    const drone = createDrone();
    for (const id of ROTOR_IDS) {
      const mark = drone.root.getObjectByName(`BladeMark_${id}_A`)!;
      applyPose(drone, samplePose(0));
      const [hubBefore, markBefore] = [worldPosition(drone.rotors[id]), worldCenter(mark)];
      applyPose(drone, samplePose(0.125));
      const [hubAfter, markAfter] = [worldPosition(drone.rotors[id]), worldCenter(mark)];
      expect(hubAfter.x).toBe(hubBefore.x);
      expect(hubAfter.z).toBe(hubBefore.z);
      expect(markAfter.distanceTo(markBefore)).toBeGreaterThan(0.05);
    }
  });

  it("lifts the whole drone, rotors included", () => {
    const drone = createDrone();
    const before = worldPosition(drone.rotors.RR).y;
    applyPose(drone, samplePose(2));
    expect(worldPosition(drone.rotors.RR).y - before).toBeCloseTo(HOVER_HEIGHT, 9);
  });
});

describe("wrong parent", () => {
  it("makes the rotor orbit the chassis, and switching back repairs it", () => {
    const drone = createDrone();
    const demo = new WrongParentDemo(drone);
    const rotor = drone.rotors.FL;
    const start = worldPosition(rotor);
    const pose = samplePose(0.125);

    demo.setActive(true);
    applyPose(drone, pose);
    demo.apply(pose);
    const moved = worldPosition(rotor);
    const radius = Math.hypot(start.x, start.z);
    expect(Math.hypot(moved.x, moved.z)).toBeCloseTo(radius, 9); // same distance from the center...
    expect(Math.hypot(moved.x - start.x, moved.z - start.z)).toBeCloseTo(radius * Math.SQRT2, 9); // ...a quarter turn on

    demo.setActive(false);
    applyPose(drone, pose);
    const fixed = worldPosition(rotor);
    expect([fixed.x, fixed.z]).toEqual([start.x, start.z]);
    expect(rotor.parent).toBe(drone.root);
    expect(drone.root.getObjectByName("WrongPivot")).toBeUndefined();
  });
});
