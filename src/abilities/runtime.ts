// What each ability does to the body, frame by frame. A DASH is one frame; GRAPPLE, LEAP and SLAM are small state
// machines that run until they are done, a landing ends them, or something takes them over (a rope, a climb).
//
// The runtime is three-free of the page: it moves the Player and reports what happened through `onEvent`, and the
// page draws and plays what it likes for each event. The tests drive it with no page at all.
import * as THREE from "three";
import cfg from "../config/abilities.json";
import { MOVE } from "../core/movement";
import { solidHit } from "../core/raycast";
import { solidsIn } from "../core/solidgrid";
import type { Player } from "../core/player";
import type { Abilities, AbilityId } from "./abilities";

export type AbilityEvent =
  | { kind: "dash"; from: THREE.Vector3; to: THREE.Vector3 }
  | { kind: "grapple"; from: THREE.Vector3; to: THREE.Vector3 }
  | { kind: "grappleEnd" }
  | { kind: "leap"; at: THREE.Vector3 }
  | { kind: "glide" }
  | { kind: "slamUp"; at: THREE.Vector3 }
  | { kind: "slamDown"; at: THREE.Vector3 }
  | { kind: "slamLand"; at: THREE.Vector3; speed: number }
  | { kind: "refused"; id: AbilityId; why: string };

const D = cfg.dash;
const G = cfg.grapple;
const L = cfg.leap;
const S = cfg.slam;

export class AbilityRuntime {
  private slam: { phase: "up" | "hang" | "down"; at: number } | null = null;
  /** where a grapple pulls you, and when it gives out */
  pull: { to: THREE.Vector3; until: number } | null = null;
  private leaping = false;
  private glideUntil = -Infinity;
  onEvent: ((e: AbilityEvent) => void) | null = null;

  constructor(
    private player: Player,
    private slots: Abilities,
  ) {}

  /** something in flight (the slam's ring stays up, the grapple's line is drawn) */
  get slamming(): boolean {
    return this.slam !== null;
  }

  /** everything in flight ends: a teleport, a respawn, a level change */
  cancel(): void {
    this.slam = null;
    this.pull = null;
    this.leaping = false;
    this.player.gliding = false;
  }

  private refuse(id: AbilityId, why: string): void {
    this.onEvent?.({ kind: "refused", id, why });
  }

  /** the ability key: fire the equipped ability if it is ready and can go off where you are */
  use(now: number, eye: THREE.Vector3, fwd: THREE.Vector3): void {
    const p = this.player;
    const id = this.slots.equipped;
    // what cannot go off where you are does not spend its cooldown: on a rope a LEAP or a SLAM cannot lift you, and a
    // climb takes GRAPPLE's pull away
    if (p.onZip && id !== "dash") return this.refuse(id, "NOT ON A ROPE");
    if (id === "grapple" && p.climbing) return this.refuse(id, "NOT WHILE CLIMBING");
    const left = this.slots.left(now);
    if (left > 0) return this.refuse(id, `BACK IN ${left.toFixed(1)} S`);
    if (!this.slots.use(now)) return;
    switch (id) {
      case "dash": {
        // the way you look, up and down as well as along, as far as dash.distance or the first wall less a body and a
        // half, to the farthest spot along it where a body fits, a metre at a time back toward you
        const from = p.pos.clone();
        const eyeAt = p.eyePosition().clone();
        const hit = solidHit(eyeAt, fwd, D.distance);
        let reach = Math.max(0, Math.min(D.distance, (Number.isFinite(hit) ? hit : D.distance) - MOVE.radius * 1.5));
        const eyeH = eyeAt.y - p.pos.y;
        let feet: number | null = null;
        for (; reach >= 1; reach -= 1) {
          feet = this.feetFor(eyeAt.clone().addScaledVector(fwd, reach), eyeH);
          if (feet !== null) break;
        }
        if (reach < 1 || feet === null) {
          this.slots.refund();
          return this.refuse(id, "NO ROOM");
        }
        const at = eyeAt.clone().addScaledVector(fwd, reach);
        // a blink, not a teleport: the momentum is the point
        p.blink(at.x, feet, at.z);
        p.vel.y = Math.max(0, p.vel.y);
        this.onEvent?.({ kind: "dash", from, to: p.pos.clone() });
        break;
      }
      case "slam": {
        // up to its apex, a little of your momentum kept
        p.impulse(p.vel.x * 0.15, Math.sqrt(2 * MOVE.gravity * S.apex), p.vel.z * 0.15);
        this.slam = { phase: "up", at: now };
        this.onEvent?.({ kind: "slamUp", at: p.pos.clone() });
        break;
      }
      case "leap": {
        p.impulse(p.vel.x * 0.3, Math.sqrt(2 * MOVE.gravity * L.height), p.vel.z * 0.3);
        this.leaping = true;
        this.onEvent?.({ kind: "leap", at: p.pos.clone() });
        break;
      }
      case "grapple": {
        const hit = solidHit(eye, fwd, G.range);
        if (!Number.isFinite(hit) || hit >= G.range) {
          this.slots.refund();
          return this.refuse(id, "NOTHING IN REACH");
        }
        const to = eye.clone().addScaledVector(fwd, Math.max(0, hit - 0.4));
        this.pull = { to, until: now + G.maxSeconds };
        this.onEvent?.({ kind: "grapple", from: p.pos.clone(), to: to.clone() });
        break;
      }
    }
  }

