// The automated bug hunt. Where the end-to-end suite checks what we thought to check, the hunt looks for what we did
// not: a crude, seeded player plays every place in turn (always running, jumping, sliding, using the ability, grabbing
// ropes, turning at random) while a watchdog inside the page records anything wrong:
//
//   - page errors, console errors and failed requests
//   - a position, velocity or view angle that is not a number
//   - a body below the world that was not put back (a fall the game failed to catch)
//   - a speed no move can reach (a launch from a collision fault)
//   - frames over 250 ms (a stall), and over 1 s outside a download
//   - a body held on the ground, running, that has not moved for 8 s (trapped in geometry; reported, not failed, as a
//     random walk can also face a wall)
//   - between places, what the GPU holds: a place visited twice must not hold more the second time (a leak)
//
// It writes a report (shots/hunt/report.md and report.json) and a screenshot of each place, adds the report to the
// GitHub Actions run summary, and exits non-zero on any fault. The same seed plays the same inputs, so a fault it finds
// can be played again: HUNT_SEED=7 npm run hunt.
//
// Run: npm run hunt     HUNT_SECS=30 (per place)  HUNT_SEED=1  HUNT_PLACES=lab,city  HUNT_URL=<a running server>
import puppeteer from "puppeteer";
import { createServer, type ViteDevServer } from "vite";
import { appendFileSync, mkdirSync, writeFileSync } from "node:fs";

const SECS = Number(process.env.HUNT_SECS ?? 20);
const SEED = Number(process.env.HUNT_SEED ?? 1);
const OUT = process.env.HUNT_OUT ?? "shots/hunt";
// The tour, played twice: after the first, everything the tour shows has been drawn once and is on the GPU, so the
// second must end holding the same. A place rebuilt instead of kept adds its whole set each time it comes round.
const TOUR = (process.env.HUNT_PLACES ?? "lab,training,therun,city,rush").split(",");
const PLACES = [...TOUR, ...TOUR];
/** what a second tour may add: nothing, since each visit's whole place is drawn before it is counted (see below) */
const LEAK_SLACK = 0;
const MENU_ID: Record<string, string> = { lab: "lab", training: "training", therun: "therun", city: "city", rush: "rush" };

type Fault = { place: string; kind: string; detail: string; count: number; fail: boolean };

/** installed once in the page: the watchdog, writing into window.__hunt */
const WATCHDOG = `(() => {
  const W = window.speedy;
  const H = window.__hunt = { place: "boot", faults: {}, loading: false };
  // drawn in software (CI's browsers have no GPU), a frame's length says nothing about the game: stalls are notes there
  const gl = document.createElement("canvas").getContext("webgl");
  const ext = gl && gl.getExtension("WEBGL_debug_renderer_info");
  H.gpu = ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : "unknown";
  H.software = /SwiftShader|llvmpipe|Software/i.test(H.gpu);
  const note = (kind, detail, fail) => {
    const k = H.place + "|" + kind + "|" + detail;
    const f = H.faults[k] || (H.faults[k] = { place: H.place, kind, detail, count: 0, fail });
    f.count++;
  };
  H.note = note;
  const bad = (v) => typeof v !== "number" || !Number.isFinite(v);
  let prev = performance.now();
  const frame = (now) => {
    const gap = now - prev;
    prev = now;
    if (!document.hidden && gap > 250) note("stall", gap > 1000 ? "over 1 s" : "over 250 ms", gap > 1000 && !H.loading && !H.software);
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
  let last = null;
  setInterval(() => {
    const p = W.player;
    if (!W.input.playing || !W.region) return;
    if ([p.pos.x, p.pos.y, p.pos.z].some(bad)) note("position not a number", "", true);
    if ([p.vel.x, p.vel.y, p.vel.z].some(bad)) note("velocity not a number", "", true);
    if (bad(p.yaw) || bad(p.pitch)) note("view angle not a number", "", true);
    if (p.pos.y < W.region.fallY - 40) note("below the world, not put back", "y " + p.pos.y.toFixed(0), true);
    const speed = Math.hypot(p.vel.x, p.vel.z);
    if (speed > 90) note("a speed no move reaches", speed.toFixed(0) + " m/s", true);
    // trapped: on the ground, running, and still within half a metre of where it was 8 s ago
    const t = performance.now();
    if (!last || !p.onGround) last = { x: p.pos.x, z: p.pos.z, t };
    else if (Math.hypot(p.pos.x - last.x, p.pos.z - last.z) > 0.5) last = { x: p.pos.x, z: p.pos.z, t };
    else if (t - last.t > 8000) {
      note("not moved for 8 s while running", p.pos.x.toFixed(1) + ", " + p.pos.y.toFixed(1) + ", " + p.pos.z.toFixed(1), false);
      last = null;
    }
  }, 100);
})()`;

