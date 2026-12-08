// The player-facing side of diagnostics (src/game/diagnostics.ts): a notice when something has gone wrong, with a way
// to copy a report, and a performance overlay (F3) with the numbers a developer reads first.
import type { FrameStats } from "../game/diagnostics";

/** text onto the clipboard; where the browser refuses (no permission, an insecure page), a box to copy from by hand */
export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const box = document.createElement("textarea");
    box.className = "support-copy";
    box.value = text;
    box.readOnly = true;
    document.body.append(box);
    box.select();
    box.addEventListener("blur", () => box.remove());
    return false;
  }
}

/**
 * The notice an uncaught error raises: what happened in a line, that the game may well carry on, and a button that
 * copies the diagnostics for a bug report. Shown once (ErrorLog calls it on the first error), never a stack of alerts.
 */
export function showErrorNotice(message: string, report: () => string): void {
  document.querySelector(".support-notice")?.remove();
  const box = document.createElement("div");
  box.className = "support-notice";
  box.setAttribute("role", "alert");
  const title = document.createElement("strong");
  title.textContent = "Something went wrong.";
  const text = document.createElement("p");
  text.textContent = `${message.slice(0, 160)}. The game may carry on; if it does not, reload. To report it, copy the diagnostics into an issue.`;
  const copy = document.createElement("button");
  copy.className = "btn small";
  copy.textContent = "COPY DIAGNOSTICS";
  copy.addEventListener("click", async () => {
    copy.textContent = (await copyText(report())) ? "COPIED" : "SELECTED: PRESS CTRL+C";
  });
  const reload = document.createElement("button");
  reload.className = "btn small";
  reload.textContent = "RELOAD";
  reload.addEventListener("click", () => location.reload());
  const close = document.createElement("button");
  close.className = "btn small";
  close.textContent = "DISMISS";
  close.addEventListener("click", () => box.remove());
  const row = document.createElement("div");
  row.className = "row";
  row.append(copy, reload, close);
  box.append(title, text, row);
  document.body.append(box);
}

/** F3: frame times as percentiles, the GPU's work and memory, the JS heap; refreshed four times a second */
export class PerfOverlay {
  private readonly el = document.createElement("pre");
  private last = 0;
  visible = false;
  constructor() {
    this.el.className = "perf-overlay";
    this.el.hidden = true;
    document.body.append(this.el);
  }
  toggle(): void {
    this.visible = !this.visible;
    this.el.hidden = !this.visible;
  }
  update(now: number, frames: FrameStats, info: { render: { calls: number; triangles: number }; memory: { geometries: number; textures: number }; programs?: unknown[] | null }): void {
    if (!this.visible || now - this.last < 0.25) return;
    this.last = now;
    const f = frames.summary();
    const heap = (performance as unknown as { memory?: { usedJSHeapSize: number } }).memory;
    this.el.textContent = [
      `FPS ${f.fps}   frame p50 ${f.p50} ms`,
      `p95 ${f.p95}   p99 ${f.p99}   worst ${f.worst} ms`,
      `draws ${info.render.calls}   tris ${(info.render.triangles / 1000).toFixed(0)}k`,
      `geometries ${info.memory.geometries}   textures ${info.memory.textures}   shaders ${info.programs?.length ?? "-"}`,
      heap ? `JS heap ${Math.round(heap.usedJSHeapSize / 1048576)} MB` : "",
    ]
      .filter(Boolean)
      .join("\n");
  }
}
