import * as THREE from "three";
import type { Drone } from "./drone";
import type { Pose } from "./motion";

/**
 * A deliberate mistake, on Rotor_FL only.
 *
 * Wrong:   DroneRoot > WrongPivot (at the chassis centre, turns) > Rotor_FL (offset to the hub)
 * Correct: DroneRoot > Rotor_FL (at the hub, turns) > blades (centred)
 *
 * A rotation always happens around the origin of the node that turns. WrongPivot has its origin
 * at the chassis centre, so the hub offset becomes the radius of an orbit.
 */
export class WrongParentDemo {
  private readonly pivot = new THREE.Group();
  private readonly trace: THREE.LineLoop;

  constructor(private readonly drone: Drone) {
    this.pivot.name = "WrongPivot";
    const { x, y, z } = drone.rotors.FL.position;
    const points = new THREE.EllipseCurve(0, 0, Math.hypot(x, z), Math.hypot(x, z)).getPoints(128).slice(0, -1);
    this.trace = new THREE.LineLoop(
      new THREE.BufferGeometry().setFromPoints(points.map((p) => new THREE.Vector3(p.x, y, p.y))),
      new THREE.LineBasicMaterial({ color: 0xc62828 })
    );
    this.trace.name = "OrbitTrace";
  }

  get active() { return this.pivot.parent !== null; }

  setActive(active: boolean): void {
    if (active === this.active) return;
    const { root, rotors } = this.drone;
    if (active) {
      root.add(this.pivot, this.trace);
      this.pivot.add(rotors.FL); // same local position, new parent
    } else {
      root.add(rotors.FL);
      this.pivot.removeFromParent();
      this.trace.removeFromParent();
    }
  }

  /** Call after applyPose. Moves the turn from the rotor to its wrong parent. */
  apply(pose: Pose): void {
    if (!this.active) return;
    this.pivot.rotation.y = pose.rotors.FL;
    this.drone.rotors.FL.rotation.y = 0;
  }

  dispose(): void {
    this.setActive(false);
    this.trace.geometry.dispose();
    (this.trace.material as THREE.Material).dispose();
  }
}