/** a small seeded random source: the same seed plays the same run */
function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

async function main(): Promise<void> {
  let server: ViteDevServer | null = null;
  let url = process.env.HUNT_URL;
  if (!url) {
    server = await createServer({ server: { port: 0 }, logLevel: "error", clearScreen: false });
    await server.listen();
    url = server.resolvedUrls!.local[0];
  }
  mkdirSync(OUT, { recursive: true });
  const browser = await puppeteer.launch({ headless: true, protocolTimeout: 600_000, args: ["--no-sandbox", "--ignore-gpu-blocklist", "--enable-unsafe-swiftshader", "--window-size=1280,720", ...(process.env.CHROME_ARGS ?? "").split(" ").filter(Boolean)] });
  const page = await browser.newPage();
  await page.setViewport({ width: 1280, height: 720 });
  page.setDefaultTimeout(0);
  const outside: Fault[] = [];
  const place = () => page.evaluate("window.__hunt?.place ?? 'boot'") as Promise<string>;
  page.on("pageerror", async (e) => outside.push({ place: await place(), kind: "page error", detail: (e as Error).message.split("\n")[0], count: 1, fail: true }));
  page.on("console", async (m) => {
    // (a failed load is reported once, with its address, by the response handler below)
    if (m.type() === "error" && !/Failed to load resource/.test(m.text())) outside.push({ place: await place(), kind: "console error", detail: m.text().slice(0, 160), count: 1, fail: true });
  });
  page.on("response", async (r) => {
    if (r.status() >= 400) outside.push({ place: await place(), kind: `HTTP ${r.status()}`, detail: r.url().replace(url!, "/"), count: 1, fail: true });
  });
  page.on("requestfailed", async (r) => outside.push({ place: await place(), kind: "request failed", detail: r.url().replace(url!, "/"), count: 1, fail: true }));
  if (process.env.E2E_VERBOSE) page.on("console", (m) => console.log(`   [page ${m.type()}] ${m.text().slice(0, 300)}`));
  console.log(`-- loading ${url}`);
  await page.goto(url, { waitUntil: "load", timeout: 90_000 });
  await page.waitForFunction("window.speedy", { timeout: 60_000 });
  console.log("-- page ready");
  await page.evaluate(WATCHDOG);

  const rand = rng(SEED);
  const memory: Array<{ place: string; visit: number; textures: number; geometries: number; programs: number; heapMB: number | null }> = [];
  const seen: Record<string, number> = {};
  const t0 = Date.now();
  for (const name of PLACES) {
    const visit = (seen[name] = (seen[name] ?? 0) + 1);
    await page.evaluate(`window.__hunt.place = ${JSON.stringify(name)}; window.__hunt.loading = true; window.speedy.go(${JSON.stringify(MENU_ID[name])})`);
    // the city downloads on its first visit: the watchdog forgives the long frames of a download, not of play
    await page.waitForFunction(`window.speedy.region && (${JSON.stringify(name)} === "city" || ${JSON.stringify(name)} === "rush" ? window.speedy.region.id === "city" : window.speedy.region.id === "lab")`, { timeout: 180_000 });
    await page.evaluate("new Promise((r) => setTimeout(r, 500))");
    await page.evaluate("window.__hunt.loading = false");
    console.log(`-- ${name} (visit ${visit})`);
    await play(page, rand, SECS);
    await page.screenshot({ path: `${OUT}/${name}-${visit}.png` });
    // three.js uploads a mesh on its first draw, so what the GPU holds depends on where the random walk looked. One
    // draw of the whole place with culling off uploads everything it has, so the counts below say what is allocated,
    // not what was seen (without it, a slow software-drawn first tour saw less of the city and the second "leaked").
    await page.evaluate(`(() => { const W = window.speedy; const off = []; W.scene.traverse((o) => { if (o.isMesh && o.frustumCulled) { o.frustumCulled = false; off.push(o); } }); W.renderer.gl.render(W.scene, W.camera); for (const o of off) o.frustumCulled = true; })()`);
    const m = (await page.evaluate(`(() => { const i = window.speedy.renderer.gl.info; return { textures: i.memory.textures, geometries: i.memory.geometries, programs: i.programs ? i.programs.length : 0, heapMB: performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) : null }; })()`)) as Omit<(typeof memory)[0], "place" | "visit">;
    memory.push({ place: name, visit, ...m });
    console.log(`${name} (visit ${visit}): ${SECS} s played, textures ${m.textures}, geometries ${m.geometries}, programs ${m.programs}`);
  }
  const inPage = Object.values((await page.evaluate("window.__hunt.faults")) as Record<string, Fault>);
  gpu = (await page.evaluate("window.__hunt.gpu")) as string;
  await browser.close();
  await server?.close();

  // the second tour ending with more on the GPU than the first is a leak
  const leaks: Fault[] = [];
  const end1 = memory[TOUR.length - 1];
  const end2 = memory[memory.length - 1];
  for (const k of ["textures", "geometries"] as const) {
    if (end2[k] > end1[k] + LEAK_SLACK) leaks.push({ place: "second tour", kind: `GPU ${k} grew`, detail: `${end1[k]} after the first tour, ${end2[k]} after the second`, count: 1, fail: true });
  }
  const faults = [...outside, ...inPage, ...leaks];
  write(faults, memory, (Date.now() - t0) / 1000);
  process.exitCode = faults.some((f) => f.fail) ? 1 : 0;
}

