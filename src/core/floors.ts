// The world's floor where it is not y = 0. A module with nothing else in it, so the controller, the abilities and the
// tests can ask it without importing a level.

/** Rectangles where the floor is lower than y = 0 (world metres): the city's underground halls. */
export const FLOORS: Array<{ minX: number; maxX: number; minZ: number; maxZ: number; y: number }> = [];

/** the world's floor at (x, z): 0, or lower over a sunken hall */
export function floorAt(x: number, z: number): number {
  for (const f of FLOORS) if (x >= f.minX && x <= f.maxX && z >= f.minZ && z <= f.maxZ) return f.y;
  return 0;
}
