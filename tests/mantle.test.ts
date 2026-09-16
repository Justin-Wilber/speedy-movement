// The mantle: what it takes, what it refuses, and the superglide window at its end.
import { describe, expect, it, beforeEach } from "vitest";
import { Script, Sim, spawn, world } from "./helpers/sim";

beforeEach(() => world());

/** a box across the way ahead (-z) from z0 to z0 - 4, its top at `top` */
const ledgeAhead = (top: number, z0 = -6) => world([[-5, 5, z0 - 4, z0, 0, top]]);

/** run at the ledge from 3 m behind the spawn, jump at `jumpAt` metres from the face, keep forward held */
function runAt(face: number, jumpAt = 1.2, fps = 120): Sim {
  const sim = new Sim(spawn(0, 0, 3), new Script().hold("forward"), fps);
  sim.input.tap("sprint");
  sim.until((s) => s.p.pos.z <= face + jumpAt);
  sim.input.tap("jump");
  return sim;
}

describe("mantle", () => {
  it("takes a ledge within reach and puts you on top", () => {
    ledgeAhead(2.0);
    const sim = runAt(-6);
    expect(sim.until((s) => s.p.mantling, 2)).toBeLessThan(2);
    sim.until((s) => !s.p.mantling, 2);
    expect(sim.p.onGround).toBe(true);
    expect(sim.p.pos.y).toBeCloseTo(2.0, 4);
    expect(sim.p.pos.z).toBeLessThan(-6);
  });

});
