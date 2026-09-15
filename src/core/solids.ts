// The world's collision: axis-aligned boxes, and nothing else.
//
// One flat list is the one truth. A level pushes its boxes when it is built and clears them when it is left; the
// controller, the abilities' rays and the tests all read the same list, so none of them needs to know which level it
// is in (docs/adr/0002-aabb-collision.md).

/** An axis-aligned box the player collides with and can stand on. */
export interface Solid {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  /** the underside: a box can only be stood on from above, and its underside is a ceiling from below */
  base: number;
  top: number;
  /** a slick face: no wall run or climb starts on it or carries along it; a mantle still takes its top */
  slick?: boolean;
}

export const WORLD_SOLIDS: Solid[] = [];

/** a box from its six numbers, in the order the city's binary file stores them */
export function solidFrom(minX: number, maxX: number, minZ: number, maxZ: number, base: number, top: number, slick = false): Solid {
  return slick ? { minX, maxX, minZ, maxZ, base, top, slick } : { minX, maxX, minZ, maxZ, base, top };
}

/** every box out of the world: a level is being left */
export function clearSolids(): void {
  WORLD_SOLIDS.length = 0;
}
