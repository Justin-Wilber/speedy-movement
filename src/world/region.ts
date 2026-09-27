// A region: one place the player can be (the lab with its courses, or the city). Only one is in the world at a time;
// entering one builds its boxes into the shared collision list and leaving it takes them out, so the controller never
// knows which place it is in.
import type * as THREE from "three";
import type { Bounds, Player } from "../core/player";
import type { Look } from "./sky";
import type { Pad } from "../core/pads";

export interface Spawn {
  x: number;
  y: number;
  z: number;
  /** degrees, positive turns left; 0 looks down -z */
  yaw: number;
}

export interface Region {
  id: string;
  name: string;
  group: THREE.Group;
  bounds: Bounds;
  spawn: Spawn;
  look: "dusk" | "night";
  lookOverride?: Partial<Look>;
  /** how strongly this place blooms */
  bloom: number;
  pads: Pad[];
  /** put the place's boxes, ropes and floors into the world, for a place that keeps them between visits */
  mount?(): void;
  /** a frame of the place's own things (a speed trap, a course's doors); after the player has moved */
  update?(now: number, dt: number, player: Player): void;
  /** below this height you have fallen out of the world and go back to the spawn */
  fallY: number;
  dispose(): void;
}
