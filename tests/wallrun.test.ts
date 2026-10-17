// The wall run: it starts along a wall in the air, holds your height, carries speed, and ends.
import { describe, expect, it, beforeEach } from "vitest";
import { EXTRA } from "../src/core/movement";
import { Script, Sim, spawn, world } from "./helpers/sim";

beforeEach(() => world());

/** a long wall on the right (+x) of a runner going -z; jump off a 1 m deck beside it into the gap past the deck */
function runBeside(): Sim {
  world([
    [1.0, 1.6, -200, 10, 0, 12],
    [-4, 1.0, -6, 10, 0, 1],
  ]);
  const sim = new Sim(spawn(0.55, 1, 8), new Script().hold("forward"), 120);
  sim.until((s) => s.p.pos.z <= -5.5, 3);
  sim.input.tap("jump");
  return sim;
}

describe("wall run", () => {
  it("starts on a wall beside a jump and holds you up off the floor", () => {
    const sim = runBeside();
    let ran = false;
    let low = Infinity;
    sim.run(1.2, (s) => {
      if (s.p.onWall) {
        ran = true;
        low = Math.min(low, s.p.pos.y);
      }
    });
    expect(ran).toBe(true);
    expect(low).toBeGreaterThan(0.8);
  });

  it("ends after its duration even with forward held", () => {
    const sim = runBeside();
    sim.until((s) => s.p.onWall, 2);
    const t = sim.until((s) => !s.p.onWall, 10);
    expect(t).toBeLessThanOrEqual(EXTRA.wallRun.duration + 0.05);
  });

  it("kicks off the wall away from it with a jump", () => {
    const sim = runBeside();
    sim.until((s) => s.p.onWall, 2);
    sim.input.tap("jump");
    sim.step();
    expect(sim.p.onWall).toBe(false);
    // the wall is on +x: the kick goes -x
    expect(sim.p.vel.x).toBeLessThan(0);
    expect(sim.p.vel.y).toBeGreaterThan(0);
    void EXTRA;
  });
});
