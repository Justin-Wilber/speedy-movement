// Jump pads: step on one and be thrown. Two kinds, both from src/config/pads.json:
//
//   a launch pad (no `over`) throws you along (dx, dz) and up at once;
//   a roof pad (`over`) throws you straight up its column, and once your feet are above `over` (the roof's edge it
//     serves) carries you across onto the roof at (dx, dz). Held to its column on the way up: steering into an
//     overhang on the way up dropped you back where you started.
//   A window pad adds `hold`: the carry is held for that long, so it puts you through a window rather than at it.
//
// Pure: the pad state is per player and the player is anything with a position, a velocity and an impulse, so the
// tests drive it with the real controller and no page.
import type * as THREE from "three";
import cfg from "../config/pads.json";

export interface Pad {
  x: number;
  z: number;
  /** the floor it stands on */
  y?: number;
  /** straight up, m/s (a roof pad), or the launch's up when there is no `over` */
  up?: number;
  /** across, m/s */
  dx: number;
  dz: number;
  /** a roof pad: the height above which the carry across begins */
  over?: number;
  /** a window pad: how long the carry is held, seconds */
  hold?: number;
}

/** what a pad needs of the player (the Player has it) */
export interface PadPlayer {
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  onGround: boolean;
  impulse(vx: number, vy: number, vz: number): void;
}

/** one player's pads: when one last threw, and the carry still to come */
export interface PadState {
  at: number;
  carry: { vx: number; vz: number; over: number; hold: number; since: number | null } | null;
}

export const newPadState = (): PadState => ({ at: -Infinity, carry: null });

/** one frame of the pads for a player; the pad that threw this frame, or null */
export function stepPads(pads: readonly Pad[], s: PadState, p: PadPlayer, now: number): Pad | null {
  const c = s.carry;
  if (c) {
    if (p.onGround && now - s.at > cfg.settle) s.carry = null;
    else if (c.since === null && p.pos.y < c.over) {
      // the column: straight up
      p.vel.x = 0;
      p.vel.z = 0;
    } else {
      c.since ??= now;
      p.vel.x = c.vx;
      p.vel.z = c.vz;
      if (now - c.since >= c.hold) s.carry = null;
    }
  }
  if (!p.onGround || now - s.at < cfg.cooldown) return null;
  for (const pad of pads) {
    const reach = pad.hold !== undefined ? cfg.windowReach : cfg.reach;
    if (Math.hypot(p.pos.x - pad.x, p.pos.z - pad.z) >= reach || Math.abs(p.pos.y - (pad.y ?? 0)) >= cfg.standOn) continue;
    s.at = now;
    if (pad.over !== undefined) {
      // a roof pad: centred on its column and thrown straight up, the carry to come
      p.pos.x = pad.x;
      p.pos.z = pad.z;
      p.impulse(0, pad.up ?? cfg.launchUp, 0);
      s.carry = { vx: pad.dx, vz: pad.dz, over: pad.over, hold: pad.hold ?? 0, since: null };
    } else if (pad.up !== undefined) p.impulse(pad.dx, pad.up, pad.dz);
    else p.impulse(pad.dx * cfg.launchSpeed, cfg.launchUp, pad.dz * cfg.launchSpeed);
    return pad;
  }
  return null;
}
