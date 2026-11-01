// The mantle: what it takes, what it refuses, and the superglide window at its end.
import { describe, expect, it, beforeEach } from "vitest";
import { MOVE } from "../src/core/movement";
import { Script, Sim, spawn, world } from "./helpers/sim";

beforeEach(() => world());

/** a box across the way ahead (-z) from z0 to z0 - 4, its top at `top` */
const ledgeAhead = (top: number, z0 = -6) => world([[-5, 5, z0 - 4, z0, 0, top]]);

/** run at the ledge from 3 m behind the spawn, jump at `jumpAt` metres from the face, keep forward held */
function runAt(face: number, jumpAt = 1.2, fps = 120): Sim {
  const sim = new Sim(spawn(0, 0, 3), new Script().hold("forward"), fps);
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

  it("refuses a ledge with no room to stand on it", () => {
    // a ledge with a ceiling 1 m over its top: a crouched body does not fit
    world([
      [-5, 5, -10, -6, 0, 1.8],
      [-5, 5, -10, -6.2, 2.8, 40],
    ]);
    const sim = runAt(-6);
    let stoodOn = false;
    sim.run(1.5, (s) => {
      stoodOn ||= s.p.onGround && Math.abs(s.p.pos.y - 1.8) < 1e-3;
    });
    expect(stoodOn).toBe(false);
  });

  it("carries some of the speed you arrived with over the top", () => {
    ledgeAhead(1.6);
    const sim = runAt(-6);
    sim.until((s) => s.p.mantling, 2);
    sim.until((s) => !s.p.mantling, 2);
    expect(Math.hypot(sim.p.vel.x, sim.p.vel.z)).toBeGreaterThan(0.3 * MOVE.mantleCarry * MOVE.sprintSpeed);
  });
});

describe("superglide", () => {
  it("launches at the boosted speed when jump then crouch land a frame apart in the window", () => {
    ledgeAhead(1.6);
    const sim = runAt(-6, 1.2, 144);
    sim.until((s) => s.p.mantling, 2);
    sim.until((s) => (s.p.mantleInfo?.remaining ?? 1) <= MOVE.superglideWindow * 0.5, 2);
    let named = "";
    sim.p.onTech = (n) => (named ||= n);
    sim.input.tap("jump");
    sim.step();
    sim.input.hold("crouch");
    sim.step();
    expect(named).toBe("SUPERGLIDE");
    expect(sim.p.onGround).toBe(false);
    const want = Math.min(MOVE.sprintSpeed + MOVE.slideSpeedBoost, MOVE.slideSpeedBoostCap);
    expect(sim.p.speed).toBeGreaterThan(want - 0.2);
  });

  it("names the miss when the crouch comes on the jump's own frame", () => {
    ledgeAhead(1.6);
    const sim = runAt(-6, 1.2, 144);
    sim.until((s) => s.p.mantling, 2);
    sim.until((s) => (s.p.mantleInfo?.remaining ?? 1) <= MOVE.superglideWindow * 0.5, 2);
    const said: string[] = [];
    sim.p.onTech = (n, d) => said.push(`${n}: ${d}`);
    sim.input.tap("jump").tap("crouch");
    sim.step();
    expect(said.some((s) => s.startsWith("SUPERGLIDE MISS"))).toBe(true);
  });

  it("does it for you with the mantle boost and jump held", () => {
    ledgeAhead(1.6);
    const sim = runAt(-6, 1.2, 144);
    sim.p.mantleBoost = true;
    sim.until((s) => s.p.mantling, 2);
    sim.input.hold("jump");
    let named = "";
    sim.p.onTech = (n) => (named ||= n === "SUPERGLIDE" ? n : "");
    sim.until((s) => !s.p.mantling, 2);
    expect(named).toBe("SUPERGLIDE");
  });
});
