// A ray against the world's boxes: how far it goes before it meets one. The abilities aim with it (DASH stops short of
// a wall, GRAPPLE needs something to hook) and the camera keeps out of walls with it.
import * as THREE from "three";
import { solidsAlong } from "./solidgrid";
import type { Solid } from "./solids";

/** the grid's answer, reused: a frame casts several of these */
const ALONG: Solid[] = [];

/** the face the last hit met, as an axis normal (reused: copy it) */
export const lastHitNormal = new THREE.Vector3();

/**
 * Metres along `dir` (unit length) from `p0` to the first box, or Infinity within `len`. A slab test per box: the
 * three axis slabs in turn, the ray kept while it is inside all three.
 */
export function solidHit(p0: THREE.Vector3, dir: THREE.Vector3, len: number): number {
  let best = Infinity;
  let bestAxis = -1;
  const near = solidsAlong(p0, dir, len, ALONG);
  boxes: for (const s of near) {
    let t0 = 0;
    let t1 = len;
    let axis = -1;
    for (let k = 0; k < 3; k++) {
      const o = k === 0 ? p0.x : k === 1 ? p0.y : p0.z;
      const d = k === 0 ? dir.x : k === 1 ? dir.y : dir.z;
      const lo = k === 0 ? s.minX : k === 1 ? s.base : s.minZ;
      const hi = k === 0 ? s.maxX : k === 1 ? s.top : s.maxZ;
      if (Math.abs(d) < 1e-9) {
        if (o < lo || o > hi) continue boxes;
        continue;
      }
      let a = (lo - o) / d;
      let b = (hi - o) / d;
      if (a > b) [a, b] = [b, a];
      if (a > t0) {
        t0 = a;
        axis = k;
      }
      if (b < t1) t1 = b;
      if (t0 > t1) continue boxes;
    }
    if (t0 < best) {
      best = t0;
      bestAxis = axis;
    }
  }
  if (best < Infinity) {
    lastHitNormal.set(0, 0, 0);
    if (bestAxis >= 0) lastHitNormal.setComponent(bestAxis, -Math.sign(bestAxis === 0 ? dir.x : bestAxis === 1 ? dir.y : dir.z) || 1);
    else lastHitNormal.set(0, 1, 0);
  }
  return best;
}
