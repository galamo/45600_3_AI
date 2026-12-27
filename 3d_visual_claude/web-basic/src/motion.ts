/** Pure motion: the pose depends only on the time. No clock, no state, no scene. */
import { SPIN, type RotorId } from "./layout";

export const REVOLUTIONS_PER_SECOND = 2;
export const HOVER_HEIGHT = 0.012; // meters
/** The hover period. The rotors finish whole turns in it, so the full motion repeats every LOOP_SECONDS. */
export const LOOP_SECONDS = 4;

export interface Pose {
  hoverY: number;
  /** Angle around each rotor's local Y axis, in radians. */
  rotors: Record<RotorId, number>;
}

export function samplePose(seconds: number): Pose {
  const angle = ((seconds * REVOLUTIONS_PER_SECOND) % 1) * Math.PI * 2;
  return {
    // Starts at rest at y = 0 and is highest halfway through the loop.
    hoverY: (HOVER_HEIGHT * (1 - Math.cos((seconds / LOOP_SECONDS) * Math.PI * 2))) / 2,
    rotors: { FL: angle * SPIN.FL, FR: angle * SPIN.FR, RL: angle * SPIN.RL, RR: angle * SPIN.RR },
  };
}
