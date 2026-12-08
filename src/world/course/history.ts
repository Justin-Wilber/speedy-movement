// Every finish, not just the fastest ten: the history behind the Progress page. The leaderboard answers "what is my
// best"; the history answers "am I getting better", which needs every attempt in order. Each course keeps its last
// HISTORY_SIZE finishes (a few hundred numbers, a few kilobytes), and the summary is a pure function so the tests can
// hold its arithmetic without a browser.

export interface Attempt {
  /** seconds */
  time: number;
  /** when, as epoch milliseconds (finishes on one day stay in order) */
  at: number;
}

/** how many finishes a course keeps */
export const HISTORY_SIZE = 500;
const KEY = "speedy.history.";

/** a course's finishes, oldest first; empty when there are none, no storage, or what is stored is not a history */
export function readHistory(id: string): Attempt[] {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY + id) ?? "[]") as unknown;
    if (!Array.isArray(raw)) return [];
    return raw.filter((a): a is Attempt => !!a && Number.isFinite(a.time) && Number.isFinite(a.at)).slice(-HISTORY_SIZE);
  } catch {
    return [];
  }
}

/** a history with one more finish, cut to the newest HISTORY_SIZE */
export function appendAttempt(h: readonly Attempt[], a: Attempt): Attempt[] {
  return [...h, a].slice(-HISTORY_SIZE);
}

export function recordAttempt(id: string, time: number, at = Date.now()): void {
  try {
    localStorage.setItem(KEY + id, JSON.stringify(appendAttempt(readHistory(id), { time, at })));
  } catch {
    // no storage: the attempt is not kept, the game goes on
  }
}

export interface Progress {
  attempts: number;
  best: number | null;
  /** the median of the last ten: what a typical run is now, robust to one great or one bad run */
  recentMedian: number | null;
  /** the median of the first ten, for the comparison */
  firstMedian: number | null;
  /** how much faster a typical run is now than at the start (0.12 = 12% faster), once there are 20 finishes */
  improvement: number | null;
  /** each attempt with the best so far at that point, for the chart */
  series: Array<{ time: number; bestSoFar: number }>;
}

const median = (xs: number[]): number | null => {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

/** what the Progress page shows for one course */
export function summarize(h: readonly Attempt[]): Progress {
  let best = Infinity;
  const series = h.map((a) => {
    best = Math.min(best, a.time);
    return { time: a.time, bestSoFar: best };
  });
  const times = h.map((a) => a.time);
  const recentMedian = median(times.slice(-10));
  const firstMedian = median(times.slice(0, 10));
  return {
    attempts: h.length,
    best: h.length ? best : null,
    recentMedian,
    firstMedian,
    improvement: h.length >= 20 && firstMedian && recentMedian !== null ? (firstMedian - recentMedian) / firstMedian : null,
    series,
  };
}
