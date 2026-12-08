// The menus: the start screen, the pause menu and the settings, as plain DOM over the game. Built here in code (no
// framework: a handful of panels does not need one), styled by src/ui/style.css.
//
// The menu owns no game state. It is handed the settings to show and calls back with every change, and it is handed
// what to offer (the places, whether a course is running); the game decides what each choice does.
import { type Settings, DEFAULTS } from "./settings";
import { ABILITIES } from "../abilities/abilities";
import { renderBinds } from "./binds";
import { leaderboards } from "../world/course/courses";
import { fmt } from "./hud";
import { savedKey, saveKey, type RunReport } from "../coach/report";
import type { CoachAdvice } from "../coach/coach";
import { copyText } from "./support";
import { readHistory, summarize } from "../world/course/history";
import { progressChart } from "./chart";

/** somewhere the menu can send you */
export interface Place {
  id: string;
  name: string;
  blurb: string;
  /** a card on the start screen */
  card?: boolean;
  accent?: string;
}

export interface MenuHooks {
  /** play: into the game, taking the mouse */
  play(): void;
  /** go to a place (and play) */
  go(id: string): void;
  /** a setting changed: the whole settings object, already updated */
  changed(s: Settings): void;
  /** the city's districts to drop into, when you are in the city */
  districts(): Array<{ id: string; name: string }>;
  district(id: string): void;
  /** restart the course or training you are in */
  restart(): void;
  /** the career stats, as rows of a name and a value */
  stats(): Array<[string, string]>;
  /** the last finished race, as the coach reads it */
  lastRun(): RunReport | null;
  /** the diagnostics report, as JSON, for a bug report */
  diagnostics(): string;
}

/** a DOM element, its attributes and its children, in one call */
function el<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Record<string, string> = {}, ...kids: Array<Node | string>): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === "class") e.className = v;
    else if (k === "text") e.textContent = v;
    else e.setAttribute(k, v);
  }
  for (const k of kids) e.append(k);
  return e;
}

function button(label: string, onClick: () => void, cls = "btn"): HTMLButtonElement {
  const b = el("button", { class: cls, text: label });
  b.addEventListener("click", onClick);
  return b;
}

export class Menu {
  private root: HTMLDivElement;
  visible = true;
  /** a refusal or a hint under the buttons (the browser would not give the mouse) */
  private hint: HTMLDivElement;
  private body: HTMLDivElement;
  private where: "start" | "pause" | "settings" | "boards" | "stats" | "coach" | "progress" = "start";
  private tab = "mouse";

  constructor(
    host: HTMLElement,
    private places: Place[],
    private hooks: MenuHooks,
    private settings: Settings,
  ) {
    this.root = el("div", { class: "menu" });
    this.body = el("div", { class: "menu-body" });
    this.hint = el("div", { class: "menu-hint" });
    this.root.append(this.body, this.hint);
    host.append(this.root);
    this.showStart();
  }

  private setBody(...kids: Node[]): void {
    this.body.replaceChildren(...kids);
    this.hint.textContent = "";
    this.root.classList.remove("hidden");
    this.visible = true;
    this.focusIndex = 0;
    this.focusFirst();
  }

  say(text: string): void {
    this.hint.textContent = text;
  }

  hide(): void {
    this.root.classList.add("hidden");
    this.visible = false;
  }

  /** the start screen: the title, and a card for each place */
  showStart(): void {
    this.where = "start";
    this.returnTo = "start";
    const title = el("div", { class: "title" }, el("h1", { text: "SPEEDY MOVEMENT" }), el("p", { text: "A first-person movement sandbox. Sprint, slide, climb, wall run and glide." }));
    const cards = el("div", { class: "cards" });
    for (const p of this.places.filter((x) => x.card)) {
      const c = el("button", { class: "card" }, el("h2", { text: p.name }), el("p", { text: p.blurb }));
      c.style.setProperty("--accent", p.accent ?? "#2ee6ff");
      c.addEventListener("click", () => this.hooks.go(p.id));
      cards.append(c);
    }
    const row = el("div", { class: "row" });
    row.append(button("LEADERBOARDS", () => this.showBoards()));
    row.append(button("PROGRESS", () => this.showProgress()));
    row.append(button("STATS", () => this.showStats()));
    row.append(button("COACH", () => this.showCoach()));
    row.append(button("SETTINGS", () => this.showSettings()));
    this.setBody(title, cards, row, el("p", { class: "small", text: "Esc opens this menu. Your settings are kept in this browser." }));
  }

