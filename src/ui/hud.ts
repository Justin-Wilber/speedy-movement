// The HUD, drawn each frame on a 2D canvas over the game: the speed, the tech the controller named, what a key would do
// here, and whatever the place adds (the speed trap, a course's clock, a training step, the superglide trainer).
//
// It is drawn from a plain state object the game builds each frame (HudState), never from the game's own objects, so
// what is on screen is exactly what that object says and a screenshot of a state can be reasoned about.
import type * as THREE from "three";
import cfg from "../config/hud.json";
import type { TrainerHud } from "./trainer";

const C = cfg.colors;

export interface TechLine {
  name: string;
  detail: string;
  good: boolean;
  at: number;
}

export interface HudState {
  now: number;
  /** horizontal speed, m/s */
  speed: number;
  stance: string;
  tech: TechLine[];
  /** a key and what it does here (a rope in reach, a ladder ahead) */
  prompt: { key: string; text: string } | null;
  notice: { text: string; at: number } | null;
  fps: number | null;
  /** the keys, on the left, until hidden */
  keyHints: Array<[string, string]> | null;
  trainer: TrainerHud | null;
  /** the superglide window is open: a ring on the crosshair */
  cue: boolean;
  /** the lab's speed trap, for a few seconds after it reads */
  trap: { speed: number; age: number } | null;
  /** the wall run's lean, -1 to 1: streaks down that side */
  wall: number;
  ability: { name: string; key: string; left: number; fraction: number } | null;
  /** the place you just walked into, for a few seconds */
  place: { name: string; age: number } | null;
  course: CourseHud | null;
  tutorial: TutorialHud | null;
  /** the camera, for anything placed in the world (a training marker) */
  camera: THREE.Camera;
}

export interface CourseHud {
  title: string;
  /** the clock, or null before the start line */
  time: number | null;
  /** each room's split as it was reached, against the best */
  splits: Array<{ name: string; time: number; best: number | null }>;
  best: number | null;
  /** the run just finished: its time, rank and whether it beat the best */
  finished: { time: number; rank: string; best: number | null; newBest: boolean; place: number | null; of: number; age: number } | null;
  /** what to do before the clock starts (each course says it its own way) */
  hint?: string;
  /** where to go next, drawn as a marker (CITY RUSH's next gate) */
  marker?: THREE.Vector3 | null;
}

export interface TutorialHud {
  step: number;
  of: number;
  title: string;
  text: string;
  /** where to go, if not there yet */
  marker: THREE.Vector3 | null;
  /** 0..1 of the skip hold */
  skip: number;
  done: boolean;
}

export class Hud {
  private ctx: CanvasRenderingContext2D;
  private w = 0;
  private h = 0;
  /** the scale: 1 at 1080 lines */
  private u = 1;

  constructor(private canvas: HTMLCanvasElement) {
    this.ctx = canvas.getContext("2d")!;
    window.addEventListener("resize", () => this.resize());
    this.resize();
  }

  private resize(): void {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    this.canvas.width = Math.round(window.innerWidth * dpr);
    this.canvas.height = Math.round(window.innerHeight * dpr);
    this.canvas.style.width = `${window.innerWidth}px`;
    this.canvas.style.height = `${window.innerHeight}px`;
    this.w = this.canvas.width;
    this.h = this.canvas.height;
    this.u = this.h / 1080;
  }

  private font(weight: number, px: number, family = "Rajdhani, Impact, sans-serif"): string {
    return `${weight} ${Math.round(px)}px ${family}`;
  }

  private text(s: string, x: number, y: number, weight: number, px: number, color: string, align: CanvasTextAlign = "left", family?: string): void {
    const c = this.ctx;
    c.font = this.font(weight, px, family);
    c.textAlign = align;
    c.textBaseline = "alphabetic";
    c.fillStyle = "rgba(0,0,0,0.55)";
    c.fillText(s, x + px * 0.06, y + px * 0.06);
    c.fillStyle = color;
    c.fillText(s, x, y);
  }

  private plate(x: number, y: number, w: number, h: number, accent: string | null = null): void {
    const c = this.ctx;
    c.fillStyle = C.plate;
    c.fillRect(x, y, w, h);
    if (accent) {
      c.fillStyle = accent;
      c.fillRect(x, y, 3 * this.u, h);
    }
  }

