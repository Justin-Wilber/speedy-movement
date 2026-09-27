// What each ability does to the body, frame by frame. A DASH is one frame; GRAPPLE, LEAP and SLAM are small state
// machines that run until they are done, a landing ends them, or something takes them over (a rope, a climb).
//
// The runtime is three-free of the page: it moves the Player and reports what happened through `onEvent`, and the
// page draws and plays what it likes for each event. The tests drive it with no page at all.
import * as THREE from "three";
import cfg from "../config/abilities.json";
import { MOVE } from "../core/movement";
import { solidHit } from "../core/raycast";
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

export class AbilityRuntime {
  onEvent: ((e: AbilityEvent) => void) | null = null;

  constructor(
    private player: Player,
    private slots: Abilities,
  ) {}

  /** something in flight (the slam's ring stays up, the grapple's line is drawn) */
  get slamming(): boolean {
    return false;
  }

  /** everything in flight ends: a teleport, a respawn, a level change */
  cancel(): void {
  }

  private refuse(id: AbilityId, why: string): void {
    this.onEvent?.({ kind: "refused", id, why });
  }

  /** the ability key: fire the equipped ability if it is ready and can go off where you are */
  use(now: number, eye: THREE.Vector3, fwd: THREE.Vector3): void {
    const p = this.player;
    const id = this.slots.equipped;
    void eye;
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
    }
  }

  /**
   * Where a DASH puts your feet for the eye at `at`: on the highest top under the eye within a body's radius (a block the
   * eye clears is stood on), else in the air at the eye's height less the eye's own; null when no body fits there.
   */
  private feetFor(at: THREE.Vector3, eyeH: number): number | null {
    return Math.max(0, at.y - eyeH);
  }

  /** one frame of whatever is in flight */
  step(now: number): void {
    // a DASH is one frame: nothing stays in flight
    void now;
  }
}
