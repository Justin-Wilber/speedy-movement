// The collision grid must never leave out a box that a brute-force scan would find: every query's answer is a
// superset of the true overlaps, and every box once.
import { describe, expect, it, beforeEach } from "vitest";
import * as THREE from "three";
import { WORLD_SOLIDS, solidFrom, type Solid } from "../src/core/solids";
import { solidsIn, solidsAlong } from "../src/core/solidgrid";

/** a seeded generator, so a failure can be replayed */
function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

beforeEach(() => {
  WORLD_SOLIDS.length = 0;
  const r = rng(7);
  for (let i = 0; i < 4000; i++) {
    const x = (r() - 0.5) * 400;
    const z = (r() - 0.5) * 400;
    const w = r() < 0.02 ? 150 : 0.2 + r() * 12;
    const d = r() < 0.02 ? 150 : 0.2 + r() * 12;
    const y = r() * 40;
    WORLD_SOLIDS.push(solidFrom(x, x + w, z, z + d, y, y + 0.5 + r() * 10));
  }
});

const overlaps = (s: Solid, minX: number, maxX: number, minZ: number, maxZ: number) => s.maxX > minX && s.minX < maxX && s.maxZ > minZ && s.minZ < maxZ;

describe("solidsIn", () => {
  it("finds every box a rectangle overlaps, each once", () => {
    const r = rng(11);
    for (let q = 0; q < 300; q++) {
      const x = (r() - 0.5) * 420;
      const z = (r() - 0.5) * 420;
      const w = r() * 20;
      const got = solidsIn(x, x + w, z, z + w);
      expect(new Set(got).size).toBe(got.length);
      for (const s of WORLD_SOLIDS) if (overlaps(s, x, x + w, z, z + w)) expect(got).toContain(s);
    }
  });

  it("rebuilds itself when the list changes", () => {
    solidsIn(0, 1, 0, 1);
    const fresh = solidFrom(1000, 1001, 1000, 1001, 0, 1);
    WORLD_SOLIDS.push(fresh);
    expect(solidsIn(1000, 1001, 1000, 1001)).toContain(fresh);
  });
});

describe("solidsAlong", () => {
  it("finds every box a ray passes through", () => {
    const r = rng(13);
    const dir = new THREE.Vector3();
    for (let q = 0; q < 200; q++) {
      const p0 = new THREE.Vector3((r() - 0.5) * 300, r() * 30, (r() - 0.5) * 300);
      dir.set(r() - 0.5, (r() - 0.5) * 0.3, r() - 0.5).normalize();
      const len = 5 + r() * 120;
      const got = new Set(solidsAlong(p0, dir, len));
      for (const s of WORLD_SOLIDS) {
        // the ray's shadow on the ground against the box's footprint, sampled finely
        let hit = false;
        for (let t = 0; t <= len && !hit; t += 0.05) hit = overlaps(s, p0.x + dir.x * t - 1e-9, p0.x + dir.x * t + 1e-9, p0.z + dir.z * t - 1e-9, p0.z + dir.z * t + 1e-9);
        if (hit) expect(got.has(s)).toBe(true);
      }
    }
  });
});
