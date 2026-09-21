// Jumps: the apex is exact at any frame rate (trapezoidal gravity), coyote time, fatigue, and the extra jump.
import { describe, expect, it, beforeEach } from "vitest";
import { MOVE } from "../src/core/movement";
import { EXTRA } from "../src/core/movement";
import { Script, Sim, spawn, world } from "./helpers/sim";

beforeEach(() => world());

/** the highest the feet get after one jump from standing, at `fps` */
function apex(fps: number): number {
  const sim = new Sim(spawn(), new Script(), fps);
  sim.run(0.5);
  sim.input.tap("jump");
  let top = 0;
  sim.run(2, (s) => {
    top = Math.max(top, s.p.pos.y);
  });
  return top;
}

describe("jump height", () => {
  it("peaks at jumpHeight at 30, 60, 144 and 240 fps", () => {
    // sampled once a frame the peak can fall between frames: within half a frame's travel at the top
    for (const fps of [30, 60, 144, 240]) {
      const slack = (MOVE.gravity / fps ** 2) * 2;
      expect(apex(fps)).toBeGreaterThan(MOVE.jumpHeight - slack);
      expect(apex(fps)).toBeLessThanOrEqual(MOVE.jumpHeight + 1e-9);
    }
  });
});

describe("coyote time", () => {
  it("still jumps just after walking off a ledge", () => {
    // a 3 m platform ending at z = -2; walk off it forward (-z)
    world([[-5, 5, -2, 5, 0, 3]]);
    const sim = new Sim(spawn(0, 3, 0), new Script().hold("forward"), 120);
    sim.until((s) => !s.p.onGround);
    sim.run(MOVE.jumpGracePeriod / 2);
    const y = sim.p.pos.y;
    sim.input.tap("jump");
    sim.step();
    expect(sim.p.vel.y).toBeGreaterThan(0);
    expect(sim.p.pos.y).toBeGreaterThan(y - 0.05);
  });
});

describe("jump fatigue", () => {
  it("cuts a jump straight off a landing to a fraction of its height", () => {
    const sim = new Sim(spawn(), new Script(), 120);
    sim.run(0.3);
    sim.input.tap("jump");
    sim.step();
    sim.until((s) => s.p.onGround);
    sim.input.tap("jump");
    let top = 0;
    sim.run(1.5, (s) => {
      top = Math.max(top, s.p.pos.y);
    });
    expect(top).toBeLessThan(MOVE.jumpHeight * 0.5);
    expect(top).toBeGreaterThan(MOVE.jumpHeight * MOVE.antiMultiJumpHeightFrac * 0.9);
  });
});

describe("double jump", () => {
  it("replaces the fall with a fresh jump of its own height at the top", () => {
    const sim = new Sim(spawn(), new Script(), 120);
    sim.run(0.3);
    sim.input.tap("jump");
    sim.step();
    sim.until((s) => s.p.vel.y <= 0);
    const first = sim.p.pos.y;
    sim.input.tap("jump");
    let top = 0;
    sim.run(2, (s) => {
      top = Math.max(top, s.p.pos.y);
    });
    expect(top).toBeCloseTo(first + EXTRA.doubleJump.height, 1);
  });

  it("is spent until the ground gives it back", () => {
    const sim = new Sim(spawn(), new Script(), 120);
    sim.run(0.3);
    sim.input.tap("jump");
    sim.step();
    sim.run(0.3);
    sim.input.tap("jump");
    sim.step();
    sim.run(0.2);
    const vy = sim.p.vel.y;
    sim.input.tap("jump");
    sim.step();
    expect(sim.p.vel.y).toBeLessThan(vy);
  });
});
