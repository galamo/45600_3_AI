/** Rotor names and directions, shared by the model and the motion. Free of Three.js. */
export const ROTOR_IDS = ["FL", "FR", "RL", "RR"] as const;
export type RotorId = (typeof ROTOR_IDS)[number];

/** +1 turns counterclockwise seen from above, -1 clockwise. Neighbors alternate, diagonal pairs match. */
export const SPIN: Record<RotorId, 1 | -1> = { FL: 1, FR: -1, RL: -1, RR: 1 };
