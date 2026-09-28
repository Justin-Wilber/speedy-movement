// The abilities move the real controller: how far a DASH goes and where it stops, the cooldown, and what does not
// spend it.
import { describe, expect, it, beforeEach } from "vitest";
import * as THREE from "three";
import cfg from "../src/config/abilities.json";
import { MOVE } from "../src/core/movement";
import { Abilities } from "../src/abilities/abilities";
import { AbilityRuntime, type AbilityEvent } from "../src/abilities/runtime";
import { Script, Sim, spawn, world } from "./helpers/sim";

beforeEach(() => world());

function rig(id: "dash" | "slam" | "leap" | "grapple") {
  const sim = new Sim(spawn(), new Script(), 120);
  sim.run(0.2);
  const slots = new Abilities();
  slots.equipped = id;
  const rt = new AbilityRuntime(sim.p, slots);
  const events: AbilityEvent[] = [];
  rt.onEvent = (e) => events.push(e);
  const use = () => {
    const eye = sim.p.eyePosition().clone();
    const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(sim.p.orientation());
    rt.use(sim.t, eye, fwd);
  };
  return { sim, slots, rt, events, use };
}

describe("DASH", () => {
  it("blinks its distance along the look in the open, less a body and a half", () => {
    const { sim, use } = rig("dash");
    const z0 = sim.p.pos.z;
    use();
    const went = z0 - sim.p.pos.z;
    expect(went).toBeGreaterThan(cfg.dash.distance - MOVE.radius * 1.5 - 1.01);
    expect(went).toBeLessThanOrEqual(cfg.dash.distance);
  });

  it("stops short of a wall", () => {
    const { sim, use } = rig("dash");
    world([[-10, 10, -12, -10, 0, 20]]);
    use();
    expect(sim.p.pos.z).toBeGreaterThan(-10 + MOVE.radius);
  });

  it("goes on cooldown, and refuses until it is back", () => {
    const { sim, use, events } = rig("dash");
    use();
    const z = sim.p.pos.z;
    use();
    expect(sim.p.pos.z).toBe(z);
    expect(events.at(-1)?.kind).toBe("refused");
    sim.run(cfg.dash.cooldown + 0.1);
    use();
    expect(sim.p.pos.z).toBeLessThan(z - 5);
  });

  it("keeps your momentum", () => {
    const { sim, use } = rig("dash");
    sim.input.hold("forward");
    sim.run(2);
    const v = sim.p.speed;
    use();
    sim.step();
    expect(sim.p.speed).toBeGreaterThan(v * 0.9);
  });
});

describe("GRAPPLE", () => {
  it("with nothing in reach is refused and not spent", () => {
    const { slots, use, events, sim } = rig("grapple");
    use();
    expect(events.at(-1)).toMatchObject({ kind: "refused" });
    expect(slots.left(sim.t)).toBe(0);
  });

  it("pulls you to the surface it hooks", () => {
    const { sim, use, rt } = rig("grapple");
    world([[-10, 10, -21, -20, 0, 30]]);
    use();
    for (let i = 0; i < 240 && rt.pull; i++) {
      sim.step();
      rt.step(sim.t);
    }
    expect(sim.p.pos.z).toBeLessThan(-20 + cfg.grapple.arrive + 1);
  });
});

describe("SLAM", () => {
  it("rises to its apex, hangs, and comes down hard", () => {
    const { sim, use, rt, events } = rig("slam");
    use();
    let top = 0;
    for (let i = 0; i < 1200 && !events.some((e) => e.kind === "slamLand"); i++) {
      sim.step();
      rt.step(sim.t);
      top = Math.max(top, sim.p.pos.y);
    }
    expect(top).toBeGreaterThan(cfg.slam.apex * 0.95);
    expect(top).toBeLessThan(cfg.slam.apex * 1.05);
    expect(events.map((e) => e.kind)).toEqual(["slamUp", "slamDown", "slamLand"]);
  });
});

describe("LEAP", () => {
  it("goes up its height and glides down slower than a fall", () => {
    const { sim, use, rt } = rig("leap");
    use();
    let top = 0;
    let glided = false;
    for (let i = 0; i < 2400 && !(glided && sim.p.onGround); i++) {
      sim.step();
      rt.step(sim.t);
      top = Math.max(top, sim.p.pos.y);
      if (sim.p.gliding) {
        glided = true;
        expect(sim.p.vel.y).toBeGreaterThanOrEqual(-cfg.leap.glide.diveFall - 1e-6);
      }
    }
    expect(glided).toBe(true);
    expect(top).toBeCloseTo(cfg.leap.height, 0);
  });
});
