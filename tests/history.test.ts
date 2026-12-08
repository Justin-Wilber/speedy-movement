// The Progress page's numbers: every finish kept in order and cut to the newest few hundred, the best so far that only
// ever drops, a typical run as the median of ten (one fluke cannot move it), and the improvement only once there are
// twenty finishes to compare.
import { describe, expect, it } from "vitest";
import { appendAttempt, HISTORY_SIZE, summarize, type Attempt } from "../src/world/course/history";

const runs = (times: number[]): Attempt[] => times.map((time, i) => ({ time, at: i }));

describe("the history", () => {
  it("keeps finishes in order and only the newest HISTORY_SIZE", () => {
    let h: Attempt[] = [];
    for (let i = 0; i < HISTORY_SIZE + 5; i++) h = appendAttempt(h, { time: i, at: i });
    expect(h).toHaveLength(HISTORY_SIZE);
    expect(h[0].time).toBe(5);
    expect(h.at(-1)!.time).toBe(HISTORY_SIZE + 4);
  });
});

describe("the summary", () => {
  it("is empty with no finishes", () => {
    expect(summarize([])).toEqual({ attempts: 0, best: null, recentMedian: null, firstMedian: null, improvement: null, series: [] });
  });

  it("tracks the best so far, which only drops", () => {
    expect(summarize(runs([60, 55, 58, 50, 52])).series.map((s) => s.bestSoFar)).toEqual([60, 55, 55, 50, 50]);
  });

  it("takes a typical run as a median, so one fluke cannot move it", () => {
    const p = summarize(runs([50, 50, 50, 50, 50, 50, 50, 50, 50, 10]));
    expect(p.best).toBe(10);
    expect(p.recentMedian).toBe(50);
  });

  it("gives the improvement only from twenty finishes on", () => {
    expect(summarize(runs(Array(19).fill(60))).improvement).toBeNull();
    const p = summarize(runs([...Array(10).fill(80), ...Array(10).fill(60)]));
    expect(p.firstMedian).toBe(80);
    expect(p.recentMedian).toBe(60);
    expect(p.improvement).toBeCloseTo(0.25);
  });
});
