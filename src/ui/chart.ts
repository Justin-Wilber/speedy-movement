// A small line chart as inline SVG, for the Progress page: each attempt's time as a faint line of points, the best so
// far as a bold step line over it, the y axis in seconds with three labelled ticks. No chart library: it is a few dozen
// lines, it draws the same in every browser, and it scales with the page.
const NS = "http://www.w3.org/2000/svg";

function node<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number>): SVGElementTagNameMap[K] {
  const n = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, String(v));
  return n;
}

/** the chart for one course's attempts, oldest on the left; `label` is its accessible name */
export function progressChart(series: ReadonlyArray<{ time: number; bestSoFar: number }>, label: string, accent: string): SVGSVGElement {
  const W = 560;
  const H = 180;
  const pad = { l: 44, r: 10, t: 10, b: 22 };
  const svg = node("svg", { viewBox: `0 0 ${W} ${H}`, class: "chart", role: "img", "aria-label": label });
  const times = series.map((s) => s.time);
  const lo = Math.min(...times);
  const hi = Math.max(...times);
  const span = Math.max(hi - lo, 0.5);
  const y0 = lo - span * 0.08;
  const y1 = hi + span * 0.08;
  const x = (i: number) => pad.l + (series.length < 2 ? (W - pad.l - pad.r) / 2 : (i / (series.length - 1)) * (W - pad.l - pad.r));
  const y = (t: number) => pad.t + ((t - y0) / (y1 - y0)) * (H - pad.t - pad.b);
  // the y axis: the fastest, the middle and the slowest time, as gridlines with their seconds
  for (const t of [lo, (lo + hi) / 2, hi]) {
    svg.append(node("line", { x1: pad.l, x2: W - pad.r, y1: y(t), y2: y(t), class: "chart-grid" }));
    const tick = node("text", { x: pad.l - 6, y: y(t) + 4, class: "chart-tick", "text-anchor": "end" });
    tick.textContent = `${t.toFixed(1)}s`;
    svg.append(tick);
  }
  // (faster is up: a time chart where improvement climbs reads the way progress does)
  // (on the bottom line, between "first" and "latest": by the top tick it sat on the fastest time's label)
  const up = node("text", { x: W / 2, y: H - 6, class: "chart-tick", "text-anchor": "middle" });
  up.textContent = "faster ↑";
  svg.append(up);
  const first = node("text", { x: pad.l, y: H - 6, class: "chart-tick" });
  first.textContent = "first";
  const last = node("text", { x: W - pad.r, y: H - 6, class: "chart-tick", "text-anchor": "end" });
  last.textContent = `latest (${series.length})`;
  svg.append(first, last);
  // every attempt, faint
  svg.append(node("polyline", { points: series.map((s, i) => `${x(i)},${y(s.time)}`).join(" "), class: "chart-all", stroke: accent }));
  for (const [i, s] of series.entries()) svg.append(node("circle", { cx: x(i), cy: y(s.time), r: series.length > 80 ? 1.5 : 2.5, class: "chart-dot", fill: accent }));
  // the best so far, as a step line: it only ever drops
  const steps = series.flatMap((s, i) => (i === 0 ? [`${x(0)},${y(s.bestSoFar)}`] : [`${x(i)},${y(series[i - 1].bestSoFar)}`, `${x(i)},${y(s.bestSoFar)}`]));
  svg.append(node("polyline", { points: steps.join(" "), class: "chart-best" }));
  return svg;
}
