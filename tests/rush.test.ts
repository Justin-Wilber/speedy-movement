// CITY RUSH's route is reachable: each checkpoint's pad, ridden by the real controller against the real city collision,
// puts you down inside that checkpoint's gate; and the start/finish spot has room to stand. The route was generated from
// these same rides (tools/rush-route.ts); this holds it there when the city or the movement changes.
import { describe, expect, it, beforeAll } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import route from "../src/config/rush.json";
import { parseSolids, type CityMeta } from "../src/world/city/citydata";
import { WORLD_SOLIDS, solidFrom } from "../src/core/solids";
import { FLOORS } from "../src/core/floors";
import { ZIPLINES } from "../src/core/traversal";
import { Player } from "../src/core/player";
import { stepPads, newPadState } from "../src/core/pads";

const meta = JSON.parse(readFileSync(join(__dirname, "..", "public", "city", "city.json"), "utf8")) as CityMeta;

beforeAll(() => {
  const bin = readFileSync(join(__dirname, "..", "public", "city", "solids.bin"));
  const b = parseSolids(bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength));
  WORLD_SOLIDS.length = 0;
  FLOORS.length = 0;
  ZIPLINES.length = 0;
  for (let i = 0; i < b.length; i += 6) WORLD_SOLIDS.push(solidFrom(b[i], b[i + 1], b[i + 2], b[i + 3], b[i + 4], b[i + 5]));
  FLOORS.push(...meta.floors);
});

const still = { held: () => false, pressedNow: () => false };

describe("CITY RUSH route", () => {
  it.each(route.checkpoints.map((c) => [c.name, c] as const))("%s: its pad lands you inside the gate", (_name, c) => {
    const pad = meta.pads.find((p) => Math.abs(p.x - c.pad.x) < 0.11 && Math.abs(p.z - c.pad.z) < 0.11)!;
    expect(pad).toBeTruthy();
    const H = meta.half;
    const p = new Player({ minX: -H, maxX: H, minZ: -H, maxZ: H });
    p.teleport(pad.x + 0.3, pad.y ?? 0, pad.z + 0.3, 0);
    const s = newPadState();
    const dt = 1 / 120;
    let t = 0;
    let landedIn = false;
    for (let i = 0; i < 1200 && !landedIn; i++) {
      t += dt;
      p.update(dt, t, still);
      stepPads([pad], s, p, t);
      landedIn = p.onGround && Math.hypot(p.pos.x - c.x, p.pos.z - c.z) < route.radius && Math.abs(p.pos.y - c.y) < route.height;
    }
    expect(landedIn).toBe(true);
  });

  it("starts and finishes on a spot with room to stand", () => {
    const { x, z } = route.start;
    const r = 0.6;
    expect(WORLD_SOLIDS.some((s) => x + r > s.minX && x - r < s.maxX && z + r > s.minZ && z - r < s.maxZ && s.base < 2 && s.top > 0.3)).toBe(false);
    expect([route.finish.x, route.finish.z]).toEqual([x, z]);
  });
});
