// The courses behind the lab's back wall, and what runs them: the gates through that wall, TRAINING's steps and doors,
// and THE RUN's clock. Built into the lab's group, so they come and go with the lab.
import * as THREE from "three";
import { WORLD_SOLIDS, solidFrom, type Solid } from "../../core/solids";
import type { Player, MoveInput } from "../../core/player";
import { emissive, PAL } from "../geo";
import { buildCompound, makeBuilder, type CourseLayout, type Hazard } from "./course";
import { CourseRun } from "./course";
import cfg from "../../config/tutorial.json";
import { TUTORIAL, STEPS, DASH_STEP, DIVIDERS, EXIT, DASH_HAZARD, OUT } from "./tutorial";
import { THE_RUN } from "./therun";
import { Ghost } from "../../game/ghost";
import type { CourseHud, TutorialHud } from "../../ui/hud";
import { recordTime, readBoard, type BoardEntry } from "./leaderboard";
import { fmt } from "../../ui/hud";

type CourseId = "training" | "therun";

/** a door in a divider's gap: a collider while shut, a panel that rises as it opens */
interface Door {
  mesh: THREE.Mesh;
  solid: Solid;
  openedAt: number | null;
}

export class Courses {
  /** the course you are in, if any */
  active: CourseId | null = null;
  /** the gates through the lab's back wall: THE RUN's, TRAINING's way out, TRAINING's way in */
  readonly gates: Array<[number, number]> = [];
  private layouts: CourseLayout[] = [];
  private run: CourseRun;
  private ghost: Ghost;
  private step = -1;
  private stepSince = 0;
  private falls = 0;
  private skipFrom = -Infinity;
  private doneAt = -Infinity;
  /** training's clock: from its first room to out of its last door; a skipped room keeps the time off the board */
  private trainingFrom = -Infinity;
  private skippedAny = false;
  /** this run's time is on the board already: walking out through the exit again must not record it again, slower */
  private recorded = false;
  /** the last training finish, for its completion card */
  private trainingResult: { time: number; place: number | null; of: number; counted: boolean } | null = null;
  private doors: Door[] = [];
  private exitDoor: Door | null = null;
  /** the key names, filled in by the page so the steps say the keys you have */
  keyName: (action: string) => string = (a) => a.toUpperCase();

  /** `draw` false builds the colliders and the doors only (the tests, with no page to draw signs on) */
  constructor(
    private group: THREE.Group,
    draw = true,
  ) {
    this.layouts.push(THE_RUN);
    this.gates.push([THE_RUN.x - 2, THE_RUN.x + 2]);
    this.run = new CourseRun(THE_RUN);
    this.ghost = new Ghost(group, THE_RUN.id);
    this.run.onFinish = (time, newBest) => this.ghost.finish(time, newBest);
    this.layouts.push(TUTORIAL);
    this.gates.push([EXIT.x0, EXIT.x1]);
    this.gates.push([21.5 - 2, 21.5 + 2]);
    for (const L of this.layouts) {
      const b = makeBuilder(L, draw ? group : null);
      buildCompound(L, b, draw ? group : null);
      L.build(b);
    }
    // TRAINING's doors, one in each divider's gap, and its way out in the lab's middle gate
    this.doors = DIVIDERS.map((d) => this.makeDoor(d.door[0], d.door[1], d.z, 3.3));
    this.exitDoor = this.makeDoor(EXIT.x0, EXIT.x1, EXIT.z, EXIT.h);
  }

  /** the back wall's pieces between the gates, from x0 to x1 */
  wallPieces(x0: number, x1: number): Array<[number, number]> {
    const cuts = [x0, ...[...this.gates].sort((a, b) => a[0] - b[0]).flat(), x1];
    const out: Array<[number, number]> = [];
    for (let i = 0; i < cuts.length; i += 2) if (cuts[i + 1] > cuts[i]) out.push([cuts[i], cuts[i + 1]]);
    return out;
  }

