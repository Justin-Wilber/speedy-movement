// Your best run, raced: a translucent figure that runs THE RUN as you did on your best time.
//
// A run is recorded as the body's position 20 times a second (12 bytes a sample; a 40 s run is under 10 KB) and the
// best one kept in localStorage as base64. Played back, the figure is put between the two samples either side of the
// clock, so it moves smoothly at any frame rate however the recording's frames fell.
import * as THREE from "three";
import type { Player } from "../core/player";
import { MOVE } from "../core/movement";

const RATE = 20;
const KEY = "speedy.ghost.";

export class Ghost {
  private samples: number[] = [];
  private recordedAt = 0;
  private nextSample = 0;
  /** the best run's samples, x y z at RATE a second */
  private best: Float32Array | null;
  private playFrom: number | null = null;
  private mesh: THREE.Mesh;

  constructor(
    group: THREE.Group,
    private id: string,
  ) {
    this.best = load(id);
    const body = new THREE.CapsuleGeometry(MOVE.radius, MOVE.standHeight - MOVE.radius * 2, 6, 12);
    body.translate(0, MOVE.standHeight / 2, 0);
    this.mesh = new THREE.Mesh(body, new THREE.MeshBasicMaterial({ color: 0x2ee6ff, transparent: true, opacity: 0.35, depthWrite: false }));
    this.mesh.visible = false;
    group.add(this.mesh);
  }

  /** the clock started: record afresh, and race the best */
  begin(now: number): void {
    this.samples = [];
    this.recordedAt = now;
    this.nextSample = now;
    this.playFrom = this.best ? now : null;
  }

  record(now: number, p: Player): void {
    while (now >= this.nextSample) {
      this.samples.push(p.pos.x, p.pos.y, p.pos.z);
      this.nextSample += 1 / RATE;
    }
  }

  /** the run finished: keep it if it was the best */
  finish(_time: number, newBest: boolean): void {
    if (newBest && this.samples.length) {
      this.best = new Float32Array(this.samples);
      save(this.id, this.best);
    }
    this.playFrom = null;
    this.mesh.visible = false;
  }

  stop(): void {
    this.playFrom = null;
    this.mesh.visible = false;
  }

  update(now: number): void {
    const b = this.best;
    if (!b || this.playFrom === null) return;
    const f = (now - this.playFrom) * RATE;
    const n = b.length / 3;
    if (f >= n - 1) {
      this.mesh.visible = false;
      return;
    }
    const i = Math.floor(f);
    const t = f - i;
    this.mesh.visible = true;
    this.mesh.position.set(b[i * 3] + (b[i * 3 + 3] - b[i * 3]) * t, b[i * 3 + 1] + (b[i * 3 + 4] - b[i * 3 + 1]) * t, b[i * 3 + 2] + (b[i * 3 + 5] - b[i * 3 + 2]) * t);
    void this.recordedAt;
  }
}

function load(id: string): Float32Array | null {
  try {
    const s = localStorage.getItem(KEY + id);
    if (!s) return null;
    const bin = atob(s);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new Float32Array(bytes.buffer);
  } catch {
    return null;
  }
}

function save(id: string, f: Float32Array): void {
  try {
    const bytes = new Uint8Array(f.buffer, f.byteOffset, f.byteLength);
    let bin = "";
    for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    localStorage.setItem(KEY + id, btoa(bin));
  } catch {
    // no storage: the ghost lasts this visit
  }
}