  /** Esc in play: resume, and the ways out */
  showPause(inCourse = false): void {
    this.where = "pause";
    this.returnTo = "pause";
    this.pauseInCourse = inCourse;
    const list = el("div", { class: "col" }, button("RESUME", () => this.hooks.play(), "btn primary"));
    if (inCourse) list.append(button("RESTART", () => this.hooks.restart()));
    const d = this.hooks.districts();
    if (d.length) {
      const grid = el("div", { class: "grid2" });
      for (const x of d) grid.append(button(x.name, () => this.hooks.district(x.id), "btn small"));
      list.append(el("h3", { text: "DROP INTO" }), grid);
    }
    list.append(el("h3", { text: "GO TO" }));
    for (const p of this.places) list.append(button(p.name, () => this.hooks.go(p.id)));
    list.append(button("LEADERBOARDS", () => this.showBoards()));
    list.append(button("PROGRESS", () => this.showProgress()));
    list.append(button("STATS", () => this.showStats()));
    list.append(button("COACH", () => this.showCoach()));
    list.append(button("SETTINGS", () => this.showSettings()));
    list.append(button("MAIN MENU", () => this.showStart()));
    this.setBody(el("div", { class: "title small" }, el("h1", { text: "PAUSED" })), list);
  }

  /**
   * Back from Settings, Leaderboards or Stats: to the screen they were opened from, the pause menu with its RESTART if
   * it had one. Kept in fields, set only by the start and pause screens: worked out from where the menu was, a click on
   * a settings tab (which shows Settings again) made Back go to the start screen, and Back to the pause menu lost RESTART.
   */
  private returnTo: "start" | "pause" = "start";
  private pauseInCourse = false;
  private back(): void {
    if (this.returnTo === "pause") this.showPause(this.pauseInCourse);
    else this.showStart();
  }

  /**
   * Progress: every finish on each course, charted oldest to newest with the best-so-far line over them, and four
   * numbers: attempts, the best, a typical run now (the median of the last ten), and how much faster that is than a
   * typical run at the start (the median of the first ten), once there are twenty finishes to compare.
   */
  showProgress(): void {
    this.where = "progress";
    const ACCENT: Record<string, string> = { therun: "#2ee6ff", training: "#7ddc8a", rush: "#ffb020" };
    const wrap = el("div", { class: "progress" });
    for (const b of leaderboards()) {
      const p = summarize(readHistory(b.id));
      const card = el("div", { class: "progress-card" }, el("h3", { text: b.title }));
      if (!p.attempts) {
        card.append(el("p", { class: "empty", text: "No finishes yet." }));
      } else {
        const tile = (label: string, value: string) => el("div", { class: "tile" }, el("span", { text: label }), el("b", { text: value }));
        const better = p.improvement === null ? "after 20 runs" : `${p.improvement >= 0 ? "" : "+"}${Math.abs(p.improvement * 100).toFixed(0)}% ${p.improvement >= 0 ? "faster" : "slower"}`;
        card.append(el("div", { class: "tiles" }, tile("ATTEMPTS", String(p.attempts)), tile("BEST", fmt(p.best!)), tile("TYPICAL NOW", fmt(p.recentMedian!)), tile("VS YOUR FIRST 10", better)));
        card.append(progressChart(p.series, `${b.title}: ${p.attempts} finishes, best ${fmt(p.best!)}`, ACCENT[b.id] ?? "#2ee6ff"));
      }
      wrap.append(card);
    }
    const done = button("BACK", () => this.back(), "btn primary");
    this.setBody(el("div", { class: "title small" }, el("h1", { text: "PROGRESS" }), el("p", { text: "Every finish on each course, kept in this browser. The bright line is your best so far." })), wrap, el("div", { class: "row" }, done));
  }

