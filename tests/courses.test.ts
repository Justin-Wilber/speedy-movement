// The courses' rooms proved on the real controller and the real geometry: each room passes with its move and not with
// the move before it. The geometry is built exactly as the game builds it, with a builder that only collects colliders.
import { describe, expect, it, beforeEach } from "vitest";
import { WORLD_SOLIDS } from "../src/core/solids";
import { buildCompound, makeBuilder, type CourseLayout } from "../src/world/course/course";
import { TUTORIAL, JUMP, DOUBLE, OX } from "../src/world/course/tutorial";
import { THE_RUN, VENT, RUN_X } from "../src/world/course/therun";
import { Script, Sim, spawn, world } from "./helpers/sim";
import * as THREE from "three";
import { Courses } from "../src/world/course/courses";

function build(L: CourseLayout): void {
  world();
  const b = makeBuilder(L, null);
  buildCompound(L, b, null);
  L.build(b);
}

/** run from `fromZ` along +z in a bay at x, jumping at `jumpZ` and again `second` seconds later if given; the highest
 *  floor stood on by the end */
function runAndJump(x: number, fromZ: number, jumpZ: number, second: number | null, seconds = 2.5): number {
  const sim = new Sim(spawn(x, 0, fromZ, 180), new Script().hold("forward"), 120);
  sim.until((s) => s.p.pos.z >= jumpZ, 5);
  sim.input.tap("jump");
  if (second !== null) {
    sim.run(second);
    sim.input.tap("jump");
  }
  let best = 0;
  sim.run(seconds, (s) => {
    if (s.p.onGround) best = Math.max(best, s.p.pos.y);
  });
  return best;
}

describe("training", () => {
  beforeEach(() => build(TUTORIAL));

  it("built its colliders", () => {
    expect(WORLD_SOLIDS.length).toBeGreaterThan(50);
  });

  it("JUMP: a jump gets onto the ledge", () => {
    const top = runAndJump(OX, JUMP.entryZ + 1, JUMP.ledge.z0 - 2.2, null);
    expect(top).toBeCloseTo(JUMP.ledge.top, 3);
  });

  it("DOUBLE JUMP: one jump does not get onto the ledge, two do", () => {
    const one = runAndJump(OX, DOUBLE.entryZ + 1, DOUBLE.ledge.z0 - 2.5, null);
    expect(one).toBeLessThan(DOUBLE.ledge.top - 0.5);
    const two = runAndJump(OX, DOUBLE.entryZ + 1, DOUBLE.ledge.z0 - 3.5, 0.3);
    expect(two).toBeCloseTo(DOUBLE.ledge.top, 3);
  });
});

describe("THE RUN", () => {
  beforeEach(() => build(THE_RUN));

  it("VENT: standing does not fit through the slot; a slide does", () => {
    const slotX = (VENT.slot[0] + VENT.slot[1]) / 2 + RUN_X;
    const stand = new Sim(spawn(slotX, 0, VENT.entryZ + 1, 180), new Script().hold("forward"), 120);
    stand.run(2);
    expect(stand.p.pos.z).toBeLessThan(VENT.z0);
    const slide = new Sim(spawn(slotX, 0, VENT.entryZ + 1, 180), new Script().hold("forward"), 120);
    slide.until((s) => s.p.pos.z >= VENT.z0 - 3, 3);
    slide.input.hold("crouch");
    slide.run(1.5);
    expect(slide.p.pos.z).toBeGreaterThan(VENT.z1);
  });
});

describe("training's steps", () => {
  it("stays on its first room until its move is done, with nothing held", () => {
    world();
    const courses = new Courses(new THREE.Group(), false);
    const sim = new Sim(spawn(), new Script(), 60);
    courses.start("training", sim.p, 0);
    for (let i = 0; i < 120; i++) {
      sim.step();
      courses.update(sim.t, sim.dt, sim.p, sim.input);
    }
    expect(courses.tutorialHud(sim.t, sim.p)?.step).toBe(1);
  });
});
