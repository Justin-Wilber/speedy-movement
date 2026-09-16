// Zip lines: the grab, the ride's speed, and the ways off.
import { describe, expect, it, beforeEach } from "vitest";
import { MOVE } from "../src/core/movement";
import { Script, Sim, spawn, world, rope } from "./helpers/sim";

beforeEach(() => world());

/** a level rope from the spawn out along -z, at hand height */
function underRope(): Sim {
  rope([0, MOVE.ziplineHang + 0.3, 0], [0, MOVE.ziplineHang + 0.3, -120]);
  const sim = new Sim(spawn(0, 0, -2), new Script(), 120);
  sim.run(0.2);
  return sim;
}

describe("zip line", () => {
  it("is offered in reach and grabbed with interact", () => {
    const sim = underRope();
    expect(sim.p.zipPrompt).toBe(true);
    sim.input.tap("interact");
    sim.step();
    expect(sim.p.onZip).toBe(true);
  });

  it("rides up to its top speed the way you look", () => {
    const sim = underRope();
    sim.input.tap("interact");
    sim.step();
    sim.run(3);
    expect(sim.p.speed).toBeCloseTo(MOVE.ziplineSpeed, 3);
    expect(sim.p.vel.z).toBeLessThan(0);
  });

  it("lets you off with a jump, capped and with a pop", () => {
    const sim = underRope();
    sim.input.tap("interact");
    sim.step();
    sim.run(3);
    sim.input.tap("jump");
    sim.step();
    expect(sim.p.onZip).toBe(false);
    expect(sim.p.vel.y).toBeGreaterThan(0);
    expect(sim.p.speed).toBeLessThanOrEqual(MOVE.ziplineExitManualMax + 1e-9);
  });

  it("throws you off the end at no more than the end's cap", () => {
    const sim = underRope();
    sim.input.tap("interact");
    sim.step();
    sim.until((s) => !s.p.onZip, 20);
    expect(sim.p.vel.length()).toBeLessThanOrEqual(MOVE.ziplineExitEndMax + 1e-9);
    expect(sim.p.pos.z).toBeLessThan(-115);
  });
});
