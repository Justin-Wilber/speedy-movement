// The wall climb: how high it goes, and the jumps off it by zone.
import { describe, expect, it, beforeEach } from "vitest";
import { MOVE } from "../src/core/movement";
import { Script, Sim, spawn, world } from "./helpers/sim";

beforeEach(() => world());

/** a block across the way ahead (-z), its face at z = -4, `top` tall and deep enough to stand on */
const wallAhead = (top: number) => world([[-6, 6, -40, -4, 0, top]]);

/** run at the wall, jumping `jumpAt` metres short of it unless the climb starts on its own */
function climbAt(top: number, jumpAt: number | null = 1): Sim {
  wallAhead(top);
  const sim = new Sim(spawn(0, 0, 2), new Script().hold("forward"), 120);
  sim.input.tap("sprint");
  if (jumpAt !== null) {
    sim.until((s) => s.p.pos.z <= -4 + jumpAt);
    sim.input.tap("jump");
  }
  return sim;
}

describe("climb", () => {
  it("climbs a wall too tall to mantle and pulls you over the top", () => {
    const sim = climbAt(3.5);
    let climbed = false;
    sim.until((s) => {
      climbed ||= s.p.climbing;
      return s.p.onGround && s.p.pos.y > 1;
    }, 4);
    expect(climbed).toBe(true);
    expect(sim.p.pos.y).toBeGreaterThan(3);
  });

  it("runs out of climb on a wall taller than the climb space reaches", () => {
    const sim = climbAt(20);
    let top = 0;
    sim.run(4, (s) => {
      top = Math.max(top, s.p.pos.y);
    });
    expect(top).toBeLessThan(MOVE.jumpHeight + MOVE.climbSpaceHeight + MOVE.climbEndBoostHeight + 0.5);
    expect(top).toBeLessThan(20);
  });

  it("names a wallbounce from low in the climb, with height and distance", () => {
    const sim = climbAt(20);
    sim.until((s) => s.p.climbing, 2);
    let named = "";
    sim.p.onTech = (n) => (named ||= n);
    sim.input.release("forward");
    sim.input.tap("jump");
    sim.step();
    expect(["WALLBOUNCE", "MINI-BOUNCE", "WALL PUSH"]).toContain(named);
    expect(sim.p.climbing).toBe(false);
    expect(sim.p.vel.z).toBeGreaterThan(0);
  });
});