  /** nothing on the HUD: the menu is up, and the HUD's titles and cards drew straight through its pages */
  clear(): void {
    this.ctx.clearRect(0, 0, this.w, this.h);
  }

  draw(s: HudState): void {
    const c = this.ctx;
    c.clearRect(0, 0, this.w, this.h);
    this.drawCrosshair(s);
    this.drawSpeed(s);
    this.drawFeed(s);
    this.drawPrompt(s);
    this.drawNotice(s);
    this.drawTrap(s);
    this.drawHints(s);
    this.drawWall(s);
    this.drawAbility(s);
    this.drawTrainer(s);
    this.drawPlace(s);
    this.drawCourse(s);
    this.drawTutorial(s);
    if (s.fps !== null) this.text(`${Math.round(s.fps)} FPS`, this.w - 16 * this.u, 28 * this.u, 600, 18 * this.u, C.dim, "right");
  }

  private drawCrosshair(s: HudState): void {
    const c = this.ctx;
    const u = this.u;
    const cx = this.w / 2;
    const cy = this.h / 2;
    c.fillStyle = "rgba(0,0,0,0.6)";
    c.beginPath();
    c.arc(cx, cy, 3.2 * u, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = C.text;
    c.beginPath();
    c.arc(cx, cy, 2 * u, 0, Math.PI * 2);
    c.fill();
    if (s.cue) {
      c.strokeStyle = C.good;
      c.lineWidth = 2.5 * u;
      c.beginPath();
      c.arc(cx, cy, 14 * u, 0, Math.PI * 2);
      c.stroke();
    }
  }

  /** the speed: big, bottom centre, in m/s with km/h under it and a bar to the slide's cap */
  private drawSpeed(s: HudState): void {
    const u = this.u;
    const cx = this.w / 2;
    const y = this.h - 70 * u;
    const v = s.speed;
    this.text(v.toFixed(1), cx, y, 700, 54 * u, C.text, "center");
    this.text(`M/S  ·  ${Math.round(v * 3.6)} KM/H  ·  ${s.stance.toUpperCase()}`, cx, y + 24 * u, 600, 16 * u, C.dim, "center");
    const bw = 260 * u;
    const c = this.ctx;
    c.fillStyle = "rgba(255,255,255,0.12)";
    c.fillRect(cx - bw / 2, y + 34 * u, bw, 4 * u);
    const k = Math.min(1, v / cfg.speedMax);
    c.fillStyle = k > 0.68 ? C.gold : C.accent;
    c.fillRect(cx - bw / 2, y + 34 * u, bw * k, 4 * u);
  }

  /** what the controller named: newest at the bottom, fading out */
  private drawFeed(s: HudState): void {
    const u = this.u;
    const x = this.w - 24 * u;
    let y = this.h * 0.62;
    const lines = s.tech.filter((t) => s.now - t.at < cfg.feedSeconds).slice(-cfg.feedRows);
    for (let i = lines.length - 1; i >= 0; i--) {
      const t = lines[i];
      const age = s.now - t.at;
      this.ctx.globalAlpha = Math.max(0, Math.min(1, (cfg.feedSeconds - age) / 0.6));
      this.text(t.name, x, y, 700, 24 * u, t.good ? C.good : C.bad, "right");
      if (t.detail) this.text(t.detail, x, y + 18 * u, 500, 14 * u, C.dim, "right", "Inter, sans-serif");
      y -= 46 * u;
    }
    this.ctx.globalAlpha = 1;
  }

  private drawPrompt(s: HudState): void {
    if (!s.prompt) return;
    const u = this.u;
    const cx = this.w / 2;
    const y = this.h * 0.66;
    const c = this.ctx;
    c.font = this.font(700, 20 * u);
    const kw = c.measureText(s.prompt.key).width + 18 * u;
    c.font = this.font(600, 20 * u);
    const tw = c.measureText(s.prompt.text).width;
    const w = kw + tw + 26 * u;
    this.plate(cx - w / 2, y - 26 * u, w, 36 * u);
    c.fillStyle = C.accent;
    c.fillRect(cx - w / 2 + 6 * u, y - 21 * u, kw, 26 * u);
    this.text(s.prompt.key, cx - w / 2 + 6 * u + kw / 2, y - 1 * u, 700, 20 * u, "#0b0d12", "center");
    this.text(s.prompt.text, cx - w / 2 + kw + 16 * u, y - 1 * u, 600, 20 * u, C.text);
  }

  private drawNotice(s: HudState): void {
    if (!s.notice) return;
    const age = s.now - s.notice.at;
    if (age > cfg.noticeSeconds) return;
    this.ctx.globalAlpha = Math.min(1, (cfg.noticeSeconds - age) / 0.4);
    this.text(s.notice.text, this.w / 2, this.h * 0.4, 700, 30 * this.u, C.gold, "center");
    this.ctx.globalAlpha = 1;
  }

  private drawTrap(s: HudState): void {
    if (!s.trap || s.trap.age > 4) return;
    const u = this.u;
    this.ctx.globalAlpha = Math.min(1, (4 - s.trap.age) / 0.6);
    this.text(`SPEED TRAP  ${s.trap.speed.toFixed(2)} M/S`, this.w / 2, 150 * u, 700, 34 * u, C.gold, "center");
    this.ctx.globalAlpha = 1;
  }

  private drawHints(s: HudState): void {
    if (!s.keyHints) return;
    const u = this.u;
    const x = 20 * u;
    let y = this.h * 0.32;
    const h = (s.keyHints.length + 1) * 24 * u + 12 * u;
    this.plate(x - 8 * u, y - 24 * u, 260 * u, h, C.accent);
    for (const [k, what] of s.keyHints) {
      this.text(k, x + 4 * u, y, 700, 18 * u, C.accent);
      this.text(what, x + 96 * u, y, 500, 17 * u, C.text);
      y += 24 * u;
    }
    this.text("hide these: /", x + 4 * u, y, 500, 14 * u, C.dim);
  }

  /** streaks down the side of the wall you are running, as strong as the lean */
  private drawWall(s: HudState): void {
    const k = Math.abs(s.wall);
    if (k < 0.05) return;
    const c = this.ctx;
    const x = s.wall > 0 ? this.w : 0;
    const g = c.createLinearGradient(x, 0, this.w / 2, 0);
    g.addColorStop(0, `rgba(59,139,255,${0.32 * k})`);
    g.addColorStop(0.35, "rgba(59,139,255,0)");
    c.fillStyle = g;
    c.fillRect(0, 0, this.w, this.h);
  }

  /** the ability: its name and key, and a ring that fills back as the cooldown runs */
  private drawAbility(s: HudState): void {
    const a = s.ability;
    if (!a) return;
    const c = this.ctx;
    const u = this.u;
    const x = 90 * u;
    const y = this.h - 96 * u;
    const r = 36 * u;
    c.fillStyle = C.plate;
    c.beginPath();
    c.arc(x, y, r, 0, Math.PI * 2);
    c.fill();
    c.lineWidth = 5 * u;
    c.strokeStyle = "rgba(255,255,255,0.15)";
    c.beginPath();
    c.arc(x, y, r - 4 * u, 0, Math.PI * 2);
    c.stroke();
    c.strokeStyle = a.left > 0 ? C.dim : C.accent;
    c.beginPath();
    c.arc(x, y, r - 4 * u, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * (1 - a.fraction));
    c.stroke();
    this.text(a.left > 0 ? a.left.toFixed(1) : a.key, x, y + 8 * u, 700, 24 * u, a.left > 0 ? C.dim : C.text, "center");
    this.text(a.name, x, y + r + 24 * u, 700, 20 * u, a.left > 0 ? C.dim : C.accent, "center");
  }

  /** the superglide trainer's bar: time runs left to right, the right edge is the mantle's end */
  private drawTrainer(s: HudState): void {
    const t = s.trainer;
    if (!t) return;
    const c = this.ctx;
    const u = this.u;
    const cx = this.w / 2;
    const w = 320 * u;
    const y = this.h * 0.6;
    const x0 = cx - w / 2;
    c.globalAlpha = t.live ? 1 : Math.max(0, 1 - Math.max(0, t.age - 1.8) / 0.7);
    const xAt = (before: number) => x0 + w * (1 - Math.max(0, Math.min(t.span, before)) / t.span);
    c.fillStyle = "rgba(0,0,0,0.55)";
    c.fillRect(x0, y, w, 12 * u);
    c.fillStyle = "rgba(125,220,138,0.55)";
    c.fillRect(xAt(t.window), y, x0 + w - xAt(t.window), 12 * u);
    // a good glide puts the two marks one frame apart: JUMP's label a row above CROUCH's so neither hides the other
    const mark = (before: number | null, label: string, col: string, lift: number) => {
      if (before === null) return;
      const x = xAt(before);
      c.fillStyle = col;
      c.fillRect(x - 1.5 * u, y - (6 + lift) * u, 3 * u, (24 + lift) * u);
      this.text(label, x, y - (9 + lift) * u, 700, 13 * u, col, "center");
    };
    mark(t.jump, "JUMP", C.gold, 14);
    mark(t.crouch, "CROUCH", "#8fd8ff", 0);
    // the needle: the time left in the mantle, to jump on
    if (t.left !== null) {
      c.fillStyle = C.text;
      c.fillRect(xAt(t.left) - 1 * u, y - 3 * u, 2 * u, 18 * u);
    }
    const verdict = t.result === "SUPERGLIDE" ? `SUPERGLIDE${t.frames !== null ? `  ·  ${t.frames} FRAME${t.frames === 1 ? "" : "S"}` : ""}` : t.result === "MISS" ? `MISS  ·  ${t.reason}` : "";
    if (verdict) this.text(verdict, cx, y + 36 * u, 700, 18 * u, t.result === "SUPERGLIDE" ? C.good : C.bad, "center");
    // the last ten tries
    t.tries.forEach((ok, i) => {
      c.fillStyle = ok ? C.good : C.bad;
      c.fillRect(x0 + i * 12 * u, y + 46 * u, 8 * u, 8 * u);
    });
    c.globalAlpha = 1;
  }

  private drawPlace(s: HudState): void {
    const p = s.place;
    if (!p || p.age > 3.5) return;
    this.ctx.globalAlpha = Math.min(1, p.age / 0.3, (3.5 - p.age) / 0.8);
    // under a course's clock and splits when one is on: drawn at its usual height, the name sat on the splits
    const splits = s.course ? Math.min(4, s.course.splits.length) : 0;
    const y = s.course ? (150 + splits * 22) * this.u : 120 * this.u;
    this.text(p.name, this.w / 2, y, 700, (s.course ? 30 : 44) * this.u, C.accent, "center");
    this.ctx.globalAlpha = 1;
  }

  /** a timed course: the clock top centre, the splits under it, the finish card */
  private drawCourse(s: HudState): void {
    const k = s.course;
    if (!k) return;
    const u = this.u;
    const cx = this.w / 2;
    this.text(k.title, cx, 44 * u, 700, 22 * u, C.accent, "center");
    if (k.time !== null) this.text(fmt(k.time), cx, 86 * u, 700, 44 * u, C.text, "center");
    else {
      const hint = k.hint ?? "CROSS THE GREEN LINE TO START";
      this.text(k.best !== null ? `BEST ${fmt(k.best)}  ·  ${hint}` : hint, cx, 80 * u, 600, 20 * u, C.dim, "center");
    }
    if (k.marker && !(k.finished && k.finished.age < 8)) this.drawMarker(s, k.marker, "NEXT GATE", 120 * u);
    let y = 120 * u;
    for (const sp of k.splits.slice(-4)) {
      const diff = sp.best !== null ? sp.time - sp.best : null;
      this.text(`${sp.name}  ${fmt(sp.time)}`, cx - 8 * u, y, 600, 17 * u, C.text, "right");
      if (diff !== null) this.text(`${diff <= 0 ? "-" : "+"}${Math.abs(diff).toFixed(2)}`, cx + 8 * u, y, 700, 17 * u, diff <= 0 ? C.good : C.bad);
      y += 22 * u;
    }
    const f = k.finished;
    if (f && f.age < 8) {
      const w = 420 * u;
      const y0 = this.h * 0.3;
      this.plate(cx - w / 2, y0, w, 178 * u, C.gold);
      // where the time landed on the course's leaderboard (its ten fastest in this browser)
      this.text(f.place !== null ? `LEADERBOARD #${f.place} OF ${f.of}` : "OFF THE TOP TEN", cx, y0 + 156 * u, 700, 18 * u, f.place === 1 ? C.gold : C.accent, "center");
      this.text("FINISHED", cx, y0 + 38 * u, 700, 26 * u, C.gold, "center");
      this.text(fmt(f.time), cx, y0 + 88 * u, 700, 50 * u, C.text, "center");
      this.text(`RANK ${f.rank}${f.newBest ? "  ·  NEW BEST" : f.best !== null ? `  ·  BEST ${fmt(f.best)}` : ""}`, cx, y0 + 124 * u, 700, 20 * u, f.newBest ? C.good : C.dim, "center");
    }
  }

  /**
   * A marker toward a place in the world: a diamond where it is on screen, or held to the screen's edge toward it when it
   * is off to the side or behind, so where to go is never a guess. `top` keeps it below a panel at the top.
   */
  private drawMarker(s: HudState, at: THREE.Vector3, label: string, top: number): void {
    const c = this.ctx;
    const u = this.u;
    const v = at.clone().project(s.camera);
    const pad = 70 * u;
    let x = (v.x * 0.5 + 0.5) * this.w;
    let y = (-v.y * 0.5 + 0.5) * this.h;
    if (v.z > 1) {
      x = this.w - x;
      y = this.h - pad;
    }
    x = Math.max(pad, Math.min(this.w - pad, x));
    y = Math.max(pad + top, Math.min(this.h - pad, y));
    c.strokeStyle = C.gold;
    c.lineWidth = 4 * u;
    c.beginPath();
    c.moveTo(x, y - 22 * u);
    c.lineTo(x + 16 * u, y);
    c.lineTo(x, y + 22 * u);
    c.lineTo(x - 16 * u, y);
    c.closePath();
    c.stroke();
    this.text(label, x, y + 44 * u, 700, 18 * u, C.gold, "center");
  }

  /** a training step: the room, what to do, the skip bar, and a marker toward where to go */
  private drawTutorial(s: HudState): void {
    const t = s.tutorial;
    if (!t) return;
    const c = this.ctx;
    const u = this.u;
    const cx = this.w / 2;
    const w = Math.min(this.w - 32 * u, 980 * u);
    const y0 = 40 * u;
    c.font = this.font(600, 24 * u, "Inter, sans-serif");
    const lines: string[] = [];
    let line = "";
    for (const wd of t.text.split(" ")) {
      const next = line ? `${line} ${wd}` : wd;
      if (c.measureText(next).width > w - 60 * u && line) {
        lines.push(line);
        line = wd;
      } else line = next;
    }
    if (line) lines.push(line);
    const h = (70 + lines.length * 30) * u;
    this.plate(cx - w / 2, y0, w, h);
    c.fillStyle = t.done ? C.gold : C.good;
    c.fillRect(cx - w / 2, y0, w * (t.step / t.of), 5 * u);
    this.text(t.done ? t.title : `TRAINING ${t.step} / ${t.of}  ·  ${t.title}`, cx, y0 + 44 * u, 700, 34 * u, t.done ? C.gold : C.good, "center");
    lines.forEach((l, i) => this.text(l, cx, y0 + (78 + i * 30) * u, 600, 24 * u, C.text, "center", "Inter, sans-serif"));
    if (t.skip > 0) {
      c.fillStyle = "rgba(255,255,255,0.15)";
      c.fillRect(cx - 100 * u, y0 + h + 8 * u, 200 * u, 6 * u);
      c.fillStyle = C.gold;
      c.fillRect(cx - 100 * u, y0 + h + 8 * u, 200 * u * t.skip, 6 * u);
    }
    if (t.marker) this.drawMarker(s, t.marker, "GO HERE", h);
  }
}

/** seconds as m:ss.cc */
export function fmt(t: number): string {
  // rounded to the hundredth first, then split: flooring the minutes and rounding the seconds showed 59.996 s as 0:60.00
  const cs = Math.round(t * 100);
  const m = Math.floor(cs / 6000);
  const sec = (cs - m * 6000) / 100;
  return `${m}:${sec.toFixed(2).padStart(5, "0")}`;
}