  /** each course's ten fastest finishes in this browser, with the rank each earned and the day it was set */
  showBoards(): void {
    this.where = "boards";
    const wrap = el("div", { class: "boards" });
    for (const b of leaderboards()) {
      const table = el("table", { class: "board" });
      table.append(el("tr", {}, el("th", { text: "#" }), el("th", { text: "TIME" }), el("th", { text: "RANK" }), el("th", { text: "DATE" })));
      if (!b.entries.length) table.append(el("tr", {}, el("td", { colspan: "4", class: "empty", text: "No finishes yet. Set the first time." })));
      b.entries.forEach((e, i) => table.append(el("tr", i === 0 ? { class: "top" } : {}, el("td", { text: String(i + 1) }), el("td", { text: fmt(e.time) }), el("td", { text: e.rank }), el("td", { text: e.date }))));
      wrap.append(el("div", { class: "board-col" }, el("h3", { text: b.title }), table));
    }
    const done = button("BACK", () => this.back(), "btn primary");
    this.setBody(el("div", { class: "title small" }, el("h1", { text: "LEADERBOARDS" }), el("p", { text: "Your ten fastest finishes on each course, kept in this browser." })), wrap, el("div", { class: "row" }, done));
  }

  /** career stats: distance, time, top speed and every move landed, across every visit in this browser */
  showStats(): void {
    this.where = "stats";
    const table = el("table", { class: "board" });
    const rows = this.hooks.stats();
    rows.forEach(([name, value], i) => table.append(el("tr", i === 4 ? { class: "split" } : {}, el("td", { text: name }), el("td", { text: value }))));
    if (rows.length <= 4) table.append(el("tr", {}, el("td", { colspan: "2", class: "empty", text: "Land a superglide, a wallbounce or a wall run and it is counted here." })));
    const done = button("BACK", () => this.back(), "btn primary");
    this.setBody(el("div", { class: "title small" }, el("h1", { text: "STATS" }), el("p", { text: "Everything you have done, across every visit in this browser." })), el("div", { class: "boards" }, table), el("div", { class: "row" }, done));
  }

  /**
   * The AI coach: the last race's report, the player's own API key, and three tips back from Claude. The report is shown
   * in full before anything is sent, and the advice for a run is kept, so asking twice about one run costs one request.
   */
  showCoach(): void {
    this.where = "coach";
    const run = this.hooks.lastRun();
    const done = button("BACK", () => this.back(), "btn primary");
    const head = el("div", { class: "title small" }, el("h1", { text: "COACH" }), el("p", { text: "Finish THE RUN or CITY RUSH, and Claude reads the run: your splits against your best, every move you landed and every miss with its cause. Three tips come back." }));
    if (!run) {
      this.setBody(head, el("p", { class: "coach-empty", text: "No finished race yet. Finish THE RUN or CITY RUSH, then come back here." }), el("div", { class: "row" }, done));
      return;
    }
    const keyBox = el("input", { type: "password", placeholder: "sk-ant-...", autocomplete: "off", spellcheck: "false", class: "coach-key" }) as HTMLInputElement;
    keyBox.value = savedKey();
    // (a form, so the browser treats the key as a password field it can manage; submitting it does nothing)
    const keyRow = el("form", { class: "coach-keyrow" }, el("label", { text: "Your Anthropic API key" }), keyBox, button("FORGET KEY", () => {
      saveKey("");
      keyBox.value = "";
    }, "btn small"));
    keyRow.addEventListener("submit", (e) => e.preventDefault());
    const note = el("p", { class: "small", text: "Kept only in this browser and sent only to Anthropic's API, from this page. Each question is one request on your account." });
    const out = el("div", { class: "coach-out" });
    const sent = el("details", { class: "coach-sent" }, el("summary", { text: "What gets sent" }), el("pre", { text: JSON.stringify(run, null, 2) }));
    const summary = `${run.course}: ${fmt(run.time)}, rank ${run.rank}${run.newBest ? ", a new best" : run.previousBest !== null ? `, best ${fmt(run.previousBest)}` : ""}`;
    const show = (a: CoachAdvice) => {
      out.replaceChildren(el("p", { class: "coach-summary", text: a.summary }), ...a.tips.map((t, i) => el("div", { class: "coach-tip" }, el("h3", { text: `${i + 1}. ${t.title}` }), el("p", { class: "coach-where", text: t.where }), el("p", { text: t.detail }), el("p", { class: "coach-drill", text: `Practise: ${t.drill}` }))));
    };
    const ask = button("ASK THE COACH", async () => {
      saveKey(keyBox.value.trim());
      ask.disabled = true;
      out.replaceChildren(el("p", { class: "coach-wait", text: "The coach is reading your run..." }));
      try {
        // the coach, its schema and the API client load on the first question only
        const { askCoach } = await import("../coach/coach");
        const advice = await askCoach(run, keyBox.value);
        this.advice = { run, advice };
        show(advice);
      } catch (e) {
        out.replaceChildren(el("p", { class: "coach-error", text: (e as Error).name === "CoachError" ? (e as Error).message : `Something went wrong: ${(e as Error).message}` }));
      } finally {
        ask.disabled = false;
      }
    }, "btn primary");
    if (this.advice?.run === run) show(this.advice.advice);
    this.setBody(head, el("p", { class: "coach-run", text: summary }), keyRow, note, el("div", { class: "row" }, ask, done), out, sent);
  }
  /** the coach's answer for the last run asked about */
  private advice: { run: RunReport; advice: CoachAdvice } | null = null;

