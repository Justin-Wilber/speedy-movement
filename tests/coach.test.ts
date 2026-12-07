// The coach's side of the contract with Claude: the report it sends is built correctly from a run, the brief it sends
// names every move the controller can report (so a new move cannot reach the coach unexplained), and the reply's
// schema takes a well-formed answer and refuses a broken one. The API itself is exercised by the end-to-end suite,
// against a stand-in that checks what the page sent.
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { CoachAdvice, reportMessage, SYSTEM } from "../src/coach/coach";
import { buildReport } from "../src/coach/report";
import { emptyStats } from "../src/game/stats";
import cfg from "../src/config/coach.json";

const finished = { time: 61.237, rank: "A", best: 63.5, newBest: true, place: 1, of: 3, age: 0 };
const splits = [
  { name: "WALL", time: 4.111, best: 4.5 },
  { name: "VENT", time: 9.0, best: 8.2 },
  { name: "CLIMB", time: 15.25, best: null },
];
const log = [
  { name: "SLIDE JUMP", detail: "", good: true, at: 1 },
  { name: "SLIDE JUMP", detail: "", good: true, at: 2 },
  { name: "SUPERGLIDE MISS", detail: "crouch 3 frames after jump (needs exactly 1)", good: false, at: 3 },
  { name: "SUPERGLIDE MISS", detail: "crouch 3 frames after jump (needs exactly 1)", good: false, at: 4 },
  { name: "DEADSLIDE", detail: "no slide boost (2 s cooldown)", good: false, at: 5 },
];

describe("the coach's report", () => {
  const career = { ...emptyStats(), playTime: 600, airTime: 150, topSpeed: 21.456, moves: { "SLIDE JUMP": 40, SUPERGLIDE: 3 } };
  const r = buildReport("THE RUN", finished, splits, log, career);

  it("carries the time, rank and placing, rounded to the hundredth", () => {
    expect(r).toMatchObject({ course: "THE RUN", time: 61.24, rank: "A", previousBest: 63.5, newBest: true, place: 1 });
  });

  it("puts each split against the best, positive where it was slower", () => {
    expect(r.splits.map((s) => s.vsBest)).toEqual([-0.39, 0.8, null, -2.26]);
    expect(r.splits.at(-1)).toMatchObject({ at: "FINISH", time: 61.24 });
  });

  it("counts the moves landed, and groups each miss with its reason, the most frequent first", () => {
    expect(r.landed).toEqual({ "SLIDE JUMP": 2 });
    expect(r.missed).toEqual([
      { move: "SUPERGLIDE MISS", reason: "crouch 3 frames after jump (needs exactly 1)", times: 2 },
      { move: "DEADSLIDE", reason: "no slide boost (2 s cooldown)", times: 1 },
    ]);
  });

  it("keeps at most the configured number of distinct misses", () => {
    const many = Array.from({ length: 40 }, (_, i) => ({ name: "NO WALL", detail: `reason ${i}`, good: false, at: i }));
    expect(buildReport("THE RUN", finished, splits, many, career).missed).toHaveLength(cfg.maxMisses);
  });

  it("sums up the career: minutes, top speed, the share of time in the air", () => {
    expect(r.career).toEqual({ minutesPlayed: 10, topSpeed: 21.46, airShare: 0.25, movesLanded: { "SLIDE JUMP": 40, SUPERGLIDE: 3 } });
  });

  it("goes to the model as JSON it can read back", () => {
    expect(JSON.parse(reportMessage(r).replace(/^My run:\n/, ""))).toEqual(r);
  });
});

describe("the coach's brief", () => {
  it("explains every named move and miss the controller can report", () => {
    const src = readFileSync(join(__dirname, "..", "src", "core", "player.ts"), "utf8");
    const names = new Set([...src.matchAll(/tech\("([A-Z][A-Z ]+)"/g)].map((m) => m[1]));
    expect(names.size).toBeGreaterThan(15);
    for (const n of names) expect(SYSTEM, `the brief does not mention ${n}`).toContain(n);
  });

  it("asks for the configured number of tips", () => {
    expect(SYSTEM).toContain(`exactly ${cfg.tips} tips`);
  });
});

describe("the coach's reply", () => {
  it("accepts a well-formed answer", () => {
    const ok = { summary: "Clean run.", tips: [{ title: "Earlier slide", where: "VENT", detail: "Slide a step sooner.", drill: "The slide ramp in the lab" }] };
    expect(CoachAdvice.safeParse(ok).success).toBe(true);
  });

  it("refuses an answer missing a field", () => {
    expect(CoachAdvice.safeParse({ summary: "x", tips: [{ title: "y", detail: "z" }] }).success).toBe(false);
  });
});