/** the renderer the page drew with, for the report */
let gpu = "unknown";

/** the crude player: always running, and every quarter second something else at random */
async function play(page: import("puppeteer").Page, rand: () => number, secs: number): Promise<void> {
  const end = Date.now() + secs * 1000;
  await page.keyboard.down("w");
  while (Date.now() < end) {
    const r = rand();
    if (r < 0.25) await page.keyboard.press("Space");
    else if (r < 0.35) {
      await page.keyboard.down("Control");
      await new Promise((res) => setTimeout(res, 300 + rand() * 500));
      await page.keyboard.up("Control");
    } else if (r < 0.42) await page.keyboard.press("f");
    else if (r < 0.5) await page.keyboard.press("e");
    else if (r < 0.75) await page.evaluate(`window.speedy.player.yaw += ${((rand() - 0.5) * 120).toFixed(1)}`);
    else if (r < 0.77) await page.keyboard.press("r");
    await new Promise((res) => setTimeout(res, 250));
  }
  await page.keyboard.up("w");
}

function write(faults: Fault[], memory: Array<Record<string, unknown>>, secs: number): void {
  const fails = faults.filter((f) => f.fail);
  const rows = faults.map((f) => `| ${f.fail ? "fault" : "note"} | ${f.place} | ${f.kind} | ${f.detail.replace(/\|/g, "/")} | ${f.count} |`);
  const mem = memory.map((m) => `| ${m.place} | ${m.visit} | ${m.textures} | ${m.geometries} | ${m.programs} | ${m.heapMB ?? "-"} |`);
  const md = [
    `## Bug hunt`,
    ``,
    `${PLACES.length} visits, ${SECS} s each, seed ${SEED}, ${secs.toFixed(0)} s in all, drawn by ${gpu}: **${fails.length ? `${fails.length} fault${fails.length > 1 ? "s" : ""}` : "no faults"}**${faults.length > fails.length ? `, ${faults.length - fails.length} note${faults.length - fails.length > 1 ? "s" : ""}` : ""}.`,
    ``,
    faults.length ? `| | Place | What | Detail | Times |\n| --- | --- | --- | --- | --- |\n${rows.join("\n")}` : "Nothing found.",
    ``,
    `What the page held after each visit:`,
    ``,
    `| Place | Visit | Textures | Geometries | Shader programs | JS heap (MB) |\n| --- | --- | --- | --- | --- | --- |\n${mem.join("\n")}`,
    ``,
  ].join("\n");
  writeFileSync(`${OUT}/report.md`, md);
  writeFileSync(`${OUT}/report.json`, JSON.stringify({ seed: SEED, secs: SECS, places: PLACES, faults, memory }, null, 2));
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, md);
  console.log("\n" + md);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
