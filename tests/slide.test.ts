// The slide: its boost and cap, its cooldown, and friction that is the same at any frame rate (the closed form,
// docs/adr/0003-closed-form-slide.md).
import { describe, expect, it, beforeEach } from "vitest";
import { MOVE, slideDecay, slideBreakEvenAngle } from "../src/core/movement";
import { Script, Sim, spawn, world } from "./helpers/sim";

beforeEach(() => world());

/** sprint for `seconds`, then crouch: the sim, sliding */
function slideFromSprint(fps = 120, seconds = 2.5): Sim {
  const sim = new Sim(spawn(), new Script().hold("forward"), fps);
  sim.input.tap("sprint");
  sim.run(seconds);
  sim.input.hold("crouch");
  sim.step();
  return sim;
}

describe("slide boost", () => {
  it("adds slideSpeedBoost on top of the sprint, up to the cap", () => {
    const sim = slideFromSprint();
    expect(sim.p.sliding).toBe(true);
    const want = Math.min(MOVE.sprintSpeed + MOVE.slideSpeedBoost, MOVE.slideSpeedBoostCap);
    // one frame of friction after the boost
    expect(sim.p.speed).toBeGreaterThan(want - 0.2);
    expect(sim.p.speed).toBeLessThanOrEqual(want + 1e-9);
  });

  it("gives no second boost inside the cooldown, counted from the last entry", () => {
    const sim = slideFromSprint();
    sim.run(0.3);
    sim.input.release("crouch");
    sim.run(0.3);
    const before = sim.p.speed;
    sim.input.hold("crouch");
    sim.step();
    expect(sim.p.sliding).toBe(true);
    expect(sim.p.speed).toBeLessThanOrEqual(before);
  });
});

describe("slide friction", () => {
  it("is the closed form of the friction law (against a 100 kHz Euler integration)", () => {
    for (const v0 of [MOVE.slideExcessAbove * 1.4, MOVE.slideExcessAbove * 1.05, MOVE.slideExcessAbove * 0.7]) {
      let v = v0;
      const h = 1e-5;
      for (let t = 0; t < 0.5 - 1e-12; t += h) v = Math.max(0, v - (MOVE.slideDecel + MOVE.slideExcessDecayRate * Math.max(0, v - MOVE.slideExcessAbove)) * h);
      expect(slideDecay(v0, 0.5)).toBeCloseTo(v, 3);
    }
  });

  it("has the same speed a second into the slide at 30, 60 and 144 fps", () => {
    // the speed, not the place: the closed form makes the speed exact at any step, where the place still carries the
    // ordinary error of stepping a position (which the sprint before the slide has too)
    const speeds = [30, 60, 144].map((fps) => slideFromSprint(fps).run(0.9).p.speed);
    expect(speeds[0]).toBeCloseTo(speeds[2], 1);
    expect(speeds[1]).toBeCloseTo(speeds[2], 1);
  });

  it("holds its speed on the break-even slope", () => {
    const a = slideBreakEvenAngle(MOVE.slideExcessAbove * 0.5);
    expect(a).toBeGreaterThan(0);
    expect(Math.sin(a) * MOVE.gravity).toBeCloseTo(MOVE.slideDecel, 6);
  });
});

describe("slide jump", () => {
  it("keeps the slide's speed when it waits out the grace time", () => {
    const sim = slideFromSprint();
    sim.run(MOVE.slideJumpGraceTime + 0.02);
    const v = sim.p.speed;
    sim.input.tap("jump");
    sim.step();
    expect(sim.p.onGround).toBe(false);
    expect(sim.p.speed).toBeGreaterThan(Math.min(v, MOVE.sprintSpeed) - 0.2);
  });
});
