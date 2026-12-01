// The course engine: the building every course shares (a compound of two bays behind the lab's back wall, divider
// walls with a door each between rooms, the start and finish lines, the signs) and the runtime that times a run.
//
// A layout (tutorial.ts, therun.ts) describes its rooms in course coordinates (x across from the course's own middle,
// z from the lab's back wall) and builds what is inside them through a CourseBuilder. The tests build the same layout
// with a builder that only collects colliders, which is how a room is proved possible, and impossible without its move.
import * as THREE from "three";
import { WORLD_SOLIDS, solidFrom, type Solid } from "../../core/solids";
import { PAL, boxMesh, emissive, gridded, stripeTexture, textPanel } from "../geo";
import { recordTime } from "./leaderboard";

/** a room: where it starts, its sign, and when you are in it */
export interface Room {
  name: string;
  entryZ: number;
  tip: string;
  tipAt: { x: number; y: number; z: number; rotY: number };
  /** you are in this room (course coordinates) */
  trigger: (x: number, y: number, z: number) => boolean;
}

/** a pit: below `fallY` between these z (and these x, if set) you have fallen; back to `respawn` */
export interface Hazard {
  minZ: number;
  maxZ: number;
  minX?: number;
  maxX?: number;
  fallY: number;
  respawn: THREE.Vector3;
  /** the way you face there, degrees (180 looks along +z) */
  yaw?: number;
}

export interface Divider {
  z: number;
  door: [number, number];
  span: [number, number];
  /** -1 on the way back */
  facing?: 1 | -1;
}

/** what a layout gets to build its rooms with; course coordinates throughout */
export interface CourseBuilder {
  /** a box w x h x d based at y, centred on (x, z); a collider unless `solid` is false */
  box(w: number, h: number, d: number, x: number, y: number, z: number, mat: THREE.Material, solid?: boolean): void;
  /** a bare collider */
  solid(minX: number, maxX: number, minZ: number, maxZ: number, base: number, top: number): void;
  /** a slick collider: no wall run or climb on it */
  slick(minX: number, maxX: number, minZ: number, maxZ: number, base: number, top: number): void;
  /** a lit strip, drawn only */
  glow(w: number, h: number, d: number, x: number, y: number, z: number, color: number, intensity?: number): void;
  /** a pit's striped floor */
  hazardFloor(minZ: number, maxZ: number, minX: number, maxX: number): void;
  add(o: THREE.Object3D): void;
  wallMat: THREE.Material;
  platMat: THREE.Material;
  coverMat: THREE.Material;
  glassMat: THREE.Material;
}

export interface CourseLayout {
  id: "training" | "therun";
  title: string;
  /** where its x = 0 is in the world */
  x: number;
  wallH: number;
  /** its two bays, out (+z) and back (-z), and the far end they meet across */
  out: { x0: number; x1: number };
  back: { x0: number; x1: number };
  farZ: number;
  /** where a run starts its clock (THE RUN) and stops it */
  startZ?: number;
  finish?: { z: number; span: [number, number] };
  ranks?: Array<[string, number]>;
  rooms: Room[];
  dividers: Divider[];
  hazards: Hazard[];
  startPose: { x: number; z: number; yaw: number };
  sign: string;
  signAt: { x: number; z: number };
  build(b: CourseBuilder): void;
}

