// A finished race as the AI coach reads it (src/coach/coach.ts), and the player's API key. Kept apart from the coach
// itself so that the game, which builds a report at every finish, never loads the coach's schema library or the API
// client: those come in only when the coach is asked.
import cfg from "../config/coach.json";
import type { CourseHud, TechLine } from "../ui/hud";
import type { CareerStats } from "../game/stats";

/** what one finished race tells the coach */
export interface RunReport {
  course: string;
  time: number;
  rank: string;
  /** the best before this run, and whether this run beat it */
  previousBest: number | null;
  newBest: boolean;
  /** where it landed on the course's top ten, if it made it */
  place: number | null;
  /** each room or gate: when you reached it, and your best there (seconds from the start) */
  splits: Array<{ at: string; time: number; best: number | null; vsBest: number | null }>;
  /** named moves landed this run, and how often */
  landed: Record<string, number>;
  /** each miss or penalty this run, with the controller's reason, the most frequent first */
  missed: Array<{ move: string; reason: string; times: number }>;
  /** the player's whole history, for context: how experienced they are */
  career: { minutesPlayed: number; topSpeed: number; airShare: number; movesLanded: Record<string, number> };
}

/** the run's report, from the finish card, the splits and the tech line logged while the clock ran */
export function buildReport(course: string, finished: NonNullable<CourseHud["finished"]>, splits: CourseHud["splits"], log: TechLine[], career: CareerStats): RunReport {
  const r2 = (v: number) => Math.round(v * 100) / 100;
  const landed: Record<string, number> = {};
  const misses = new Map<string, { move: string; reason: string; times: number }>();
  for (const t of log) {
    if (t.good) landed[t.name] = (landed[t.name] ?? 0) + 1;
    else {
      const k = `${t.name}|${t.detail}`;
      const m = misses.get(k) ?? { move: t.name, reason: t.detail, times: 0 };
      m.times++;
      misses.set(k, m);
    }
  }
  return {
    course,
    time: r2(finished.time),
    rank: finished.rank,
    previousBest: finished.best === null ? null : r2(finished.best),
    newBest: finished.newBest,
    place: finished.place,
    // every split the clock passed, then the finish itself (its best is the course's best time)
    splits: [...splits, ...(splits.length && splits[splits.length - 1].time >= finished.time - 1e-6 ? [] : [{ name: "FINISH", time: finished.time, best: finished.best }])].map((s) => ({
      at: s.name,
      time: r2(s.time),
      best: s.best === null ? null : r2(s.best),
      vsBest: s.best === null ? null : r2(s.time - s.best),
    })),
    landed,
    missed: [...misses.values()].sort((a, b) => b.times - a.times).slice(0, cfg.maxMisses),
    career: {
      minutesPlayed: Math.round(career.playTime / 60),
      topSpeed: r2(career.topSpeed),
      airShare: career.playTime > 0 ? r2(career.airTime / career.playTime) : 0,
      movesLanded: Object.fromEntries(Object.entries(career.moves).sort((a, b) => b[1] - a[1]).slice(0, 10)),
    },
  };
}

/** the key, kept in this browser only */
const KEY = "speedy.coach.key";
export function savedKey(): string {
  try {
    return localStorage.getItem(KEY) ?? "";
  } catch {
    return "";
  }
}
export function saveKey(k: string): void {
  try {
    if (k) localStorage.setItem(KEY, k);
    else localStorage.removeItem(KEY);
  } catch {
    // no storage: the key lasts this page
  }
}
