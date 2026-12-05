// Career stats: a frame's play adds to the totals, the top speed only rises, and only landed moves are counted.
import { describe, expect, it } from "vitest";
import { accumulate, countMove, emptyStats, statRows } from "../src/game/stats";

describe("career stats", () => {
  it("adds distance, time and air time frame by frame, and keeps the top speed", () => {
    const s = emptyStats();
    accumulate(s, 0.5, 14, true);
    accumulate(s, 0.5, 16, false);
    accumulate(s, 1, 2, true);
    expect(s.distance).toBeCloseTo(17, 6);
    expect(s.playTime).toBeCloseTo(2, 6);
    expect(s.airTime).toBeCloseTo(0.5, 6);
    expect(s.topSpeed).toBe(16);
  });

  it("lists the totals first and the moves most-landed first", () => {
    const s = emptyStats();
    countMove(s, "WALLBOUNCE");
    countMove(s, "SUPERGLIDE");
    countMove(s, "SUPERGLIDE");
    const rows = statRows(s);
    expect(rows.slice(0, 4).map((r) => r[0])).toEqual(["Distance", "Time played", "Time in the air", "Top speed"]);
    expect(rows[4]).toEqual(["Superglide", "2"]);
    expect(rows[5]).toEqual(["Wallbounce", "1"]);
  });
});