/** a builder that draws into a group and pushes colliders into the world (or into `into`, for the tests) */
export function makeBuilder(L: CourseLayout, group: THREE.Group | null, into: Solid[] = WORLD_SOLIDS): CourseBuilder {
  const ox = L.x;
  const draw = (o: THREE.Object3D) => group?.add(o);
  return {
    box(w, h, d, x, y, z, mat, solid = true) {
      if (group) draw(boxMesh(w, h, d, x + ox, y, z, mat));
      if (solid) into.push(solidFrom(x + ox - w / 2, x + ox + w / 2, z - d / 2, z + d / 2, y, y + h));
    },
    solid(minX, maxX, minZ, maxZ, base, top) {
      into.push(solidFrom(minX + ox, maxX + ox, minZ, maxZ, base, top));
    },
    slick(minX, maxX, minZ, maxZ, base, top) {
      into.push(solidFrom(minX + ox, maxX + ox, minZ, maxZ, base, top, true));
    },
    glow(w, h, d, x, y, z, color, intensity = 2) {
      if (!group) return;
      const m = boxMesh(w, h, d, x + ox, y, z, emissive(color, intensity));
      m.castShadow = false;
      draw(m);
    },
    hazardFloor(minZ, maxZ, minX, maxX) {
      if (!group) return;
      const tex = stripeTexture();
      tex.repeat.set((maxX - minX) / 2, (maxZ - minZ) / 2);
      const m = new THREE.Mesh(new THREE.PlaneGeometry(maxX - minX, maxZ - minZ), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.9 }));
      m.rotation.x = -Math.PI / 2;
      m.position.set((minX + maxX) / 2 + ox, 0.01, (minZ + maxZ) / 2);
      m.receiveShadow = true;
      draw(m);
    },
    add(o) {
      if (!group) return;
      o.position.x += ox;
      draw(o);
    },
    wallMat: gridded(PAL.wall, 0.8, 0.12),
    platMat: gridded(PAL.plat, 0.8, 0.2),
    coverMat: gridded(PAL.cover, 0.75, 0.2),
    glassMat: new THREE.MeshStandardMaterial({ color: PAL.slick, roughness: 0.3, metalness: 0.35 }),
  };
}

/**
 * The compound: the two bays' outer walls, the wall between them, the far end, the dividers with their door gaps and
 * the lintels over them, the signs. The lab's back wall closes the near end.
 */
export function buildCompound(L: CourseLayout, b: CourseBuilder, group: THREE.Group | null): void {
  const H = L.wallH;
  const x0 = Math.min(L.out.x0, L.back.x0);
  const x1 = Math.max(L.out.x1, L.back.x1);
  const near = 10;
  const len = L.farZ - near;
  const T = 1;
  b.box(T, H, len, x0 - T / 2, 0, near + len / 2, b.wallMat);
  b.box(T, H, len, x1 + T / 2, 0, near + len / 2, b.wallMat);
  b.box(x1 - x0 + 2 * T, H, T, (x0 + x1) / 2, 0, L.farZ + T / 2, b.wallMat);
  for (const d of L.dividers) {
    const [s0, s1] = d.span;
    const [d0, d1] = d.door;
    if (d0 > s0) b.box(d0 - s0, H, T, (s0 + d0) / 2, 0, d.z, b.wallMat);
    if (s1 > d1) b.box(s1 - d1, H, T, (d1 + s1) / 2, 0, d.z, b.wallMat);
    b.box(d1 - d0, H - 3.3, T, (d0 + d1) / 2, 3.3, d.z, b.wallMat);
    // the door's frame, lit
    for (const x of [d0, d1]) b.glow(0.14, 3.3, T + 0.08, x, 0, d.z, PAL.trim, 1.6);
    b.glow(d1 - d0 + 0.14, 0.14, T + 0.08, (d0 + d1) / 2, 3.2, d.z, PAL.trim, 1.6);
  }
  if (group) {
    for (const r of L.rooms) {
      const s = textPanel(r.tip, 4.2, 2, { color: "#2ee6ff" });
      s.position.set(r.tipAt.x + L.x, r.tipAt.y, r.tipAt.z);
      s.rotation.y = r.tipAt.rotY;
      group.add(s);
    }
    const sign = textPanel(L.sign, 5, 3.2, { color: "#ffb020" });
    sign.position.set(L.signAt.x + L.x, 3, L.signAt.z);
    sign.rotation.y = Math.PI / 2;
    group.add(sign);
  }
  // the start and finish lines
  if (L.startZ !== undefined) b.glow(L.out.x1 - L.out.x0, 0.02, 0.3, (L.out.x0 + L.out.x1) / 2, 0.005, L.startZ, PAL.green, 2.4);
  if (L.finish) b.glow(L.finish.span[1] - L.finish.span[0], 0.02, 0.3, (L.finish.span[0] + L.finish.span[1]) / 2, 0.005, L.finish.z, PAL.amber, 2.4);
}

