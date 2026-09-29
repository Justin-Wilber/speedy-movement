// The city's baked data is whole and consistent: the binary parses to the count the JSON says, every rope and pad is
// inside the play area, and every pad stands on something.
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parseSolids, type CityMeta } from "../src/world/city/citydata";

const dir = join(__dirname, "..", "public", "city");
const meta = JSON.parse(readFileSync(join(dir, "city.json"), "utf8")) as CityMeta;
const bin = readFileSync(join(dir, "solids.bin"));
const boxes = parseSolids(bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength));

describe("city data", () => {
  it("has as many boxes as its meta says, each the right way round", () => {
    expect(boxes.length / 6).toBe(meta.boxes);
    for (let i = 0; i < boxes.length; i += 6) {
      expect(boxes[i + 1]).toBeGreaterThanOrEqual(boxes[i]);
      expect(boxes[i + 3]).toBeGreaterThanOrEqual(boxes[i + 2]);
      expect(boxes[i + 5]).toBeGreaterThanOrEqual(boxes[i + 4]);
    }
  });

  it("refuses a file that is not a solids file", () => {
    expect(() => parseSolids(new ArrayBuffer(16))).toThrow();
  });

  it("keeps every rope end, pad and spawn inside the play area", () => {
    const H = meta.half + 1;
    const inside = (x: number, z: number) => Math.abs(x) <= H && Math.abs(z) <= H;
    for (const r of meta.ropes) expect(inside(r.a[0], r.a[2]) && inside(r.b[0], r.b[2])).toBe(true);
    for (const p of meta.pads) expect(inside(p.x, p.z)).toBe(true);
    for (const d of meta.districts) for (const [x, z] of d.spawns) expect(inside(x, z)).toBe(true);
  });

  it("stands every pad on a floor: the ground, or a box's top within a few centimetres", () => {
    for (const p of meta.pads) {
      const y = p.y ?? 0;
      if (y <= 0.05) continue;
      let found = false;
      for (let i = 0; i < boxes.length && !found; i += 6) {
        found = p.x >= boxes[i] && p.x <= boxes[i + 1] && p.z >= boxes[i + 2] && p.z <= boxes[i + 3] && Math.abs(boxes[i + 5] - y) < 0.05;
      }
      expect(found).toBe(true);
    }
  });
});
