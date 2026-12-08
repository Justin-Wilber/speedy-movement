// The end-to-end suite: the real game, built by Vite, played in headless Chrome through real key presses, one section
// per place or feature. Where the unit tests prove the movement model's numbers, this proves the page a player meets:
// the start screen's places, the moves on real keys, both courses, the city's download and mount, CITY RUSH run gate to
// gate onto its leaderboard, the menus, and the faults the bug hunts found, each kept as a check so it cannot return.
//
// Run: npm run e2e            (starts its own Vite server on a free port and stops it after)
//      E2E_ONLY=lab,rush npm run e2e     only those sections
//      E2E_URL=http://localhost:5173/ npm run e2e     against a server already running
//      E2E_SERVE=build npm run e2e    against the production build (vite build, then vite preview): what ships, with its
//                                     Content Security Policy, which the dev server does not carry. CI runs it this way.
//
// The page is driven by puppeteer, which sets navigator.webdriver: the game then never takes the real pointer or
// keyboard locks (src/input/input.ts), so a run never grabs the mouse of the machine it is on. Timings are polled, never
// slept and hoped: a software-rendered CI browser draws at a fraction of a desktop's frame rate, and a fixed wait that
// passes on a GPU fails there.
import puppeteer, { type Browser, type Page } from "puppeteer";
import { build, createServer, preview, type PreviewServer, type ViteDevServer } from "vite";
import { appendFileSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";

type Check = { section: string; name: string; ok: boolean; detail: string };
const results: Check[] = [];
const ONLY = (process.env.E2E_ONLY ?? "").split(",").filter(Boolean);
/** the longest a section may take: the city downloads in two of them, and CI's browsers draw in software */
const SECTION_LIMIT_S = Number(process.env.E2E_SECTION_LIMIT ?? 300);
const SECTIONS = ["start", "lab", "training", "therun", "menu", "city", "rush", "coach", "support", "a11y", "lifecycle"];

/** a little of the game's own state, read in the page (the Game is window.speedy; its private fields are read as data) */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type G = any;

async function main(): Promise<void> {
  let server: ViteDevServer | PreviewServer | null = null;
  let url = process.env.E2E_URL;
  if (!url && process.env.E2E_SERVE === "build") {
    console.log("-- building");
    await build({ logLevel: "error" });
    server = await preview({ preview: { port: 0 }, logLevel: "error" });
    url = server.resolvedUrls!.local[0];
  } else if (!url) {
    const dev = await createServer({ server: { port: 0, strictPort: false }, logLevel: "error", clearScreen: false });
    await dev.listen();
    server = dev;
    url = dev.resolvedUrls!.local[0];
  }
  console.log(`-- serving ${url}${process.env.E2E_SERVE === "build" ? " (the production build)" : ""}`);
  const browser = await puppeteer.launch({
    headless: true,
    protocolTimeout: 600_000,
    // --no-sandbox: CI's Linux runners refuse Chrome's sandbox; the swiftshader flag lets WebGL fall back to software there
    // CHROME_ARGS adds flags: "--use-angle=swiftshader" draws in software on any machine, as CI's runners do
    args: ["--no-sandbox", "--ignore-gpu-blocklist", "--enable-unsafe-swiftshader", "--window-size=1280,720", ...(process.env.CHROME_ARGS ?? "").split(" ").filter(Boolean)],
  });
  const t0 = Date.now();
  try {
    for (const name of SECTIONS) {
      if (ONLY.length && !ONLY.includes(name)) continue;
      const s0 = Date.now();
      console.log(`-- ${name}`);
      await section(browser, url, name);
      const mine = results.filter((r) => r.section === name);
      console.log(`   ${mine.filter((r) => r.ok).length} of ${mine.length} pass, ${((Date.now() - s0) / 1000).toFixed(0)} s${mine.some((r) => !r.ok) ? `: FAIL ${mine.filter((r) => !r.ok).map((r) => r.name).join("; ")}` : ""}`);
    }
  } finally {
    await browser.close();
    await (server as { close(): Promise<void> } | null)?.close();
  }
  report((Date.now() - t0) / 1000);
}

/** one section on a fresh page and a fresh browser profile's storage, so no section leans on another's leftovers */
async function section(browser: Browser, url: string, name: string): Promise<void> {
  const ctx = await browser.createBrowserContext();
  const page = await ctx.newPage();
  await page.setViewport({ width: 1280, height: 720 });
  page.setDefaultTimeout(0);
  const errors: string[] = [];
  page.on("pageerror", (e) => {
    // (the support section raises one uncaught error on purpose)
    if (!(name === "support" && /planted fault/.test((e as Error).message))) errors.push(`pageerror: ${(e as Error).message}`);
  });
  // E2E_VERBOSE=1 (set in CI): every console line and page error, live, so a log shows what the page was doing
  if (process.env.E2E_VERBOSE) {
    page.on("console", (m) => console.log(`   [page ${m.type()}] ${m.text().slice(0, 300)}`));
    page.on("pageerror", (e) => console.log(`   [page error] ${(e as Error).message.slice(0, 300)}`));
  }
  page.on("console", (m) => {
    // (the coach section's 401 is its own stand-in refusing a key on purpose)
    // (the start section's policy checks log the browser's own refusals on purpose)
    const expected = (name === "coach" && /status of 401/.test(m.text())) || (name === "support" && /planted fault/.test(m.text())) || (name === "start" && /Content Security Policy|Refused to/.test(m.text()));
    if (m.type() === "error" && !/favicon|404/.test(m.text()) && !expected) errors.push(`console: ${m.text()}`);
  });
  const check = (n: string, ok: boolean, detail = "") => results.push({ section: name, name: n, ok, detail });
  const t = new Driver(page);
  try {
    // "load", not network idle: a dev server's open sockets can keep a page from ever looking idle
    await page.goto(url, { waitUntil: "load", timeout: 90_000 });
    await page.waitForFunction(() => (window as G).speedy, { timeout: 60_000 });
    // a section that hangs fails with a reason instead of holding the run until CI kills it
    let timer: ReturnType<typeof setTimeout> | undefined;
    const limit = new Promise<never>((_, no) => (timer = setTimeout(() => no(new Error(`over the ${SECTION_LIMIT_S} s limit`)), SECTION_LIMIT_S * 1000)));
    try {
      await Promise.race([RUN[name](t, check), limit]);
    } finally {
      clearTimeout(timer);
    }
  } catch (e) {
    check("section ran to its end", false, (e as Error).message.split("\n")[0]);
  }
  check("no page errors", errors.length === 0, errors.slice(0, 3).join(" | "));
  await ctx.close();
}

/** the page, as a test drives it */
class Driver {
  constructor(readonly page: Page) {}
  /** a value read in the page */
  get<T>(fn: () => T): Promise<T> {
    return this.page.evaluate(fn) as Promise<T>;
  }
  run(src: string): Promise<unknown> {
    return this.page.evaluate(src);
  }
  /** a menu button by its label */
  async click(label: string): Promise<void> {
    const found = await this.page.evaluate((l) => {
      const b = [...document.querySelectorAll("button")].find((x) => x.textContent?.trim().includes(l));
      b?.click();
      return !!b;
    }, label);
    if (!found) throw new Error(`no button "${label}"`);
  }
  /** wait until a condition holds in the page, up to `ms`; true if it did */
  async until(src: string, ms = 10_000): Promise<boolean> {
    try {
      await this.page.waitForFunction(src, { timeout: ms, polling: 50 });
      return true;
    } catch {
      return false;
    }
  }
  /** hold a key until a condition holds (or `ms` runs out), then let go */
  async holdUntil(key: Parameters<Page["keyboard"]["down"]>[0], src: string, ms = 10_000): Promise<boolean> {
    // The budget is in game time, not the clock's: the game steps at most 0.1 s a frame, so a software-rendered CI
    // browser at a few frames a second plays slower than real time, and a walk that takes 4 s of play took over 10 s
    // there (a check failed on a dependency update that had nothing to do with it). Two minutes of real time backstop.
    const start = (await this.page.evaluate("window.speedy.now")) as number;
    await this.page.keyboard.down(key);
    await this.until(`(${src}) || window.speedy.now > ${start + ms / 1000}`, 120_000);
    const ok = (await this.page.evaluate(src)) as boolean;
    await this.page.keyboard.up(key);
    return ok;
  }
  press(key: Parameters<Page["keyboard"]["press"]>[0]): Promise<void> {
    return this.page.keyboard.press(key);
  }
  /** a few frames of the game's own loop */
  async frames(n = 3): Promise<void> {
    // (a string, not a function: tsx names the inner arrow with a helper the page does not have)
    await this.page.evaluate(`new Promise((r) => { let k = 0; const f = () => (++k >= ${n} ? r() : requestAnimationFrame(f)); requestAnimationFrame(f); })`);
  }
  /** out to the menu, as Esc does */
  async menu(): Promise<void> {
    await this.run("window.speedy.input.unlock()");
    await this.until("!!document.querySelector('button')", 5000);
  }
  /** the boxes in the collision now */
  solids(): Promise<number> {
    return this.page.evaluate("window.speedy.debug.solids()") as Promise<number>;
  }
}

type CheckFn = (name: string, ok: boolean, detail?: string) => void;
const S = "window.speedy";

const RUN: Record<string, (t: Driver, check: CheckFn) => Promise<void>> = {
  async start(t, check) {
    const cards = await t.get(() => [...document.querySelectorAll(".card h2")].map((h) => h.textContent));
    check("the start screen offers the five places", cards.join(",") === "TRAINING,MOVEMENT LAB,THE RUN,CITY RUSH,THE CITY", cards.join(", "));
    const buttons = await t.get(() => [...document.querySelectorAll("button")].map((b) => b.textContent?.trim()));
    for (const b of ["SETTINGS", "LEADERBOARDS", "STATS"]) check(`the start screen has ${b}`, buttons.some((x) => x?.includes(b)));
    // the production build's Content Security Policy, in force: eval refused, a call to another host refused, an
    // injected inline script never run (each read off the browser's own violation reports)
    if (process.env.E2E_SERVE === "build") {
      // (a string: page code from the test tool is exempt from the policy, and tsx's helpers do not exist in the page;
      // the string timer and the injected script are run by the page itself, so the policy applies to them)
      const csp = (await t.run(`new Promise((done) => {
        const seen = [];
        document.addEventListener("securitypolicyviolation", (e) => seen.push(e.violatedDirective));
        setTimeout("window.__evalRan = true", 0);
        const s = document.createElement("script");
        s.textContent = "window.__injected = true";
        document.body.append(s);
        const report = (fetchRefused) => ({ meta: !!document.querySelector('meta[http-equiv="Content-Security-Policy"]'), evalRefused: !window.__evalRan, fetchRefused, injected: !!window.__injected, seen });
        fetch("https://example.com/").then(() => setTimeout(() => done(report(false)), 200), () => setTimeout(() => done(report(true)), 200));
      })`)) as { meta: boolean; evalRefused: boolean; fetchRefused: boolean; injected: boolean; seen: string[] };
      check("the build carries its Content Security Policy", csp.meta);
      check("the policy refuses eval, a call to another host, and an injected inline script", csp.evalRefused && csp.fetchRefused && !csp.injected, JSON.stringify(csp));
    }
  },

  async lab(t, check) {
    await t.click("MOVEMENT LAB");
    check("the lab starts playing", await t.until(`${S}.input.playing && ${S}.region?.id === "lab"`));
    const sprint = await t.holdUntil("w", `${S}.player.speed > 13.5`);
    check("W sprints to 14 m/s", sprint, (await t.get(() => (window as G).speedy.player.speed)).toFixed(2));
    await t.page.keyboard.down("w");
    await t.until(`${S}.player.speed > 13.5`);
    await t.page.keyboard.down("Control");
    const slid = await t.until(`${S}.player.sliding && ${S}.player.speed > 14.2`, 3000);
    await t.page.keyboard.up("Control");
    await t.page.keyboard.up("w");
    check("Ctrl at a sprint slides, with a boost", slid);
    await t.until(`${S}.player.onGround && !${S}.player.sliding`, 5000);
    await t.press("Space");
    check("Space jumps", await t.until(`!${S}.player.onGround`, 2000));
    await t.until(`${S}.player.vel.y < 2`, 3000);
    await t.press("Space");
    check("Space in the air is a double jump, named on the tech line", await t.until(`${S}.tech.some((x) => x.name === "DOUBLE JUMP")`, 2000));
    await t.until(`${S}.player.onGround`, 5000);
    await t.press("r");
    await t.until(`Math.abs(${S}.player.pos.z - 4) < 0.5`, 3000);
    const z0 = await t.get(() => (window as G).speedy.player.pos.z);
    await t.press("f");
    check("F dashes", await t.until(`Math.abs(${S}.player.pos.z - ${z0}) > 10`, 3000));
    await t.press("r");
    check("R returns to the spawn", await t.until(`Math.abs(${S}.player.pos.z - 4) < 0.5`, 3000));
    // the speed trap, run for real down the strip
    await t.run(`${S}.player.teleport(0, 0, -30, 0)`);
    const trap = await t.holdUntil("w", `${S}.lab.trap !== null`, 8000);
    const speed = await t.get(() => (window as G).speedy.lab.trap?.speed ?? 0);
    check("the speed trap reads a real speed", trap && speed > 5 && speed < 20, speed.toFixed(2));
    // the rope up the tower: E at its foot rides it up
    await t.run(`${S}.player.teleport(0, 0, -91.8, 0)`);
    const prompt = await t.until(`${S}.player.zipPrompt`, 3000);
    await t.press("e");
    check("E grabs the tower's rope and rides it up", prompt && (await t.until(`${S}.player.pos.y > 4`, 5000)));
    // the roof pad throws you onto the tower
    await t.run(`${S}.player.teleport(12, 0, -96, 0)`);
    check("the roof pad lands you on the tower", await t.until(`${S}.player.pos.y > 13 && ${S}.player.pos.x < 8.5 && ${S}.player.onGround`, 10_000));
  },

  async training(t, check) {
    await t.click("TRAINING");
    const hud = `${S}.courses.tutorialHud(${S}.now, ${S}.player)`;
    check("training starts at MOVE", await t.until(`${hud}?.title === "MOVE"`));
    check("walking to the first door passes MOVE", await t.holdUntil("w", `${hud}?.title === "JUMP"`, 10_000));
    await t.run(`${S}.player.teleport(21, 0, 44.5, 180)`);
    await t.page.keyboard.down("w");
    // walk into the ledge's face, then jump from standing against it: one jump tops it, from any frame rate
    await t.until(`${S}.player.onGround && ${S}.player.pos.z > 47`, 3000);
    await t.press("Space");
    const jumped = await t.until(`${hud}?.title === "DOUBLE JUMP"`, 5000);
    await t.page.keyboard.up("w");
    check("a jump onto the ledge passes JUMP", jumped, await t.get(() => { const w = (window as G).speedy; const p = w.player.pos; return `${w.courses.tutorialHud(w.now, w.player)?.title} at ${p.x.toFixed(1)}, ${p.y.toFixed(1)}, ${p.z.toFixed(1)}`; }));
    await t.press("f");
    check("the ability is held back before the DASH room", await t.until(`/DASH ROOM/.test(${S}.notice?.text ?? "")`, 2000));
  },

  async therun(t, check) {
    await t.click("THE RUN");
    check("THE RUN's clock starts at the green line", await t.holdUntil("w", `(${S}.courses.hud(${S}.now)?.time ?? 0) > 0`, 8000));
    // out of the course mid-run: its clock stops (a bug hunt found it running on)
    await t.run(`${S}.player.teleport(0, 0, 4, 0)`);
    check("walking out of THE RUN mid-run stops its clock", await t.until(`${S}.courses.active === null && ${S}.courses.run.startedAt === null`, 3000));
  },

  async menu(t, check) {
    await t.click("SETTINGS");
    await t.until("!!document.querySelector('input')", 3000);
    // a setting applies at once and is saved
    await t.run(`(() => { const s = ${S}.settings; s.fov = 80; ${S}.applySettings(s); })()`);
    const saved = await t.get(() => JSON.parse(localStorage.getItem("speedy.settings.v1") || "{}").fov);
    check("a setting is saved to the browser", saved === 80, String(saved));
    await t.click("BACK");
    check("Back from settings returns to the start screen", await t.until("document.querySelectorAll('.card').length === 5", 3000));
    await t.click("LEADERBOARDS");
    const boards = await t.get(() => [...document.querySelectorAll(".board h3, .board caption, .board .title")].map((h) => h.textContent));
    check("the leaderboards page lists the three races", await t.until("document.querySelectorAll('.board').length === 3", 3000), boards.join(", "));
    await t.click("BACK");
    await t.click("STATS");
    check("the stats page lists the career totals", await t.until("/Distance/.test(document.body.textContent) && /Top speed/.test(document.body.textContent)", 3000));
  },

  async city(t, check) {
    await t.click("THE CITY");
    check("the city downloads and mounts", await t.until(`${S}.region?.id === "city"`, 120_000));
    check("all 145,029 of the city's boxes are in the collision", (await t.solids()) === 145029, String(await t.solids()));
    await t.run(`${S}.dropInto("c")`);
    check("a district drop lands on something", await t.until(`${S}.player.onGround`, 15_000));
    check("the city plays", await t.holdUntil("w", `${S}.player.speed > 5`, 8000));
  },

  async rush(t, check) {
    await t.click("CITY RUSH");
    const hud = `${S}.city?.rush.hud(${S}.now)`;
    check("CITY RUSH starts with the first gate next", await t.until(`/NEXT: CP 1/.test(${hud}?.title ?? "")`, 120_000));
    // the race run gate to gate (by teleport: the route's reachability is the unit suite's to prove), onto its leaderboard
    const gates = await t.get(() => {
      const r = (window as G).speedy.city.rush;
      return r.gates.map((g: G) => ({ x: g.x, y: g.y, z: g.z }));
    });
    for (const [i, g] of gates.entries()) {
      await t.run(`${S}.player.teleport(${g.x}, ${g.y + 0.1}, ${g.z}, 0)`);
      const want = i + 1 < gates.length ? `/NEXT: ${i + 1 < gates.length - 1 ? `CP ${i + 2}` : "FINISH"}/` : "/NEXT: DONE/";
      if (!(await t.until(`${want}.test(${hud}?.title ?? "")`, 5000))) {
        check(`gate ${i + 1} of ${gates.length} is taken`, false, await t.get(() => (window as G).speedy.city.rush.hud((window as G).speedy.now)?.title));
        return;
      }
    }
    check("every gate is taken in order", true, `${gates.length} gates`);
    check("the finish card comes up", await t.until(`!!${hud}?.finished`, 3000));
    const board = await t.get(() => JSON.parse(localStorage.getItem("speedy.board.rush") ?? "[]") as Array<{ time: number }>);
    check("the finish goes onto the CITY RUSH leaderboard", board.length === 1 && board[0].time > 0, JSON.stringify(board).slice(0, 80));
    // and into the history, which the Progress page charts
    const history = await t.get(() => JSON.parse(localStorage.getItem("speedy.history.rush") ?? "[]") as Array<{ time: number }>);
    check("the finish goes into the CITY RUSH history", history.length === 1 && history[0].time === board[0].time);
    await t.menu();
    await t.click("PROGRESS");
    const card = await t.until("[...document.querySelectorAll('.progress-card')].some((c) => /CITY RUSH/.test(c.textContent) && c.querySelector('svg.chart circle') && /ATTEMPTS1/.test(c.textContent.replace(/\\s/g, '')))", 3000);
    check("the Progress page charts it, one attempt on CITY RUSH", card, await t.get(() => [...document.querySelectorAll(".progress-card")].map((c) => c.textContent?.slice(0, 40)).join(" | ")));
  },

  async coach(t, check) {
    // Anthropic's API is stood in for, in the browser: the stand-in records what the page sent and answers as the API
    // would (first a well-formed reply, then a 401), so the coach is tested end to end without a key or a bill.
    const sent: Array<{ url: string; headers: Record<string, string>; body: G }> = [];
    let answer: "ok" | "401" = "ok";
    const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "POST, OPTIONS" };
    await t.page.setRequestInterception(true);
    t.page.on("request", (req) => {
      if (!req.url().startsWith("https://api.anthropic.com/")) return void req.continue();
      if (req.method() === "OPTIONS") return void req.respond({ status: 204, headers: cors });
      sent.push({ url: req.url(), headers: req.headers(), body: JSON.parse(req.postData() ?? "{}") });
      if (answer === "401") return void req.respond({ status: 401, headers: cors, contentType: "application/json", body: JSON.stringify({ type: "error", error: { type: "authentication_error", message: "invalid x-api-key" } }) });
      const advice = { summary: "A clean loop, lost most of its time on the way to CP 3.", tips: [1, 2, 3].map((i) => ({ title: `Tip ${i}`, where: `CP ${i}`, detail: `Detail ${i}.`, drill: "The roof pad in the lab" })) };
      void req.respond({ status: 200, headers: cors, contentType: "application/json", body: JSON.stringify({ id: "msg_e2e", type: "message", role: "assistant", model: "claude-opus-5-5", content: [{ type: "text", text: JSON.stringify(advice) }], stop_reason: "end_turn", stop_sequence: null, usage: { input_tokens: 900, output_tokens: 300 } }) });
    });
    // before any race, the page says what to do
    await t.click("COACH");
    check("before a race, the coach says to finish one first", await t.until("/No finished race yet/.test(document.body.textContent)", 3000));
    await t.click("BACK");
    // a CITY RUSH run, gate to gate, gives the coach a report
    await t.click("CITY RUSH");
    await t.until(`/NEXT: CP 1/.test(${S}.city?.rush.hud(${S}.now)?.title ?? "")`, 120_000);
    const gates = await t.get(() => (window as G).speedy.city.rush.gates.map((g: G) => ({ x: g.x, y: g.y, z: g.z })));
    for (const g of gates) {
      await t.run(`${S}.player.teleport(${g.x}, ${g.y + 0.1}, ${g.z}, 0)`);
      await t.frames(4);
    }
    check("a finished race leaves a report for the coach", await t.until(`${S}.lastRun?.course === "CITY RUSH"`, 5000));
    await t.menu();
    await t.click("COACH");
    await t.until("!!document.querySelector('.coach-key')", 3000);
    check("the coach page shows exactly what will be sent", await t.get(() => /"course": "CITY RUSH"/.test(document.querySelector(".coach-sent pre")?.textContent ?? "")));
    await t.page.type(".coach-key", "sk-ant-e2e-not-a-real-key");
    await t.click("ASK THE COACH");
    const tips = await t.until("document.querySelectorAll('.coach-tip').length === 3", 20_000);
    check("the coach's three tips come back and are shown", tips, await t.get(() => document.querySelector(".coach-out")?.textContent?.slice(0, 80) ?? ""));
    const req = sent[0];
    check("one request, to the Messages API", sent.length === 1 && /\/v1\/messages/.test(req?.url ?? ""), `${sent.length} sent`);
    check("it names the configured model, the fallback and the schema", req?.body.model === "claude-opus-5-5" && req?.body.fallbacks === "default" && req?.body.output_config?.format?.type === "json_schema", JSON.stringify({ model: req?.body.model, fallbacks: req?.body.fallbacks }));
    const report = JSON.parse(String(req?.body.messages?.[0]?.content ?? "").replace(/^My run:\s*/, "") || "{}");
    check("it carries the run, with a split at every checkpoint", report.course === "CITY RUSH" && report.splits?.length === gates.length && report.splits.at(-1).at === "FINISH", `${report.splits?.length} splits: ${(report.splits ?? []).map((x: G) => x.at).join(", ")}`);
    check("the key goes in the request's Authorization header, and is kept in this browser", req?.headers["authorization"] === "Bearer sk-ant-e2e-not-a-real-key" && (await t.get(() => localStorage.getItem("speedy.coach.key"))) === "sk-ant-e2e-not-a-real-key", Object.keys(req?.headers ?? {}).join(","));
    // asking again about the same run is answered from the page, not a second request
    await t.click("BACK");
    await t.click("COACH");
    await t.until("document.querySelectorAll('.coach-tip').length === 3", 3000);
    check("the same run's advice is kept: no second request", sent.length === 1, `${sent.length} sent`);
    // a key the API refuses says so, in words the player can act on
    answer = "401";
    await t.click("ASK THE COACH");
    check("a refused key says what to do", await t.until("/API key was not accepted/.test(document.querySelector('.coach-error')?.textContent ?? '')", 20_000), await t.get(() => document.querySelector(".coach-out")?.textContent ?? ""));
  },

  async support(t, check) {
    await t.click("MOVEMENT LAB");
    await t.until(`${S}.region?.id === "lab"`);
    // a key the player saved for the coach, and an uncaught error that quotes it: neither may reach a report
    await t.run(`(() => { localStorage.setItem("speedy.coach.key", "sk-ant-e2e-secret-123"); setTimeout(() => { throw new Error("planted fault while calling with sk-ant-e2e-secret-123"); }, 0); })()`);
    check("an uncaught error raises the notice, with a way to copy a report", await t.until("/Something went wrong/.test(document.querySelector('.support-notice')?.textContent ?? '') && /COPY DIAGNOSTICS/.test(document.querySelector('.support-notice')?.textContent ?? '')", 5000));
    const report = JSON.parse((await t.run(`${S}.diagnostics()`)) as string);
    check("the report names the build, the browser's GPU and the place", /^\d+\.\d+\.\d+$/.test(report.build?.version) && report.build?.commit !== "dev" && typeof report.gpu === "string" && report.place === "lab", JSON.stringify(report.build));
    check("the report carries the error and frame-time percentiles", /planted fault/.test(report.errors?.[0]?.message ?? "") && report.frames?.frames > 0 && report.frames?.p99 >= report.frames?.p50, JSON.stringify(report.frames));
    check("no API key reaches the report, even one quoted in an error", !JSON.stringify(report).includes("sk-ant-e2e-secret-123"));
    // F3: the performance overlay, live
    await t.press("F3");
    check("F3 shows the performance overlay with live numbers", await t.until("/FPS [0-9]+/.test(document.querySelector('.perf-overlay')?.textContent ?? '') && !document.querySelector('.perf-overlay').hidden", 3000), await t.get(() => document.querySelector(".perf-overlay")?.textContent?.split(String.fromCharCode(10))[0] ?? ""));
    await t.press("F3");
    check("F3 again hides it", await t.get(() => !!(document.querySelector(".perf-overlay") as HTMLElement | null)?.hidden));
  },

  async a11y(t, check) {
    // Every menu page audited by axe-core against WCAG 2.1 A and AA. A serious or critical violation fails, named with
    // its rule and the elements it hit. The audit script is put into the page by the test tool, so the page's own
    // Content Security Policy is bypassed for this one section (it still holds everywhere else).
    await t.page.setBypassCSP(true);
    // and a system that asks for reduced motion: a first visit must start with the camera's motion at its minimum
    await t.page.emulateMediaFeatures([{ name: "prefers-reduced-motion", value: "reduce" }]);
    // (a first visit: the first load already saved its settings)
    await t.run("localStorage.clear()");
    await t.page.reload({ waitUntil: "load" });
    await t.page.waitForFunction(() => (window as G).speedy, { timeout: 60_000 });
    check("a system set to reduce motion starts with minimal camera motion", (await t.run(`${S}.settings.cameraMotion`)) === "minimal");
    const axe = readFileSync(createRequire(import.meta.url).resolve("axe-core/axe.min.js"), "utf8");
    await t.page.addScriptTag({ content: axe });
    const violations = async () =>
      (await t.run(`axe.run(document, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"] }, resultTypes: ["violations"] }).then((r) => r.violations.filter((v) => v.impact === "serious" || v.impact === "critical").map((v) => v.id + " (" + v.nodes.length + ": " + v.nodes.slice(0, 2).map((n) => n.target.join(" ")).join(", ") + ")"))`)) as string[];
    const audit = async (page: string) => {
      const found = await violations();
      check(`${page}: no serious WCAG 2.1 AA violations`, found.length === 0, found.join("; ").slice(0, 400));
    };
    // first, that the audit sees anything at all: a button with no name planted on the page must be caught
    await t.run(`(() => { const b = document.createElement("button"); b.id = "planted"; document.body.append(b); })()`);
    const planted = await violations();
    await t.run(`document.getElementById("planted").remove()`);
    check("the audit catches a planted fault (a button with no name)", planted.some((v) => v.startsWith("button-name")), planted.join("; ").slice(0, 200));
    await audit("start screen");
    for (const [label, page] of [["SETTINGS", "settings"], ["LEADERBOARDS", "leaderboards"], ["PROGRESS", "progress"], ["STATS", "stats"], ["COACH", "coach"]]) {
      await t.click(label);
      await t.frames(2);
      await audit(page);
      await t.click("BACK");
      await t.frames(2);
    }
    await t.click("MOVEMENT LAB");
    await t.until(`${S}.region?.id === "lab"`);
    await t.menu();
    await audit("pause menu");
  },

  async lifecycle(t, check) {
    // the lab is built once and kept: trips to the city and back leave the same collision and the same GPU memory. The
    // first trip is the baseline (it loads the city, which is kept by design); the next two must add nothing.
    const trip = async () => {
      await t.menu();
      await t.click("THE CITY");
      await t.until(`${S}.region?.id === "city"`, 120_000);
      await t.menu();
      await t.click("MOVEMENT LAB");
      await t.until(`${S}.region?.id === "lab"`);
      await t.frames(10);
    };
    // first, on a page that has not downloaded the city: THE CITY chosen, then the lab before the download is done.
    // The download finishing must not pull you out of the lab (it used to).
    await t.click("MOVEMENT LAB");
    await t.until(`${S}.region?.id === "lab"`);
    await t.run(`(() => { ${S}.go("city"); ${S}.go("lab"); })()`);
    await t.until(`!!${S}.city`, 120_000);
    await t.frames(10);
    check("a later choice wins over a city still downloading", await t.get(() => (window as G).speedy.region?.id === "lab"));
    await trip();
    const solids0 = await t.solids();
    const mem0 = await t.get(() => ({ ...(window as G).speedy.renderer.gl.info.memory }));
    await trip();
    await trip();
    const solids1 = await t.solids();
    const mem1 = await t.get(() => ({ ...(window as G).speedy.renderer.gl.info.memory }));
    check("back in the lab, its collision is as on the first visit", solids1 === solids0, `${solids0} -> ${solids1}`);
    check("two trips to the city and back leak no lab textures", mem1.textures <= mem0.textures, `textures ${mem0.textures} -> ${mem1.textures}`);
    // MOVEMENT LAB chosen from inside a course leaves the course (it used to resume it)
    await t.menu();
    await t.click("THE RUN");
    await t.until(`${S}.courses.active === "therun"`);
    await t.menu();
    await t.click("MOVEMENT LAB");
    check("MOVEMENT LAB from inside a course leaves the course", await t.until(`${S}.courses.active === null && Math.abs(${S}.player.pos.z - 4) < 1`, 3000));
  },
};

function report(secs: number): void {
  const failed = results.filter((r) => !r.ok);
  for (const r of results) console.log(`${r.ok ? "PASS" : "FAIL"}  [${r.section}] ${r.name}${r.detail ? `  (${r.detail})` : ""}`);
  console.log(`\n${results.length - failed.length} of ${results.length} checks pass in ${secs.toFixed(0)} s`);
  // on GitHub Actions, the same table on the run's summary page
  const summary = process.env.GITHUB_STEP_SUMMARY;
  if (summary) {
    const rows = results.map((r) => `| ${r.ok ? "✅" : "❌"} | ${r.section} | ${r.name} | ${r.detail.replace(/\|/g, "/")} |`);
    appendFileSync(summary, `## End-to-end\n\n${results.length - failed.length} of ${results.length} checks pass in ${secs.toFixed(0)} s\n\n| | Section | Check | Detail |\n| --- | --- | --- | --- |\n${rows.join("\n")}\n`);
  }
  process.exitCode = failed.length ? 1 : 0;
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