const BEST_KEY = "speedy.best.";

/** a timed run of a course: the clock, the splits, the best */
export class CourseRun {
  startedAt: number | null = null;
  finishedAt: number | null = null;
  splits: Array<{ name: string; time: number; best: number | null }> = [];
  private seen = new Set<number>();
  private lastZ = 0;
  best: number | null;
  bestSplits: number[];
  /** the run just finished: its time, its rank, the best before it, and where it landed on the leaderboard (1-based, null off the top ten) */
  finished: { time: number; rank: string; best: number | null; newBest: boolean; place: number | null; of: number; at: number } | null = null;
  /** a run just ended: its time and whether it beat the best (the ghost keeps it) */
  onFinish: ((time: number, newBest: boolean) => void) | null = null;

  constructor(private L: CourseLayout) {
    this.best = readBest(L.id);
    this.bestSplits = readSplits(L.id);
  }

  reset(): void {
    this.startedAt = null;
    this.finishedAt = null;
    this.splits = [];
    this.seen.clear();
  }

  /** a frame: start on crossing the start line going in, split per room, stop on crossing the finish going out */
  update(now: number, x: number, y: number, z: number): void {
    const L = this.L;
    const cx = x - L.x;
    if (L.startZ !== undefined && this.startedAt === null && this.lastZ < L.startZ && z >= L.startZ && cx > L.out.x0 && cx < L.out.x1) {
      this.reset();
      this.startedAt = now;
      this.finished = null;
    }
    if (this.startedAt !== null && this.finishedAt === null) {
      L.rooms.forEach((r, i) => {
        if (this.seen.has(i) || !r.trigger(cx, y, z)) return;
        this.seen.add(i);
        const t = now - this.startedAt!;
        this.splits.push({ name: r.name, time: t, best: this.bestSplits[i] ?? null });
      });
      const f = L.finish;
      if (f && this.seen.size >= L.rooms.length && this.lastZ > f.z && z <= f.z && cx > f.span[0] && cx < f.span[1]) {
        this.finishedAt = now;
        const time = now - this.startedAt;
        const newBest = this.best === null || time < this.best;
        const rank = (L.ranks ?? []).find(([, t]) => time <= t)?.[0] ?? "-";
        // onto the course's leaderboard: its ten fastest finishes in this browser
        const { board, place } = recordTime(L.id, time, rank);
        this.finished = { time, rank, best: this.best, newBest, place, of: board.length, at: now };
        if (newBest) {
          this.best = time;
          this.bestSplits = this.splits.map((s) => s.time);
          writeBest(L.id, time, this.bestSplits);
        }
        this.onFinish?.(time, newBest);
        this.startedAt = null;
      }
    }
    this.lastZ = z;
  }
}

function readBest(id: string): number | null {
  try {
    const v = Number(localStorage.getItem(BEST_KEY + id));
    return Number.isFinite(v) && v > 0 ? v : null;
  } catch {
    return null;
  }
}

function readSplits(id: string): number[] {
  try {
    return JSON.parse(localStorage.getItem(`${BEST_KEY}${id}.splits`) ?? "[]") as number[];
  } catch {
    return [];
  }
}

function writeBest(id: string, t: number, splits: number[]): void {
  try {
    localStorage.setItem(BEST_KEY + id, String(t));
    localStorage.setItem(`${BEST_KEY}${id}.splits`, JSON.stringify(splits));
  } catch {
    // no storage: the best lasts this visit
  }
}
