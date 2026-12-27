import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { createDrone, ROTOR_IDS, SPAN } from "./drone";
import { fitDistance, measure } from "./framing";

const drone = createDrone();
drone.root.updateMatrixWorld(true);
const node = (name: string) => drone.root.getObjectByName(name)!;
const boxOf = (object: THREE.Object3D) => new THREE.Box3().setFromObject(object, true);

function verticesOf(object: THREE.Object3D) {
  object.updateWorldMatrix(true, true);
  const result: THREE.Vector3[] = [];
  object.traverse((child) => {
    if (!(child instanceof THREE.Mesh)) return;
    const position = child.geometry.getAttribute("position");
    for (let i = 0; i < position.count; i++) {
      result.push(new THREE.Vector3().fromBufferAttribute(position, i).applyMatrix4(child.matrixWorld));
    }
  });
  return result;
}

describe("createDrone", () => {
  it("spans 0.32 m", () => {
    const size = boxOf(drone.root).getSize(new THREE.Vector3());
    expect(size.x).toBeCloseTo(SPAN, 4);
    expect(size.z).toBeCloseTo(SPAN, 4);
  });

  it("has unique node names and four rotors directly under DroneRoot", () => {
    const names: string[] = [];
    drone.root.traverse((child) => void names.push(child.name));
    expect(names).not.toContain("");
    expect(new Set(names).size).toBe(names.length);
    expect(drone.root.name).toBe("DroneRoot");
    for (const id of ROTOR_IDS) {
      expect(drone.rotors[id].name).toBe(`Rotor_${id}`);
      expect(drone.rotors[id].parent).toBe(drone.root);
    }
  });

  it("puts the lens at the front of the body, facing +Z", () => {
    expect(boxOf(node("Lens")).max.z).toBeGreaterThan(boxOf(node("Shell")).max.z);
    expect(drone.rotors.FL.position.x).toBeGreaterThan(0);
    expect(drone.rotors.FL.position.z).toBeGreaterThan(0);
  });

  it("keeps guards clear of each other and of the shell, centered on their hubs", () => {
    const shell = verticesOf(node("Shell"));
    for (const a of ROTOR_IDS) {
      const guard = boxOf(node(`Guard_${a}`));
      const center = guard.getCenter(new THREE.Vector3());
      const radius = guard.getSize(new THREE.Vector3()).x / 2;
      const hub = drone.rotors[a].position;
      expect(Math.hypot(center.x - hub.x, center.z - hub.z)).toBeLessThan(1e-6);
      expect(Math.min(...shell.map((v) => Math.hypot(v.x - hub.x, v.z - hub.z)))).toBeGreaterThan(radius);
      for (const b of ROTOR_IDS) {
        if (a !== b) expect(guard.intersectsBox(boxOf(node(`Guard_${b}`)))).toBe(false);
      }
    }
  });

  it("centers two differently marked blades on each pivot", () => {
    for (const id of ROTOR_IDS) {
      const pivot = drone.rotors[id];
      const box = boxOf(pivot);
      const center = box.getCenter(new THREE.Vector3());
      expect(center.x).toBeCloseTo(pivot.position.x, 5);
      expect(center.z).toBeCloseTo(pivot.position.z, 5);
      const marks = ["A", "B"].map((b) => (node(`BladeMark_${id}_${b}`) as THREE.Mesh).material);
      expect(marks[0]).not.toBe(marks[1]);
    }
  });

  it("sweeps blades inside the guard and above the struts at every angle", () => {
    for (const id of ROTOR_IDS) {
      const { x, z } = drone.rotors[id].position;
      const inner = Math.min(...verticesOf(node(`Guard_${id}`)).map((v) => Math.hypot(v.x - x, v.z - z)));
      const strutTop = Math.max(...[1, 2, 3].map((i) => boxOf(node(`Strut_${id}_${i}`)).max.y));
      // Radius and height do not change while spinning around Y, so one pose covers all angles.
      const blades = ["A", "B"].flatMap((b) => verticesOf(node(`Blade_${id}_${b}`)));
      expect(Math.max(...blades.map((v) => Math.hypot(v.x - x, v.z - z)))).toBeLessThan(inner - 0.003);
      expect(Math.min(...blades.map((v) => v.y))).toBeGreaterThan(strutTop + 0.001);
    }
  });
});

describe("framing", () => {
  it("fits every vertex from any direction in wide and narrow windows", () => {
    const { sphere } = measure(drone.root);
    const vertices = verticesOf(drone.root);
    for (const aspect of [2.2, 1, 0.46]) {
      const camera = new THREE.PerspectiveCamera(32, aspect, 0.001, 10);
      for (const direction of [[0, 0, 1], [0, 1, 0.001], [0, -1, 0.001], [1, 1, 1], [-1, 0.2, -1]]) {
        const offset = new THREE.Vector3(...direction).setLength(fitDistance(sphere.radius, 32, aspect));
        camera.position.copy(sphere.center).add(offset);
        camera.lookAt(sphere.center);
        camera.updateMatrixWorld(true);
        const worst = Math.max(...vertices.map((v) => {
          const p = v.clone().project(camera);
          return Math.max(Math.abs(p.x), Math.abs(p.y));
        }));
        expect(worst).toBeLessThan(1);
      }
    }
  });
});