  /** the settings, a tab at a time; every change is applied and saved at once */
  showSettings(): void {
    this.where = "settings";
    const s = this.settings;
    const tabs: Array<[string, string]> = [
      ["mouse", "MOUSE & VIEW"],
      ["movement", "MOVEMENT"],
      ["video", "VIDEO"],
      ["controls", "CONTROLS"],
      ["pad", "CONTROLLER"],
      ["audio", "AUDIO"],
    ];
    const bar = el("div", { class: "tabs" });
    for (const [id, label] of tabs) bar.append(button(label, () => ((this.tab = id), this.showSettings()), id === this.tab ? "tab on" : "tab"));
    const page = el("div", { class: "settings" });
    const changed = () => this.hooks.changed(s);
    const num = (label: string, get: () => number, set: (v: number) => void, min: number, max: number, step: number) => {
      const input = el("input", { type: "number", min: String(min), max: String(max), step: String(step) });
      input.value = String(get());
      input.addEventListener("change", () => {
        // (0 is a value: "|| get()" put a typed 0, a muted volume or no deadzone, back to what it was)
        const n = Number(input.value);
        const v = input.value.trim() !== "" && Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : get();
        input.value = String(v);
        set(v);
        changed();
      });
      // (a wheel over a focused number box scrolled the value, not the page)
      input.addEventListener(
        "wheel",
        (e) => {
          e.preventDefault();
          input.blur();
        },
        { passive: false },
      );
      page.append(el("label", {}, el("span", { text: label }), input));
    };
    const pick = <T extends string>(label: string, get: () => T, set: (v: T) => void, options: Array<[T, string]>) => {
      const sel = el("select");
      for (const [v, name] of options) sel.append(el("option", { value: v, text: name }));
      sel.value = get();
      sel.addEventListener("change", () => {
        set(sel.value as T);
        changed();
      });
      page.append(el("label", {}, el("span", { text: label }), sel));
    };
    const toggle = (label: string, get: () => boolean, set: (v: boolean) => void) => {
      const box = el("input", { type: "checkbox" });
      box.checked = get();
      box.addEventListener("change", () => {
        set(box.checked);
        changed();
      });
      page.append(el("label", {}, el("span", { text: label }), box));
    };
    switch (this.tab) {
      case "mouse":
        num("Centimetres per 360", () => s.cm360, (v) => (s.cm360 = v), 5, 120, 0.5);
        num("Mouse DPI", () => s.dpi, (v) => (s.dpi = v), 100, 32000, 50);
        toggle("Invert look", () => s.invertY, (v) => (s.invertY = v));
        num("Field of view (4:3 horizontal)", () => s.fov, (v) => (s.fov = v), 70, 120, 1);
        pick("Camera motion", () => s.cameraMotion, (v) => (s.cameraMotion = v), [
          ["normal", "Normal"],
          ["minimal", "Minimal"],
          ["off", "Off"],
        ]);
        break;
      case "movement":
        pick("Sprint", () => s.sprintMode, (v) => (s.sprintMode = v), [
          ["always", "Always (any direction)"],
          ["auto", "Auto (forward)"],
          ["hold", "Hold the key"],
          ["toggle", "Press to sprint"],
        ]);
        toggle("Mantle boost (hold jump to superglide)", () => s.mantleBoost, (v) => (s.mantleBoost = v));
        pick("Ability", () => s.ability, (v) => (s.ability = v), ABILITIES.map((a) => [a.id, `${a.name}: ${a.blurb}`] as [typeof a.id, string]));
        toggle("No ability cooldowns (practice)", () => s.freeAbilities, (v) => (s.freeAbilities = v));
        break;
      case "video":
        num("Render scale", () => s.renderScale, (v) => (s.renderScale = v), 0.5, 1, 0.05);
        toggle("Shadows", () => s.shadows, (v) => (s.shadows = v));
        toggle("Bloom", () => s.bloom, (v) => (s.bloom = v));
        toggle("Show FPS", () => s.showFps, (v) => (s.showFps = v));
        break;
      case "controls":
        renderBinds(page, s.binds, () => changed());
        break;
      case "pad":
        num("Look speed (1 to 8)", () => s.pad.look, (v) => (s.pad.look = v), 1, 8, 1);
        num("Inner deadzone", () => s.pad.deadzone, (v) => (s.pad.deadzone = v), 0, 0.3, 0.01);
        num("Outer deadzone", () => s.pad.outerDeadzone, (v) => (s.pad.outerDeadzone = v), 0, 0.3, 0.01);
        num("Response curve", () => s.pad.exponent, (v) => (s.pad.exponent = v), 1, 3, 0.1);
        toggle("Auto sprint (stick forward)", () => s.pad.autoSprint, (v) => (s.pad.autoSprint = v));
        toggle("Invert look", () => s.pad.invertY, (v) => (s.pad.invertY = v));
        pick("Button prompts", () => s.pad.prompts, (v) => (s.pad.prompts = v), [
          ["auto", "From the controller"],
          ["xbox", "Xbox"],
          ["playstation", "PlayStation"],
        ]);
        break;
      case "audio":
        num("Volume (0 to 1)", () => s.volume, (v) => (s.volume = v), 0, 1, 0.05);
        break;
    }
    const reset = button("RESET THIS PAGE", () => {
      const d = structuredClone(DEFAULTS);
      if (this.tab === "mouse") Object.assign(s, { cm360: d.cm360, dpi: d.dpi, invertY: d.invertY, fov: d.fov, cameraMotion: d.cameraMotion });
      else if (this.tab === "movement") Object.assign(s, { sprintMode: d.sprintMode, mantleBoost: d.mantleBoost, ability: d.ability, freeAbilities: d.freeAbilities });
      else if (this.tab === "video") Object.assign(s, { renderScale: d.renderScale, shadows: d.shadows, bloom: d.bloom, showFps: d.showFps });
      else if (this.tab === "controls") s.binds = {};
      else if (this.tab === "pad") s.pad = d.pad;
      else if (this.tab === "audio") s.volume = d.volume;
      changed();
      this.showSettings();
    });
    const done = button("BACK", () => this.back(), "btn primary");
    const diag = button("COPY DIAGNOSTICS", async () => {
      diag.textContent = (await copyText(this.hooks.diagnostics())) ? "COPIED" : "SELECTED: PRESS CTRL+C";
    });
    this.setBody(el("div", { class: "title small" }, el("h1", { text: "SETTINGS" })), bar, page, el("div", { class: "row" }, reset, diag, done), el("p", { class: "small", text: "Copy diagnostics for a bug report: the game's version, your browser and graphics card, your settings and recent errors. No API key is ever included. F3 shows the performance overlay." }));
    this.where = "settings";
  }

  // ---------- a controller in the menu ----------
  private focusIndex = 0;
  private focusables(): HTMLElement[] {
    return Array.from(this.body.querySelectorAll<HTMLElement>("button, select, input"));
  }
  private focusFirst(): void {
    if (!this.padDriven) return;
    this.focusables()[this.focusIndex]?.focus();
  }
  /** a controller moved the menu this visit: show its focus */
  private padDriven = false;

  /** one frame of the pad in the menu: up and down move, A presses, B goes back */
  pad(up: boolean, down: boolean, press: boolean, back: boolean): void {
    if (!this.visible) return;
    const list = this.focusables();
    if (!list.length) return;
    if (up || down || press || back) this.padDriven = true;
    if (up) this.focusIndex = (this.focusIndex - 1 + list.length) % list.length;
    if (down) this.focusIndex = (this.focusIndex + 1) % list.length;
    if (up || down) list[this.focusIndex].focus();
    if (press) (document.activeElement as HTMLElement | null)?.click();
    if (back) {
      if (this.where === "settings" || this.where === "boards" || this.where === "stats" || this.where === "coach" || this.where === "progress") this.back();
      else if (this.where === "pause") this.hooks.play();
    }
  }
}
