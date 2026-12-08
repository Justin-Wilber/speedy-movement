// The leaderboards: each course's ten fastest finishes, kept in this browser.
//
// A finish goes into its course's board in time order; the board keeps its top ten and says where the new time
// landed, which the finish card shows ("#2 OF 7") and the menu's Leaderboards page lists. The board logic is a pure
// function (insertTime) so the tests can hold its ordering and its cut without a browser; storage is a thin, guarded
// wrapper round it, because a private window or blocked site data must cost the board, never the game.

import { recordAttempt } from "./history";

/** one finish on a board */
export interface BoardEntry {
  /** seconds, start line to finish line */
  time: number;
  /** the rank the time earned (S to C for THE RUN), or "-" where a course has no ranks */
  rank: string;
  /** when it was set, as an ISO date (YYYY-MM-DD) */
  date: string;
}

/** how many finishes a board keeps */
export const BOARD_SIZE = 10;

const KEY = "speedy.board.";

/**
 * A board with this finish in it: sorted fastest first, cut to BOARD_SIZE. `place` is where it landed, 1-based, or null
 * when it was too slow to make the board. A tie goes below the time already there: the earlier finish keeps its place.
 */
export function insertTime(board: readonly BoardEntry[], entry: BoardEntry): { board: BoardEntry[]; place: number | null } {
  const at = board.findIndex((e) => entry.time < e.time);
  const index = at === -1 ? board.length : at;
  const next = [...board.slice(0, index), entry, ...board.slice(index)].slice(0, BOARD_SIZE);
  return { board: next, place: index < BOARD_SIZE ? index + 1 : null };
}

/** a course's board from storage; empty when there is none, or no storage, or what is there is not a board */
export function readBoard(id: string): BoardEntry[] {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY + id) ?? "[]") as unknown;
    if (!Array.isArray(raw)) return [];
    return raw.filter((e): e is BoardEntry => !!e && typeof e.time === "number" && Number.isFinite(e.time) && typeof e.rank === "string").slice(0, BOARD_SIZE);
  } catch {
    return [];
  }
}

/** record a finish on its course's board; where it landed (1-based), or null if it missed the top ten */
export function recordTime(id: string, time: number, rank: string, now = new Date()): { board: BoardEntry[]; place: number | null } {
  const result = insertTime(readBoard(id), { time, rank, date: now.toISOString().slice(0, 10) });
  // every finish also goes into the course's history, which the Progress page charts
  recordAttempt(id, time, now.getTime());
  try {
    localStorage.setItem(KEY + id, JSON.stringify(result.board));
  } catch {
    // no storage here: the board lasts this visit, and the finish card still shows the place it earned
  }
  return result;
}
