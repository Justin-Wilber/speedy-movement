// Career stats: what you have done across every visit, kept in this browser. Distance run, time played, time in the air,
// your top speed, and a count of every named move the controller has seen you land (superglides, wallbounces, wall runs,
// slide jumps and the rest), shown on the menu's Stats page.
//
// The counting is a pure function of the body's state each frame (accumulate), so the tests can drive it without a
// page; saving is throttled to every few seconds and on leaving the page, and guarded, because a private window or
// blocked site data must cost the stats, never the game.

export interface CareerStats {
  /** metres covered across the ground and through the air (horizontal) */
  distance: number;
  /** seconds in play, and of those, seconds off the ground */
  playTime: number;
  airTime: number;
  /** the fastest horizontal speed reached, m/s */
  topSpeed: number;
  /** how many times each named move was landed (only the good ones: misses and penalties are not counted) */
  moves: Record<string, number>;
}

const KEY = "speedy.stats.v1";
/** seconds between saves */
const SAVE_EVERY = 5;

export const emptyStats = (): CareerStats => ({ distance: 0, playTime: 0, airTime: 0, topSpeed: 0, moves: {} });

/** one frame of play added to the stats: `speed` m/s across the ground for `dt` seconds */
export function accumulate(s: CareerStats, dt: number, speed: number, onGround: boolean): void {
  s.playTime += dt;
  s.distance += speed * dt;
  if (!onGround) s.airTime += dt;
  if (speed > s.topSpeed) s.topSpeed = speed;
}

/** a named move landed */
export function countMove(s: CareerStats, name: string): void {
  s.moves[name] = (s.moves[name] ?? 0) + 1;
}

/** the stats as the Stats page lists them: the totals, then every move landed, most first */
export function statRows(s: CareerStats): Array<[string, string]> {
  const mins = Math.floor(s.playTime / 60);
  const rows: Array<[string, string]> = [
    ["Distance", s.distance >= 1000 ? `${(s.distance / 1000).toFixed(2)} km` : `${Math.round(s.distance)} m`],
    ["Time played", mins >= 60 ? `${Math.floor(mins / 60)} h ${mins % 60} min` : `${mins} min`],
    ["Time in the air", `${Math.round(s.airTime)} s (${s.playTime > 0 ? Math.round((s.airTime / s.playTime) * 100) : 0}%)`],
    ["Top speed", `${s.topSpeed.toFixed(1)} m/s (${Math.round(s.topSpeed * 3.6)} km/h)`],
  ];
  for (const [name, n] of Object.entries(s.moves).sort((a, b) => b[1] - a[1])) rows.push([name.charAt(0) + name.slice(1).toLowerCase(), n.toLocaleString()]);
  return rows;
}

export class Stats {
  readonly data: CareerStats;
  private sinceSave = 0;

  constructor() {
    this.data = load();
    window.addEventListener("pagehide", () => this.save());
  }

  /** a frame of play: the body's speed and whether it is on the ground */
  tick(dt: number, speed: number, onGround: boolean): void {
    accumulate(this.data, dt, speed, onGround);
    this.sinceSave += dt;
    if (this.sinceSave >= SAVE_EVERY) this.save();
  }

  /** from the controller's tech feed: a landed move counts, a miss or penalty does not */
  onTech(name: string, good: boolean): void {
    if (good) countMove(this.data, name);
  }

  save(): void {
    this.sinceSave = 0;
    try {
      localStorage.setItem(KEY, JSON.stringify(this.data));
    } catch {
      // no storage: the stats last this visit
    }
  }
}

function load(): CareerStats {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? "null") as Partial<CareerStats> | null;
    if (!raw || typeof raw !== "object") return emptyStats();
    const s = emptyStats();
    for (const k of ["distance", "playTime", "airTime", "topSpeed"] as const) if (typeof raw[k] === "number" && Number.isFinite(raw[k])) s[k] = raw[k]!;
    if (raw.moves && typeof raw.moves === "object") for (const [k, v] of Object.entries(raw.moves)) if (typeof v === "number") s.moves[k] = v;
    return s;
  } catch {
    return emptyStats();
  }
}