  /**
   * Where a DASH puts your feet for the eye at `at`: on the highest top under the eye within a body's radius (a block the
   * eye clears is stood on), else in the air at the eye's height less the eye's own; null when no body fits there.
   * Going to the eye's height less its own with no box asked put the body inside a block 0.56 to 1.68 m tall, and the
   * push-out threw it out of the block's side, 12 m once.
   */
  private feetFor(at: THREE.Vector3, eyeH: number): number | null {
    const r = MOVE.radius;
    const boxes = solidsIn(at.x - r, at.x + r, at.z - r, at.z + r).filter((s) => at.x + r > s.minX && at.x - r < s.maxX && at.z + r > s.minZ && at.z - r < s.maxZ);
    let rest = 0;
    for (const s of boxes) if (s.top <= at.y + 1e-4 && s.top > rest) rest = s.top;
    const feet = Math.max(rest, at.y - eyeH);
    const roof = boxes.some((s) => s.base < feet + MOVE.standHeight - 1e-4 && s.top > feet + 1e-4);
    return roof ? null : feet;
  }

  /** one frame of whatever is in flight */
  step(now: number): void {
    const p = this.player;
    // GRAPPLE: a pull along the line until you arrive, start a climb, or it gives out
    if (this.pull) {
      const to = this.pull.to.clone().sub(p.pos);
      const dist = to.length();
      if (dist < G.arrive || now > this.pull.until || p.climbing) {
        this.pull = null;
        this.onEvent?.({ kind: "grappleEnd" });
      } else {
        p.pulledOff(now);
        to.multiplyScalar(G.speed / dist);
        // a little lift, so a pull along a floor does not drag the feet
        p.vel.set(to.x, to.y + 1.5, to.z);
      }
    }
    // LEAP: at the top, the glide
    if (this.leaping && !p.onGround && p.vel.y <= 0) {
      this.leaping = false;
      p.gliding = true;
      this.glideUntil = now + L.glideSeconds;
      this.onEvent?.({ kind: "glide" });
    } else if (this.leaping && p.onGround && p.vel.y <= 0) this.leaping = false;
    if (p.gliding && now > this.glideUntil) p.gliding = false;
    // SLAM: up, a hang at the top, then down hard
    const sl = this.slam;
    if (sl) {
      if (sl.phase === "up" && p.vel.y <= 0) this.slam = { phase: "hang", at: now };
      else if (sl.phase === "hang") {
        p.vel.y = Math.max(p.vel.y, 0);
        if (now - sl.at >= S.hang) {
          this.slam = { phase: "down", at: now };
          p.vel.set(p.vel.x * 0.3, -S.downSpeed, p.vel.z * 0.3);
          this.onEvent?.({ kind: "slamDown", at: p.pos.clone() });
        }
      } else if (sl.phase === "down" && p.onGround) {
        this.onEvent?.({ kind: "slamLand", at: p.pos.clone(), speed: S.downSpeed });
        this.slam = null;
      } else if (sl.phase !== "down" && now - sl.at > 3) this.slam = null;
      // a rope or a climb takes it over
      if (p.onZip) this.slam = null;
    }
  }
}
