// Performance budgets: after a build, what a player downloads is measured against tools/budgets.json, and CI fails when
// a budget is exceeded. The entry chunk (everything between opening the page and the start screen) is the number that
// matters most, so it has its own budget, and the code that is meant to load later (the coach's API client and schema
// library) must not have been pulled into it.
//
// Run: npm run build && npm run budget     (writes a table to the GitHub Actions run summary when there is one)
import { appendFileSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { gzipSync } from "node:zlib";

const root = join(import.meta.dirname, "..");
const dist = join(root, "dist");
const budgets = JSON.parse(readFileSync(join(import.meta.dirname, "budgets.json"), "utf8")) as {
  entryGzipKB: number;
  cssGzipKB: number;
  lazyChunksGzipKB: number;
  cityKB: number;
  lazy: Record<string, string>;
};

const kb = (bytes: number) => Math.round((bytes / 1024) * 10) / 10;
const gz = (file: string) => gzipSync(readFileSync(file), { level: 9 }).length;

const html = readFileSync(join(dist, "index.html"), "utf8");
const entryName = /<script[^>]+src="\.\/(assets\/[^"]+\.js)"/.exec(html)?.[1];
const cssName = /href="\.\/(assets\/[^"]+\.css)"/.exec(html)?.[1];
if (!entryName || !cssName) throw new Error("dist/index.html names no entry script or stylesheet: build first (npm run build)");
const entry = join(dist, entryName);
const assets = readdirSync(join(dist, "assets")).filter((f) => f.endsWith(".js") && `assets/${f}` !== entryName);
const lazyBytes = assets.reduce((s, f) => s + gz(join(dist, "assets", f)), 0);
const entryText = readFileSync(entry, "utf8");

const rows: Array<{ what: string; size: number; budget: number; ok: boolean }> = [
  { what: "entry script (gzip)", size: kb(gz(entry)), budget: budgets.entryGzipKB, ok: false },
  { what: "stylesheet (gzip)", size: kb(gz(join(dist, cssName))), budget: budgets.cssGzipKB, ok: false },
  { what: `loaded later: ${assets.length} chunks (gzip)`, size: kb(lazyBytes), budget: budgets.lazyChunksGzipKB, ok: false },
  { what: "the city's collision (raw)", size: kb(statSync(join(dist, "city", "solids.bin")).size + statSync(join(dist, "city", "city.json")).size), budget: budgets.cityKB, ok: false },
];
for (const r of rows) r.ok = r.size <= r.budget;
const leaks = Object.entries(budgets.lazy).filter(([, marker]) => entryText.includes(marker));

for (const r of rows) console.log(`${r.ok ? "ok  " : "OVER"}  ${r.what}: ${r.size} KB of ${r.budget} KB`);
for (const [name] of Object.entries(budgets.lazy)) console.log(`${leaks.some(([n]) => n === name) ? "IN  " : "ok  "}  ${name} stays out of the entry chunk`);

const summary = process.env.GITHUB_STEP_SUMMARY;
if (summary) {
  const table = rows.map((r) => `| ${r.ok ? "✅" : "❌"} | ${r.what} | ${r.size} KB | ${r.budget} KB |`).join("\n");
  const lazy = Object.keys(budgets.lazy).map((n) => `| ${leaks.some(([x]) => x === n) ? "❌" : "✅"} | ${n} loads later, not in the entry chunk | | |`).join("\n");
  appendFileSync(summary, `## Performance budgets\n\n| | What | Size | Budget |\n| --- | --- | --- | --- |\n${table}\n${lazy}\n`);
}
process.exitCode = rows.every((r) => r.ok) && !leaks.length ? 0 : 1;
