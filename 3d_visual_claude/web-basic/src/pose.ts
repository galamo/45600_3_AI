import type { Drone } from "./drone";
import { ROTOR_IDS } from "./layout";
import type { Pose } from "./motion";

/** The corrected hierarchy: each rotor turns around its own pivot and inherits the hover from DroneRoot. */
export function applyPose(drone: Drone, pose: Pose): void {
  drone.root.position.y = pose.hoverY;
  for (const id of ROTOR_IDS) drone.rotors[id].rotation.y = pose.rotors[id];
}
