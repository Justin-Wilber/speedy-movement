// CITY RUSH: a checkpoint race over the city's roofs (src/config/rush.json, built by tools/rush-route.ts).
//
// Six checkpoints, each a roof one of the city's jump pads was measured to land on, so the fastest line is a chain of
// pads: find the next pad's light column, ride it, and you are through. Gates are taken in order; the next one glows and
// the rest are dim. The clock starts when you leave the start ring and stops at the finish, back where you began. A
// fall out of the world puts you back on the last gate you took, the clock still running. Every finish goes onto the
// CITY RUSH leaderboard, and your best run comes back as a ghost to race.
import * as THREE from "three";
import cfg from "../../config/rush.json";
import { emissive, PAL } from "../geo";
import { recordTime } from "../course/leaderboard";
import { Ghost } from "../../game/ghost";
import type { Player } from "../../core/player";
import type { CourseHud } from "../../ui/hud";

interface Gate {
  name: string;
  x: number;
  y: number;
  z: number;
  ring: THREE.Mesh;
  beam: THREE.Mesh;
}

/** the gates' looks: lit for the next one, dim for the rest, green once taken */
const NEXT = emissive(PAL.amber, 3);
const LATER = emissive(0x5a4a2a, 1);
const TAKEN = emissive(PAL.green, 1.4);

export class Rush {
  active = false;
  private gates: Gate[] = [];
  /** the index of the next gate to take; gates.length is the finish */
  private next = 0;
  private startedAt: number | null = null;
  private splits: Array<{ name: string; time: number; best: number | null }> = [];
  private bestSplits: number[] = [];
  private best: number | null = null;
  private finished: { time: number; rank: string; best: number | null; newBest: boolean; place: number | null; of: number; at: number } | null = null;
  private ghost: Ghost;
  private readonly root = new THREE.Group();

  constructor(group: THREE.Group) {
    this.root.name = "rush";
    this.root.visible = false;
    group.add(this.root);
    const all = [...cfg.checkpoints, cfg.finish];
    for (const c of all) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(cfg.radius * 0.6, 0.18, 10, 48), LATER);
      ring.position.set(c.x, c.y + cfg.radius * 0.6 + 0.4, c.z);
      const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 120, 12, 1, true), new THREE.MeshBasicMaterial({ color: PAL.amber, transparent: true, opacity: 0.18, depthWrite: false, side: THREE.DoubleSide }));
      beam.position.set(c.x, c.y + 60, c.z);
      this.root.add(ring, beam);
      this.gates.push({ name: c.name, x: c.x, y: c.y, z: c.z, ring, beam });
    }
    this.ghost = new Ghost(this.root, "rush");
    this.readBest();
  }

  /** to the start line, the clock reset, every gate open again */
  start(p: Player): void {
    this.active = true;
    this.root.visible = true;
    this.next = 0;
    this.startedAt = null;
    this.splits = [];
    this.finished = null;
    this.ghost.stop();
    p.teleport(cfg.start.x, 0, cfg.start.z, cfg.start.yaw);
    this.paint();
  }

  stop(): void {
    this.active = false;
    this.root.visible = false;
    this.ghost.stop();
  }

  /** a fall out of the world: back onto the last gate taken (or the start), the clock still running */
  respawn(p: Player): void {
    const g = this.next > 0 ? this.gates[this.next - 1] : null;
    if (g) p.teleport(g.x, g.y + 0.5, g.z, 0);
    else p.teleport(cfg.start.x, 0, cfg.start.z, cfg.start.yaw);
  }

  update(now: number, p: Player): void {
    if (!this.active) return;
    // the gates turn slowly, so a lit one reads as a gate from any side
    for (const g of this.gates) g.ring.rotation.y = now * 0.6;
    // the clock starts as you leave the start ring
    if (this.startedAt === null && this.finished === null && Math.hypot(p.pos.x - cfg.start.x, p.pos.z - cfg.start.z) > 3) {
      this.startedAt = now;
      this.ghost.begin(now);
    }
    if (this.startedAt === null) return;
    this.ghost.record(now, p);
    this.ghost.update(now);
    const g = this.gates[this.next];
    if (!g) return;
    const inside = Math.hypot(p.pos.x - g.x, p.pos.z - g.z) < cfg.radius && Math.abs(p.pos.y - g.y) < cfg.height;
    if (!inside) return;
    const t = now - this.startedAt;
    this.splits.push({ name: g.name, time: t, best: this.bestSplits[this.next] ?? null });
    this.next++;
    if (this.next === this.gates.length) this.finish(now, t);
    this.paint();
  }

  private finish(now: number, time: number): void {
    const rank = time <= cfg.ranks.S ? "S" : time <= cfg.ranks.A ? "A" : time <= cfg.ranks.B ? "B" : "C";
    const newBest = this.best === null || time < this.best;
    const { board, place } = recordTime("rush", time, rank);
    this.finished = { time, rank, best: this.best, newBest, place, of: board.length, at: now };
    if (newBest) {
      this.best = time;
      this.bestSplits = this.splits.map((s) => s.time);
      try {
        localStorage.setItem("speedy.best.rush", JSON.stringify({ time, splits: this.bestSplits }));
      } catch {
        // no storage: the best lasts this visit
      }
    }
    this.ghost.finish(time, newBest);
    this.startedAt = null;
  }

  private readBest(): void {
    try {
      const v = JSON.parse(localStorage.getItem("speedy.best.rush") ?? "null") as { time: number; splits: number[] } | null;
      if (v && Number.isFinite(v.time)) {
        this.best = v.time;
        this.bestSplits = Array.isArray(v.splits) ? v.splits : [];
      }
    } catch {
      // nothing kept, or no storage
    }
  }

  /** the next gate lit and its column bright, the taken ones green, the rest dim */
  private paint(): void {
    this.gates.forEach((g, i) => {
      g.ring.material = i < this.next ? TAKEN : i === this.next ? NEXT : LATER;
      (g.beam.material as THREE.MeshBasicMaterial).opacity = i === this.next ? 0.22 : 0.04;
      g.beam.visible = i >= this.next;
    });
  }

  /** the next gate, for the HUD's marker */
  get target(): THREE.Vector3 | null {
    const g = this.gates[this.next];
    return this.active && g ? new THREE.Vector3(g.x, g.y + 2, g.z) : null;
  }

  hud(now: number): CourseHud | null {
    if (!this.active) return null;
    const f = this.finished;
    return {
      title: `CITY RUSH  ·  NEXT: ${this.gates[this.next]?.name ?? "DONE"}`,
      hint: "RIDE THE PADS ROUND THE CITY: LEAVE THE START RING TO START THE CLOCK",
      marker: this.target,
      time: this.startedAt !== null ? now - this.startedAt : null,
      splits: this.startedAt !== null ? this.splits : [],
      best: this.best,
      finished: f ? { ...f, age: now - f.at } : null,
    };
  }
}
