// Supportability: what a player can hand over when something goes wrong, and what a developer can see while it runs.
//
// - FrameStats keeps the last few seconds of frame times and gives percentiles, because an average hides the hitches a
//   player feels: a p99 of 40 ms is a stutter an average of 6 ms never shows.
// - ErrorLog catches every uncaught error and rejected promise, keeps the last few with their stacks, and tells the
//   page once, so it can offer the player a way to report it without a wall of alerts.
// - diagnostics() is the bundle: the build (version and commit), the browser and GPU, the settings, where the player
//   was, recent errors and the frame-time percentiles. It goes through redact() first: no API key or token ever
//   leaves in a report, whatever field it hides in.
declare const __APP_VERSION__: string;
declare const __APP_COMMIT__: string;

/** the build: injected by Vite (vite.config.ts), "dev" when run from source without it */
export const BUILD = {
  version: typeof __APP_VERSION__ === "string" ? __APP_VERSION__ : "dev",
  commit: typeof __APP_COMMIT__ === "string" ? __APP_COMMIT__ : "dev",
};

/** the value at share p (0..1) of a sorted list, by the nearest rank */
export function percentile(sorted: ArrayLike<number>, p: number): number {
  if (!sorted.length) return 0;
  const i = Math.min(sorted.length - 1, Math.max(0, Math.ceil(p * sorted.length) - 1));
  return sorted[i];
}

/** the last `size` frame times, in milliseconds */
export class FrameStats {
  private readonly ring: Float32Array;
  private n = 0;
  private at = 0;
  constructor(size = 600) {
    this.ring = new Float32Array(size);
  }
  push(ms: number): void {
    this.ring[this.at] = ms;
    this.at = (this.at + 1) % this.ring.length;
    this.n = Math.min(this.n + 1, this.ring.length);
  }
  /** frames counted, and the median, 95th and 99th percentile and the worst frame, in ms */
  summary(): { frames: number; p50: number; p95: number; p99: number; worst: number; fps: number } {
    const s = Array.from(this.ring.subarray(0, this.n)).sort((a, b) => a - b);
    const r = (v: number) => Math.round(v * 10) / 10;
    const p50 = percentile(s, 0.5);
    return { frames: this.n, p50: r(p50), p95: r(percentile(s, 0.95)), p99: r(percentile(s, 0.99)), worst: r(s[s.length - 1] ?? 0), fps: p50 > 0 ? Math.round(1000 / p50) : 0 };
  }
}

export interface LoggedError {
  message: string;
  stack: string;
  /** seconds since the page opened */
  at: number;
}

/** uncaught errors and rejections: the last `keep`, and one call to onFirst so the page can offer a report */
export class ErrorLog {
  readonly errors: LoggedError[] = [];
  onFirst: ((e: LoggedError) => void) | null = null;
  constructor(private readonly keep = 10) {}
  install(target: Window = window): void {
    target.addEventListener("error", (e) => this.add(e.error ?? e.message));
    target.addEventListener("unhandledrejection", (e) => this.add(e.reason));
  }
  add(err: unknown): void {
    const e = err instanceof Error ? err : new Error(String(err));
    const entry = { message: e.message, stack: (e.stack ?? "").split("\n").slice(0, 8).join("\n"), at: Math.round(performance.now()) / 1000 };
    this.errors.push(entry);
    if (this.errors.length > this.keep) this.errors.shift();
    if (this.errors.length === 1 || this.errors.length === this.keep) this.onFirst?.(entry);
  }
}

/** field names whose values never leave in a report, whatever they hold (exact names: "keyHints" is a setting) */
const SECRET_KEY = /^(api_?key|apiKey|key|token|accessToken|secret|password|authorization|speedy\.coach\.key)$/i;
/** values that look like credentials, wherever they appear (an error message can quote one) */
const SECRET_VALUE = /sk-ant-[A-Za-z0-9_-]+|Bearer\s+[A-Za-z0-9._-]+/g;

/** a copy with every secret replaced: by its key's name, or by the look of the value */
export function redact<T>(v: T): T {
  if (typeof v === "string") return v.replace(SECRET_VALUE, "[redacted]") as T;
  if (Array.isArray(v)) return v.map(redact) as T;
  if (v && typeof v === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, x] of Object.entries(v)) out[k] = SECRET_KEY.test(k) ? "[redacted]" : redact(x);
    return out as T;
  }
  return v;
}

/** the GPU the page draws with, as the browser names it */
export function gpuName(gl: WebGLRenderingContext | WebGL2RenderingContext): string {
  const ext = gl.getExtension("WEBGL_debug_renderer_info");
  return ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : String(gl.getParameter(gl.RENDERER));
}

export interface DiagnosticsInput {
  gl: WebGLRenderingContext | WebGL2RenderingContext;
  info: { render: { calls: number; triangles: number }; memory: { geometries: number; textures: number } };
  settings: unknown;
  place: string | null;
  frames: FrameStats;
  errors: LoggedError[];
}

/** the report a player copies: redacted before it is returned */
export function diagnostics(d: DiagnosticsInput): Record<string, unknown> {
  const mem = (performance as unknown as { memory?: { usedJSHeapSize: number } }).memory;
  return redact({
    build: BUILD,
    at: new Date().toISOString(),
    uptime: Math.round(performance.now() / 1000),
    browser: navigator.userAgent,
    screen: { width: screen.width, height: screen.height, dpr: devicePixelRatio },
    gpu: gpuName(d.gl),
    place: d.place,
    frames: d.frames.summary(),
    gpuMemory: { ...d.info.memory, drawCalls: d.info.render.calls, triangles: d.info.render.triangles },
    heapMB: mem ? Math.round(mem.usedJSHeapSize / 1048576) : null,
    settings: d.settings,
    errors: d.errors,
  });
}
