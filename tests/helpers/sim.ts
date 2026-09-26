// A headless harness for the controller: a world of boxes, a scripted input, and a clock. The controller takes its
// time and inputs as arguments, so a test can drive it frame by frame at any frame rate and read exact numbers back.
import * as THREE from "three";
import { Player, type MoveInput } from "../../src/core/player";
import type { Action } from "../../src/input/input";
import { WORLD_SOLIDS, solidFrom } from "../../src/core/solids";
import { FLOORS } from "../../src/core/floors";
import { ZIPLINES } from "../../src/core/traversal";
import { HU } from "../../src/core/movement";

/** metres from Source units, for expectations written in the config's own units */
export const hu = (v: number) => v * HU;

/** an input whose keys the test holds and presses */
export class Script implements MoveInput {
  private down = new Set<Action>();
  private now = new Set<Action>();
  hold(...a: Action[]): this {
    for (const x of a) {
      if (!this.down.has(x)) this.now.add(x);
      this.down.add(x);
    }
    return this;
  }
  release(...a: Action[]): this {
    for (const x of a) this.down.delete(x);
    return this;
  }
  /** down for exactly this frame */
  tap(a: Action): this {
    this.now.add(a);
    return this;
  }
  held(a: Action): boolean {
    return this.down.has(a) || this.now.has(a);
  }
  pressedNow(a: Action): boolean {
    return this.now.has(a);
  }
  endFrame(): void {
    this.now.clear();
  }
}

/** a fresh world: these boxes ([minX, maxX, minZ, maxZ, base, top, slick?]) and nothing else */
export function world(boxes: Array<[number, number, number, number, number, number, boolean?]> = []): void {
  WORLD_SOLIDS.length = 0;
  FLOORS.length = 0;
  ZIPLINES.length = 0;
  for (const [a, b, c, d, e, f, slick] of boxes) WORLD_SOLIDS.push(solidFrom(a, b, c, d, e, f, slick));
}

/** a rope from a to b */
export function rope(a: [number, number, number], b: [number, number, number]): void {
  ZIPLINES.push({ a: new THREE.Vector3(...a), b: new THREE.Vector3(...b) });
}

export const OPEN = { minX: -5000, maxX: 5000, minZ: -5000, maxZ: 5000 };

/** a player standing at (x, y, z) facing -z (yaw 0), settled onto the ground */
export function spawn(x = 0, y = 0, z = 0, yaw = 0): Player {
  const p = new Player(OPEN);
  p.teleport(x, y, z, yaw);
  p.sprintMode = "always";
  return p;
}

/** a clock and a stepper at a fixed frame rate */
export class Sim {
  t = 0;
  constructor(
    readonly p: Player,
    readonly input: Script,
    readonly fps = 60,
  ) {}
  get dt(): number {
    return 1 / this.fps;
  }
  /** one frame */
  step(): void {
    this.t += this.dt;
    this.p.update(this.dt, this.t, this.input);
    this.input.endFrame();
  }
  /** `seconds` of frames, calling `each` after every one; stops early when `each` returns true */
  run(seconds: number, each?: (s: Sim) => boolean | void): this {
    const n = Math.round(seconds * this.fps);
    for (let i = 0; i < n; i++) {
      this.step();
      if (each?.(this)) break;
    }
    return this;
  }
  /** frames until `cond` holds (or `limit` seconds pass); the seconds it took */
  until(cond: (s: Sim) => boolean, limit = 10): number {
    const start = this.t;
    while (this.t - start < limit) {
      this.step();
      if (cond(this)) return this.t - start;
    }
    return Infinity;
  }
}
