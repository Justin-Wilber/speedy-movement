// Jump pads: a roof pad throws you up its column and carries you over the roof's edge onto it.
import { describe, expect, it, beforeEach } from "vitest";
import { MOVE } from "../src/core/movement";
import { stepPads, newPadState, type Pad } from "../src/core/pads";
import { Script, Sim, spawn, world } from "./helpers/sim";

beforeEach(() => world());

describe("roof pad", () => {
  it("lands you on the roof it serves", () => {
    // a 12 m block west of the pad, its edge 3 m away
    world([[-20, -3, -10, 10, 0, 12]]);
    const pad: Pad = { x: 0, z: 0, y: 0, up: Math.sqrt(2 * MOVE.gravity * 13.6), dx: -4.6, dz: 0, over: 12.4 };
    const sim = new Sim(spawn(0.5, 0, 0.5), new Script(), 120);
    const s = newPadState();
    let thrown = false;
    for (let i = 0; i < 120 * 6; i++) {
      sim.step();
      if (stepPads([pad], s, sim.p, sim.t)) thrown = true;
      if (thrown && sim.p.onGround && sim.p.pos.y > 1) break;
    }
    expect(thrown).toBe(true);
    expect(sim.p.pos.y).toBeCloseTo(12, 3);
    expect(sim.p.pos.x).toBeLessThan(-3);
  });

  it("holds you to its column on the way up, whatever you steer", () => {
    world([[-20, -3, -10, 10, 0, 12]]);
    const pad: Pad = { x: 0, z: 0, y: 0, up: Math.sqrt(2 * MOVE.gravity * 13.6), dx: -4.6, dz: 0, over: 12.4 };
    const sim = new Sim(spawn(0, 0, 0), new Script().hold("right"), 120);
    const s = newPadState();
    sim.step();
    stepPads([pad], s, sim.p, sim.t);
    for (let i = 0; i < 60; i++) {
      sim.step();
      stepPads([pad], s, sim.p, sim.t);
    }
    // (the controller moves before the pad holds its velocity each frame, so a held key drifts a frame's air
    // acceleration at most: centimetres over the climb, not the metres an unheld column drifted)
    expect(Math.abs(sim.p.pos.x)).toBeLessThan(0.15);
  });
});