  private makeDoor(x0: number, x1: number, z: number, h: number): Door {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, h, 0.3), emissive(PAL.red, 1.4));
    mesh.position.set((x0 + x1) / 2, h / 2, z);
    this.group.add(mesh);
    const solid = solidFrom(x0, x1, z - 0.6, z + 0.6, 0, h);
    WORLD_SOLIDS.push(solid);
    return { mesh, solid, openedAt: null };
  }

  private open(d: Door | null, now: number): void {
    if (!d || d.openedAt !== null) return;
    d.openedAt = now;
    d.mesh.material = emissive(PAL.green, 1.4);
    const i = WORLD_SOLIDS.indexOf(d.solid);
    if (i >= 0) WORLD_SOLIDS.splice(i, 1);
  }

  private shut(d: Door): void {
    if (d.openedAt === null) return;
    d.openedAt = null;
    d.mesh.material = emissive(PAL.red, 1.4);
    d.mesh.position.y = (d.mesh.geometry as THREE.BoxGeometry).parameters.height / 2;
    if (!WORLD_SOLIDS.includes(d.solid)) WORLD_SOLIDS.push(d.solid);
  }

  /** training back to before its first room: every door shut but the first */
  private resetTraining(): void {
    this.step = -1;
    this.falls = 0;
    this.doneAt = -Infinity;
    this.skippedAny = false;
    this.recorded = false;
    this.trainingResult = null;
    for (const d of this.doors) this.shut(d);
    if (this.exitDoor) this.shut(this.exitDoor);
  }

  /** the ability training hands you: none before the DASH room, DASH from it on (the page applies it) */
  forcedAbility(): "locked" | "dash" | null {
    if (this.active !== "training") return null;
    return this.step < DASH_STEP ? "locked" : "dash";
  }

  private layout(id: CourseId): CourseLayout {
    return this.layouts.find((l) => l.id === id)!;
  }

  /** go to a course's start, its clock and steps from the beginning */
  start(id: CourseId, p: Player, now: number): void {
    this.active = id;
    const L = this.layout(id);
    p.teleport(L.startPose.x + L.x, 0, L.startPose.z, L.startPose.yaw);
    if (id === "training") {
      this.resetTraining();
      this.setStep(0, now);
    }
    if (id === "therun") this.run.reset();
    if (id === "therun") this.ghost.stop();
  }

  restart(p: Player, now: number): void {
    if (this.active) this.start(this.active, p, now);
  }

  stop(): void {
    this.active = null;
    this.ghost.stop();
  }

  private setStep(i: number, now: number): void {
    if (i === 0) this.trainingFrom = now;
    this.step = i;
    this.stepSince = now;
    this.falls = 0;
    this.skipFrom = -Infinity;
    // the door into the room this step is in, and every one before it
    for (let k = 0; k <= Math.min(i, this.doors.length - 1); k++) this.open(this.doors[k], now);
    if (i >= STEPS.length - 1) this.open(this.exitDoor, now);
  }

  /** which course's ground (x, z) is on, if any: walking into one makes it the active one */
  private courseAt(x: number, z: number): CourseId | null {
    if (z < 10) return null;
    for (const L of this.layouts) {
      const lo = L.x + Math.min(L.out.x0, L.back.x0);
      const hi = L.x + Math.max(L.out.x1, L.back.x1);
      if (x > lo && x < hi && z < L.farZ) return L.id;
    }
    return null;
  }

  update(now: number, dt: number, p: Player, input: MoveInput): void {
    void dt;
    const here = this.courseAt(p.pos.x, p.pos.z);
    if (here !== this.active) {
      // into training's start room from the lab: it starts; out of it into the lab: it is over
      if (here === "training") {
        this.active = here;
        if (this.step < 0) this.setStep(0, now);
      } else if (this.active === "training" && here === null && this.step >= STEPS.length - 1 && !this.recorded) {
        this.recorded = true;
        this.doneAt = now;
        // out of the last door: training's time onto its leaderboard, if every room was done and none skipped
        const time = now - this.trainingFrom;
        if (!this.skippedAny && Number.isFinite(time)) {
          const { board, place } = recordTime("training", time, "-");
          this.trainingResult = { time, place, of: board.length, counted: true };
        } else this.trainingResult = { time, place: null, of: 0, counted: false };
      }
      // out of THE RUN mid-run: its clock stops (left running, it showed on the HUD on the way back in)
      if (this.active === "therun" && here !== "therun") this.run.reset();
      if (here !== "training") this.active = here;
      this.ghost.stop();
    }
    // the door panels rise as they open
    for (const d of [...this.doors, this.exitDoor]) {
      if (!d || d.openedAt === null) continue;
      const h = (d.mesh.geometry as THREE.BoxGeometry).parameters.height;
      const t = Math.min(1, (now - d.openedAt) / 0.6);
      d.mesh.position.y = h / 2 + t * (h + 0.2);
    }
    if (!this.active) return;
    const L = this.layout(this.active);
    // a pit: back to its door
    for (const [i, hz] of L.hazards.entries()) {
      if (this.inHazard(hz, L, p)) {
        p.teleport(hz.respawn.x + L.x, hz.respawn.y, hz.respawn.z, hz.yaw ?? 180);
        this.onTeleport?.();
        if (this.active === "training") {
          this.falls++;
          if (i === DASH_HAZARD) this.onDashFall?.();
        }
      }
    }
    if (this.active === "therun") {
      const was = this.run.startedAt;
      this.run.update(now, p.pos.x, p.pos.y, p.pos.z);
      if (was === null && this.run.startedAt !== null) this.ghost.begin(now);
      if (this.run.startedAt !== null) this.ghost.record(now, p);
      this.ghost.update(now);
    }
    if (this.active === "training" && this.step >= 0 && this.step < STEPS.length) {
      const s = STEPS[this.step];
      const c = { pos: p.pos, onGround: p.onGround };
      // hold interact to skip a room
      if (input.held("interact")) {
        if (!Number.isFinite(this.skipFrom)) this.skipFrom = now;
      } else this.skipFrom = -Infinity;
      // (a hold that never began is no skip: -Infinity away is always "long enough", and every room skipped itself)
      const skipped = Number.isFinite(this.skipFrom) && now - this.skipFrom >= cfg.skipHold;
      if (s.done(c) || skipped) {
        if (skipped) {
          this.skippedAny = true;
          this.skipTo(this.step + 1, p);
        }
        this.setStep(this.step + 1, now);
      }
    }
  }

  /** a teleport the courses made (a pit's respawn): the page ends anything an ability had in flight */
  onTeleport: (() => void) | null = null;

  /** everything back to how it was built, for a return to the lab: no course on, training's doors shut, THE RUN's clock stopped */
  reset(): void {
    this.active = null;
    this.resetTraining();
    this.run.reset();
    this.ghost.stop();
  }

  /** a fall in DASH's pit: the page gives the dash straight back */
  onDashFall: (() => void) | null = null;

  /** a skipped room: put the body where the next room starts */
  private skipTo(i: number, p: Player): void {
    const d = DIVIDERS[i];
    if (!d) return;
    const back = (d.facing ?? 1) < 0;
    p.teleport((d.door[0] + d.door[1]) / 2, i === 5 ? 0 : p.onGround ? p.pos.y : 0, d.z + (back ? -1.5 : 1.5), back ? 0 : 180);
  }

  private inHazard(hz: Hazard, L: CourseLayout, p: Player): boolean {
    const x = p.pos.x - L.x;
    return p.pos.y < hz.fallY && p.pos.z > hz.minZ && p.pos.z < hz.maxZ && (hz.minX === undefined || x > hz.minX) && (hz.maxX === undefined || x < hz.maxX);
  }

  hud(now: number): CourseHud | null {
    if (this.active !== "therun") return null;
    const r = this.run;
    const f = r.finished;
    return {
      title: "THE RUN",
      time: r.startedAt !== null ? now - r.startedAt : null,
      splits: r.startedAt !== null ? r.splits : [],
      best: r.best,
      finished: f ? { time: f.time, rank: f.rank, best: f.best, newBest: f.newBest, place: f.place, of: f.of, age: now - f.at } : null,
    };
  }

  tutorialHud(now: number, p: Player): TutorialHud | null {
    const done = now - this.doneAt < 6;
    if (done) {
      const r = this.trainingResult;
      const time = !r ? "" : r.counted ? `Your time: ${fmt(r.time)}, ${r.place !== null ? `#${r.place} of ${r.of} on the training leaderboard` : "off the top ten"}. ` : `Your time: ${fmt(r.time)} (a skipped room keeps it off the leaderboard). `;
      return { step: STEPS.length, of: STEPS.length, title: "TRAINING COMPLETE", text: `${time}Every move is yours. The lab's stations are all around you; the gates behind you lead back in, and to THE RUN.`, marker: null, skip: 0, done: true };
    }
    if (this.active !== "training" || this.step < 0 || this.step >= STEPS.length) return null;
    const s = STEPS[this.step];
    const stuck = (now - this.stepSince > cfg.stuckAfter || this.falls >= cfg.stuckFalls) && s.stuck;
    const say = (t: string) => t.replace(/\{(\w+)\}/g, (_, a: string) => this.keyName(a));
    const text = say(stuck ? `${s.text} ${s.stuck} Hold {interact} to skip.` : s.text);
    const goal = s.goal?.({ pos: p.pos, onGround: p.onGround }) ?? null;
    const near = goal && goal.distanceTo(p.pos) < 2.5;
    return {
      step: this.step + 1,
      of: STEPS.length,
      title: s.title,
      text,
      marker: goal && !near ? goal.clone().setY(goal.y + 1.2) : null,
      skip: Number.isFinite(this.skipFrom) ? Math.min(1, (now - this.skipFrom) / cfg.skipHold) : 0,
      done: false,
    };
  }
}

export function buildCourses(group: THREE.Group): Courses {
  return new Courses(group);
}

/** the start of training's way out, for the page's first-visit hint */
export const TRAINING_GATE = { x: (OUT.x0 + OUT.x1) / 2, z: 9.5 };

/** every course's leaderboard, for the menu's Leaderboards page */
export function leaderboards(): Array<{ id: string; title: string; entries: BoardEntry[] }> {
  return [
    { id: "therun", title: "THE RUN", entries: readBoard("therun") },
    { id: "training", title: "TRAINING", entries: readBoard("training") },
    { id: "rush", title: "CITY RUSH", entries: readBoard("rush") },
  ];
}
