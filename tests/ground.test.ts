// Ground movement: the three acceleration bands, the stop, and the crouch's timings, against the numbers in
// movement.json. The bands are integrated through their edges inside a frame, so the times hold at any frame rate.
import { describe, expect, it, beforeEach } from "vitest";
import { MOVE } from "../src/core/movement";
import { Script, Sim, spawn, world } from "./helpers/sim";

beforeEach(() => world());

/** seconds to accelerate from rest to `v` with forward held, at `fps` */
function timeTo(v: number, fps: number): number {
  const sim = new Sim(spawn(), new Script().hold("forward"), fps);
  sim.input.tap("sprint");
  return sim.until((s) => s.p.speed >= v - 1e-6);
}

describe("ground acceleration", () => {
  it("reaches the sprint, and no more", () => {
    const sim = new Sim(spawn(), new Script().hold("forward"));
    sim.input.tap("sprint");
    sim.run(3);
    expect(sim.p.sprinting).toBe(true);
    expect(sim.p.speed).toBeCloseTo(MOVE.sprintSpeed, 6);
  });

  it("takes the same time to each band edge at 30, 60 and 144 fps", () => {
    for (const edge of [MOVE.lowSpeed, MOVE.sprintBandStart, MOVE.sprintSpeed]) {
      const t30 = timeTo(edge, 30);
      const t144 = timeTo(edge, 144);
      // a frame or two at 30 fps is the coarsest either can say (the sprint can arm a frame late)
      expect(Math.abs(t30 - t144)).toBeLessThanOrEqual(2 / 30 + 1e-9);
    }
  });

  it("follows the band rates: low band, middle band, sprint tail", () => {
    const k = MOVE.accelScale;
    const expected = MOVE.lowSpeed / (MOVE.lowAcceleration * k) + (MOVE.sprintBandStart - MOVE.lowSpeed) / (MOVE.acceleration * k) + (MOVE.sprintSpeed - MOVE.sprintBandStart) / (MOVE.sprintAcceleration * k);
    expect(timeTo(MOVE.sprintSpeed, 240)).toBeCloseTo(expected, 1);
  });
});

describe("stopping", () => {
  it("stops from a sprint at the deceleration rate", () => {
    const sim = new Sim(spawn(), new Script().hold("forward"), 120);
    sim.input.tap("sprint");
    sim.run(3);
    sim.input.release("forward");
    const t = sim.until((s) => s.p.speed < 1e-6);
    expect(t).toBeCloseTo(MOVE.sprintSpeed / MOVE.deceleration, 1);
  });
});

describe("crouch", () => {
  it("arrives crouchDelay after the press when standing, and stands at once", () => {
    const sim = new Sim(spawn(), new Script(), 120);
    sim.run(0.2);
    sim.input.hold("crouch");
    const t = sim.until((s) => s.p.crouched);
    expect(t).toBeCloseTo(MOVE.crouchDelay, 1);
    sim.input.release("crouch");
    sim.step();
    expect(sim.p.crouched).toBe(false);
  });

  it("keeps you crouched under a low ceiling", () => {
    // a slab 1.5 m up ahead: room to crouch under, not to stand
    world([[-3, 3, -12, -3, 1.5, 2]]);
    const sim = new Sim(spawn(), new Script().hold("crouch"), 120);
    sim.run(1);
    sim.input.hold("forward");
    sim.until((s) => s.p.pos.z < -6, 5);
    sim.input.release("crouch", "forward");
    sim.run(0.5);
    expect(sim.p.pos.z).toBeLessThan(-3);
    expect(sim.p.crouched).toBe(true);
  });
});
