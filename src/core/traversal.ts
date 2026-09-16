// Zip lines and ladders: the traversal pieces the controller and the HUD read.
//
// Filled by whoever builds the level, the same way WORLD_SOLIDS is, so the controller never needs to know which level
// it is in and the tests can place their own.
import * as THREE from "three";

/** A zip line: a straight rope between two points, where your hands hold it. */
export interface Zipline {
  a: THREE.Vector3;
  b: THREE.Vector3;
}
export const ZIPLINES: Zipline[] = [];

/**
 * A ladder. A ladder is not its own mechanic here: it is rungs on a wall you climb with the ordinary wall climb, put
 * where a climb reaches the top. It is a sign that says "climb here", so a ladder is just a face of a box, and this
 * records where it is, for the prompt.
 */
export interface Ladder {
  /** the middle of the ladder's foot, on the wall face */
  x: number;
  z: number;
  /** the wall's outward normal: which way the ladder faces */
  nx: number;
  nz: number;
  /** the height of its foot and of the ledge it reaches */
  base: number;
  top: number;
  width: number;
}
export const LADDERS: Ladder[] = [];

/**
 * Is the player standing in front of a ladder and facing it: close, level with its foot, and looking at it within 45
 * degrees. That is when the HUD says how to climb it.
 */
export function ladderAhead(px: number, py: number, pz: number, yawDeg: number): Ladder | null {
  const yaw = (yawDeg * Math.PI) / 180;
  const fx = -Math.sin(yaw);
  const fz = -Math.cos(yaw);
  for (const l of LADDERS) {
    const dx = px - l.x;
    const dz = pz - l.z;
    const out = dx * l.nx + dz * l.nz;
    const side = Math.abs(dx * -l.nz + dz * l.nx);
    if (out < 0 || out > 2.2 || side > l.width / 2 + 0.4) continue;
    if (py < l.base - 0.3 || py > l.top - 0.5) continue;
    if (-(fx * l.nx + fz * l.nz) < 0.7) continue;
    return l;
  }
  return null;
}

/** every rope and ladder out of the world: a level is being left */
export function clearTraversal(): void {
  ZIPLINES.length = 0;
  LADDERS.length = 0;
}
