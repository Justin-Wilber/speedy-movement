// The leaderboard's ordering and its cut: fastest first, ten kept, a tie below the time already there.
import { describe, expect, it } from "vitest";
import { insertTime, BOARD_SIZE, type BoardEntry } from "../src/world/course/leaderboard";

const e = (time: number): BoardEntry => ({ time, rank: "-", date: "2026-12-01" });

describe("leaderboard", () => {
  it("puts a time in order and says where it landed", () => {
    const { board, place } = insertTime([e(40), e(45), e(50)], e(44));
    expect(board.map((x) => x.time)).toEqual([40, 44, 45, 50]);
    expect(place).toBe(2);
  });

  it("keeps the ten fastest, and a time slower than all ten misses the board", () => {
    const full = Array.from({ length: BOARD_SIZE }, (_, i) => e(40 + i));
    expect(insertTime(full, e(99))).toMatchObject({ place: null });
    const faster = insertTime(full, e(39));
    expect(faster.place).toBe(1);
    expect(faster.board).toHaveLength(BOARD_SIZE);
    expect(faster.board.at(-1)!.time).toBe(48);
  });

  it("lets the earlier finish keep its place on a tie", () => {
    expect(insertTime([e(40), e(42)], e(42)).place).toBe(3);
  });
});
