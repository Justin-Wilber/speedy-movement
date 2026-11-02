// The first-person controller.
//
// Every rule in here is either an engine constant (src/config/movement.json) or a measured behaviour of Source-family
// movement. Where neither covers something, the comment says so and the constant is marked as ours.
//
// Shape of the model:
//   ground  accelerate-to-target in three speed bands, hard deceleration. The bands depend on SPEED, not stance:
//           crouch, run and sprint accelerate identically and differ only in top speed.
//   air     Quake-style, no friction or drag at all, plus the lurch.
//   slide   an instant, capped boost with a cooldown from the last slide ENTRY, gentle friction, and gravity along
//           slopes both ways.
//   climb   the climb space and attach offset system, end boost, zone-based jump-offs and reattach rules.
//   mantle  with the superglide window at the end of it.
//   zip     zip lines: interact to ride where you look, a speed cap, three ways off, and the interact limits.
//   wall    the wall run: hold it along a wall, carry speed from wall to wall, kick off it.
//
// Time is passed in, never read: the controller is a pure function of its inputs and dt, which is what lets the
// tests drive it at 30, 60 and 144 frames a second and compare (docs/TESTING.md).
import * as THREE from "three";
import type { Action } from "../input/input";
import { HU, MOVE, jumpVelocityFor, EXTRA } from "./movement";
import { slideDecay } from "./movement";
import { solidsIn } from "./solidgrid";
import type { Solid } from "./solids";
import { floorAt } from "./floors";
import { ZIPLINES, type Zipline } from "./traversal";
import abilities from "../config/abilities.json";

const DEG = Math.PI / 180;
/** LEAP's glide: look level to travel far, look down to fall fast (abilities.json leap.glide) */
const GLIDE = abilities.leap.glide;
/** the grid's answer, reused (overlapping copies what it keeps out of it) */
const NEAR: Solid[] = [];

/** metres a body may touch a box by without being in it */
const SKIN = 1e-7;
/** how many of the nearest spots still in something pushOut looks on from, at each depth */
const PUSH_FRONTIER = 12;
/** the furthest pushOut moves a body, metres: further is a throw */
const PUSH_MOST = 2.5;

/** the rectangle the player is kept inside */
export interface Bounds {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

/** what the controller needs from input; Input satisfies it, and so can a test */
export interface MoveInput {
  held(action: Action): boolean;
  pressedNow(action: Action): boolean;
}

export type Stance = "stand" | "crouch" | "slide" | "air" | "mantle" | "climb" | "zip" | "wall";
/**
 * always: any way you move is a sprint. auto: moving forward is a sprint. hold: hold the key. toggle: press it once and
 * it stays armed for sprintBuffer seconds until you move forward, then for as long as you keep running.
 */
export type SprintMode = "toggle" | "hold" | "auto" | "always";

interface Mantle {
  fromX: number;
  fromY: number;
  fromZ: number;
  toX: number;
  toY: number;
  toZ: number;
  started: number;
  duration: number;
  /** sprinting into (or during) the mantle opens the full superglide window */
  sprint: boolean;
  /** the way you were facing, which a superglide launches you along */
  dirX: number;
  dirZ: number;
  /** how fast you were going when you reached the ledge, for the exit to carry */
  entry: number;
}

interface WallNormal {
  nx: number;
  nz: number;
}

/** a zip line ride in progress */
interface ZipRide {
  line: Zipline;
  len: number;
  /** unit vector from a to b */
  dx: number;
  dy: number;
  dz: number;
  /** metres from a */
  s: number;
  /** +1 rides toward b, -1 toward a */
  sign: 1 | -1;
  /** m/s along the ride direction */
  speed: number;
  max: number;
  /** steeper than ziplineSteepDeg: jump off in any direction */
  steep: boolean;
  mountedAt: number;
  /** where you were against the hang point at the grab, pulled in to zero */
  offX: number;
  offY: number;
  offZ: number;
  pullTime: number;
  climbReset: boolean;
}

/** a zip line in reach and in view, and where on it you would grab */
interface ZipTarget {
  line: Zipline;
  s: number;
}

export class Player {
  pos = new THREE.Vector3(0, 0, 0); // feet
  vel = new THREE.Vector3();
  yaw = 0; // degrees, positive = left
  pitch = 0; // degrees, positive = up
  onGround = true;
  /** the double jump has not been spent since the last ground, wall or rope */
  private airJumpLeft = true;
  /** a wall run: its wall, where its plane is, when it began, and which way along it and how fast it went last */
  private wallRun: { nx: number; nz: number; plane: number; since: number; start: number; dir?: number; speed?: number } | null = null;
  /** the face last left, and when: it takes you again after wallRun.sameWall, any other at once */
  private lastWall: { nx: number; nz: number; plane: number; at: number } | null = null;
  /** a wall a run ran out on (wallRun.duration): it takes you again only once you have touched the ground */
  private spentWall: { nx: number; nz: number; plane: number } | null = null;
  /** running a wall right now (the HUD's streaks, the camera's lean) */
  get onWall(): boolean {
    return this.wallRun !== null;
  }
  /** the wall being run as a side of the view, 1 full on the right to -1 full on the left, 0 off one */
  get wallSide(): number {
    if (!this.wallRun) return 0;
    const y = this.yaw * DEG;
    return Math.max(-1, Math.min(1, -this.wallRun.nx * Math.cos(y) + this.wallRun.nz * Math.sin(y)));
  }
  crouchHeld = false;
  /** the actual crouched STATE, which lags the key */
  crouched = false;
  sprinting = false;
  sliding = false;
  climbing = false;
  speed = 0;

  sprintMode: SprintMode = "always";
  /**
   * The mantle boost: with it on, holding jump through the end of a mantle superglides for you, instead of asking for
   * a crouch exactly one frame after the jump. The timing is about seven milliseconds at 144 fps, which is a wall
   * rather than a skill for a lot of people; off (the default) the window is the real one, and the trainer and the
   * crosshair cue are there to teach it.
   */
  mantleBoost = false;
  /** when the last lurch was, and which way it turned (+1 right of where you were going): the camera kicks with it */
  lurchAt = -Infinity;
  lurchSide = 0;
  /** the sideways speed at the last landing, m/s, and when it was: the camera rolls with it */
  landSide = 0;
  landAt = -Infinity;

  // ----- timers and states -----
  private height = MOVE.standHeight;
  private eye = MOVE.eyeStand;
  private frame = 0;
  private crouchPressedAt = -Infinity;
  /** when the feet last touched the ground, and when the last landing was (coyote time and fatigue count from them) */
  lastGroundAt = 0;
  landedAt = -Infinity;
  private slideStartedAt = -Infinity;
  private lastSlideEnterAt = -Infinity;
  private slideBoosted = false;
  /** when the last jump left the ground (the lurch's window counts from it) */
  lastJumpAt = -Infinity;
  private mantle: Mantle | null = null;
  private lastDt = 1 / 60;
  private sprintArmedUntil = -Infinity;
  /**
   * Jump fatigue is a STATE plus a timer. The state turns on when you leave the ground with a jump (from the ground, a
   * climb, or coyote time) and off when you mantle, fall off a ledge, or let go of a climb without jumping. The timer
   * starts on landing. A jump only suffers fatigue if the state is on, which is why walking off a ledge and jumping on
   * landing is full height.
   */
  fatigueOn = false;

  // ----- climb -----
  /** the feet height the climb space is measured from; set by ground contact */
  private climbBaseline = 0;
  private climbNormal: WallNormal | null = null;
  private attachY = 0;
  private attachedAt = -Infinity;
  private lastAttachY = Infinity;
  private lastAttachNormal: WallNormal | null = null;

  private lurchFrame = -1;
  private sgJumpFrame = -10;

  // ----- fall stun -----
  private stunUntil = -Infinity;
  private stunStrength = 0;

  // ----- zip line -----
  private zip: ZipRide | null = null;
  private zipExitAt = -Infinity;
  /** mid-air grabs used since you last touched the ground or mantled */
  zipAirUses = 0;
  private zipRegenAt = 0;
  /** a zip line is in reach and in view: the HUD shows the interact prompt */
  zipPrompt = false;
  /** no wall run before this (just off a rope's end, or out of a pull) */
  private noWallUntil = -Infinity;
  /** when the last jump off the ground was (the double jump's grace counts from it) */
  private groundJumpAt = -Infinity;

  /**
   * Called when the controller registers a named piece of tech (a superglide, a wallbounce, a deadslide), so the HUD
   * can say what the game saw. `good` is false for penalties and misses.
   */
  onTech: ((name: string, detail: string, good: boolean) => void) | null = null;
  protected tech(name: string, detail = "", good = true): void {
    this.onTech?.(name, detail, good);
  }

  // ----- view, cosmetic only -----
  /** FOV kick while sliding, as a fraction added to 1 (slideFovScale) */
  slideFov = 0;
  /** camera dip on landing, metres below the eye */
  viewDip = 0;
  private viewDipVel = 0;
  /** speed at the moment of the last landing */
  landingSpeed = 0;
  /** set on a superglide so the HUD can show it */
  superglidedAt = -Infinity;
  /**
   * How fast the feet descended across the PREVIOUS frame, m/s, positive going down. slideMove runs before integrate,
   * so a same-frame drop is always zero; this is measured across the last frame instead.
   */
  private descentRate = 0;
  private prevY = 0;
  /**
   * LEAP's glide (the abilities set it at the leap's top and end it after leap.glideSeconds): falling slowly and
   * steering freely, and a soft landing.
   */
  gliding = false;

  constructor(private bounds: Bounds) {}

  /** horizontal speed in Source units, as the movement table states its speeds */
  get speedHu(): number {
    return this.speed / HU;
  }

  get stance(): Stance {
    if (this.zip) return "zip";
    if (this.mantle) return "mantle";
    if (this.climbing) return "climb";
    if (this.wallRun) return "wall";
    if (this.sliding) return "slide";
    if (!this.onGround) return "air";
    return this.crouched ? "crouch" : "stand";
  }

  /** riding a zip line */
  get onZip(): boolean {
    return this.zip !== null;
  }

  /** in a mantle right now */
  get mantling(): boolean {
    return this.mantle !== null;
  }

  /**
   * A mantle in progress, for the superglide trainer and the mantle boost cue: when it started, how long it lasts, and
   * the window at its end in which a jump then a crouch one frame later is a superglide (wider when you sprinted in).
   */
  get mantleInfo(): { started: number; duration: number; window: number; remaining: number } | null {
    const mt = this.mantle;
    if (!mt) return null;
    return { started: mt.started, duration: mt.duration, window: mt.sprint ? MOVE.superglideWindow : MOVE.superglideWalkWindow, remaining: mt.started + mt.duration - this.lastNow };
  }

  /** the way the movement keys point, flattened (forward with none held) */
  moveDir(input: MoveInput): { x: number; z: number } {
    let fwd = 0;
    let side = 0;
    if (input.held("forward")) fwd += 1;
    if (input.held("back")) fwd -= 1;
    if (input.held("right")) side += 1;
    if (input.held("left")) side -= 1;
    if (fwd === 0 && side === 0) fwd = 1;
    const { fx, fz } = this.look();
    const x = fx * fwd - fz * side;
    const z = fz * fwd + fx * side;
    const l = Math.hypot(x, z) || 1;
    return { x: x / l, z: z / l };
  }

  /**
   * Put the player somewhere else, standing still and in no special state: off any rope, out of any mantle, climb or
   * slide. Respawns, a course's restart and the menu use this; setting `pos` alone left a ride or a mantle running from
   * the old place.
   */
  teleport(x: number, y: number, z: number, yaw: number, pitch = 0): void {
    this.pos.set(x, y, z);
    this.vel.set(0, 0, 0);
    this.gliding = false;
    // the view arrives with the body: a step's catch-up is about a step
    this.stepSmooth = 0;
    this.yaw = yaw;
    this.pitch = pitch;
    this.zip = null;
    this.mantle = null;
    this.climbing = false;
    this.climbNormal = null;
    this.wallRun = null;
    this.lastWall = null;
    this.spentWall = null;
    this.sliding = false;
    this.crouched = false;
    this.sprinting = false;
    this.onGround = false;
    this.lastGroundAt = -Infinity;
    this.lastJumpAt = -Infinity;
    this.climbBaseline = y;
    this.zipAirUses = 0;
    // Nothing from before the move carries over: a respawn taken mid-jump gave a fatigued first jump, and a fall stun
    // followed you to your spawn.
    this.fatigueOn = false;
    this.stunUntil = -Infinity;
    this.stunStrength = 0;
    this.sprintArmedUntil = -Infinity;
    this.landedAt = -Infinity;
    this.viewDip = 0;
    this.viewDipVel = 0;
    this.slideFov = 0;
    this.descentRate = 0;
    this.prevY = y;
    // ...nor the slide boost's cooldown (a respawn after a slide read as a deadslide), nor a superglide's jump frame or
    // a zip exit
    this.lastSlideEnterAt = -Infinity;
    this.sgJumpFrame = -10;
    this.zipExitAt = -Infinity;
  }

  /**
   * Moved there in an instant, the way you were going (DASH): your velocity and your sprint kept, a rope, a climb, a
   * mantle or a wall run left behind. Going by teleport() zeroed the velocity the dash is meant to keep, and a dash at
   * a sprint landed standing.
   */
  blink(x: number, y: number, z: number): void {
    this.pos.set(x, y, z);
    this.stepSmooth = 0;
    this.zip = null;
    this.mantle = null;
    this.climbing = false;
    this.climbNormal = null;
    this.wallRun = null;
    this.onGround = false;
    this.climbBaseline = y;
  }

  /**
   * Thrown (a jump pad, an ability): this velocity at once, off the ground, out of any slide, climb or mantle. Not a
   * jump: no fatigue, no lurch window.
   */
  impulse(vx: number, vy: number, vz: number): void {
    if (this.zip) return;
    // (out of a glide: a pad or an ability throws you as it would in the air)
    this.gliding = false;
    this.mantle = null;
    this.climbing = false;
    this.climbNormal = null;
    // (off the wall, but not kept off it: a pad's throw straight into a wall run is a chain)
    this.leaveWall(this.lastNow);
    this.endSlide();
    this.vel.set(vx, vy, vz);
    this.onGround = false;
    this.lastGroundAt = -Infinity;
  }

  /**
   * Off a wall run by something stronger, and not back on it for a moment. A pull held to the wall had the run write
   * over it, and stopped 31 m short of where it was aimed.
   */
  pulledOff(now: number): void {
    this.leaveWall(now);
    this.noWallUntil = now + EXTRA.wallRun.offFor;
  }

  /** change the area the player is kept inside (the lab, a course, the city) */
  setBounds(b: Bounds): void {
    this.bounds = b;
  }

  /** true while a fall stun is slowing you */
  get stunned(): boolean {
    return this.lastNow < this.stunUntil;
  }
  private lastNow = 0;

  applyMouse(dx: number, dy: number, degPerCount: number, invert: boolean): void {
    this.yaw -= dx * degPerCount;
    this.pitch += (invert ? 1 : -1) * dy * degPerCount;
    this.pitch = Math.max(-89, Math.min(89, this.pitch));
  }

  addAngles(pitchUp: number, yawLeft: number): void {
    this.pitch = Math.max(-89, Math.min(89, this.pitch + pitchUp));
    this.yaw += yawLeft;
  }

  /** horizontal speed, m/s */
  private hSpeed(): number {
    return Math.hypot(this.vel.x, this.vel.z);
  }

  private look(): { fx: number; fz: number } {
    const yawR = this.yaw * DEG;
    return { fx: -Math.sin(yawR), fz: -Math.cos(yawR) };
  }

  // ---------- collision helpers ----------

  /** solids whose footprint the player's circle overlaps at this position */
  private overlapping(x: number, z: number, r: number): Solid[] {
    const out: Solid[] = [];
    // the boxes near (solidgrid.ts), not every box in the world
    for (const s of solidsIn(x - r, x + r, z - r, z + r, NEAR)) {
      // (a hair's skin: pushed out to a face, a body could still round to inside it, and the next axis then "hit"
      // that wall and threw you along it, 1.2 to 4.1 m in a frame)
      if (x + r > s.minX + SKIN && x - r < s.maxX - SKIN && z + r > s.minZ + SKIN && z - r < s.maxZ - SKIN) out.push(s);
    }
    return out;
  }

  /** the highest surface under the player at (x, z) that is at or below `ceiling` */
  private groundUnder(x: number, z: number, r: number, ceiling: number): number {
    // the world's own floor: y = 0, or a sunken hall's (floors.ts)
    let best = floorAt(x, z);
    for (const s of this.overlapping(x, z, r)) {
      if (s.top <= ceiling + 1e-4 && s.top > best) best = s.top;
    }
    return best;
  }

  /** a wall in reach that stands above a mantle's height: one to climb, not to step over (auto-climb) */
  private tallWallAhead(): boolean {
    const feet = this.pos.y;
    const reach = MOVE.climbAttachReach;
    for (const [dx, dz] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ] as const) {
      for (const s of this.overlapping(this.pos.x + dx * reach, this.pos.z + dz * reach, MOVE.radius)) if (s.top > feet + MOVE.mantleHeight && this.blocks(s, feet, this.height)) return true;
    }
    return false;
  }

  /** whether a box hangs over the body within `reach` of its head */
  private overhead(reach: number): boolean {
    const head = this.pos.y + this.height;
    return this.overlapping(this.pos.x, this.pos.z, MOVE.radius).some((s) => s.base >= head - 1e-4 && s.base < head + reach);
  }

  /**
   * Out of what the body is already in, to the nearest spot that is free: each face of each box it is in, and of what
   * that lands it in, three deep. Pushing out by a box's middle went 2.21 m where 0.48 m got out; and box by box,
   * without asking where each push left it, a cluster of thin slices threw a body 9.9 m into a building where 0.69 m
   * got out.
   */
  private pushOut(feet: number, height: number): void {
    const r = MOVE.radius;
    const inAt = (x: number, z: number): Solid[] => this.overlapping(x, z, r).filter((s) => this.blocks(s, feet, height));
    const x0 = this.pos.x;
    const z0 = this.pos.z;
    if (!inAt(x0, z0).length) return;
    let frontier: Array<[number, number]> = [[x0, z0]];
    let best: [number, number] | null = null;
    let bestD = Infinity;
    for (let depth = 0; depth < 3; depth++) {
      const next: Array<[number, number]> = [];
      for (const [px, pz] of frontier) {
        for (const s of inAt(px, pz)) {
          for (const [cx, cz] of [
            [s.minX - r, pz],
            [s.maxX + r, pz],
            [px, s.minZ - r],
            [px, s.maxZ + r],
          ] as Array<[number, number]>) {
            const d = Math.hypot(cx - x0, cz - z0);
            if (d >= bestD) continue;
            if (!inAt(cx, cz).length) {
              best = [cx, cz];
              bestD = d;
            } else next.push([cx, cz]);
          }
        }
      }
      frontier = next.sort((a, b) => Math.hypot(a[0] - x0, a[1] - z0) - Math.hypot(b[0] - x0, b[1] - z0)).slice(0, PUSH_FRONTIER);
    }
    // (and only so far: past it the nearest face found can be a big box's far one, 44 m off where 2 m would do; such a
    // body is left to walk out)
    if (best && bestD <= PUSH_MOST) {
      this.pos.x = best[0];
      this.pos.z = best[1];
    }
  }

  /** does a box stand in the way of a body from `feet` up `height`: above a step, and below the head */
  private blocks(s: Solid, feet: number, height: number): boolean {
    return s.top > feet + MOVE.stepHeight + 1e-4 && s.base < feet + height - 1e-4;
  }

  /**
   * The outward normal of a wall within `reach` of the body, or null. Collision is axis-aligned boxes, so a wall is
   * whichever face we are against in one of the four axis directions. For a wall run or a climb (`wallMove`), a slick
   * face is no wall, and neither is anything behind it. Given a look, the wall most in front of it: in a corner the
   * first side found was the answer, and the wall you faced would not climb if it ran along z.
   */
  private wallNear(reach: number, wallMove = false, look: { fx: number; fz: number } | null = null): WallNormal | null {
    const r = MOVE.radius;
    const feet = this.pos.y;
    const bodyH = this.height;
    const inside = this.overlapping(this.pos.x, this.pos.z, r);
    let best: WallNormal | null = null;
    let most = -Infinity;
    for (const [dx, dz] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ] as const) {
      let wall = false;
      let slick = false;
      for (const s of this.overlapping(this.pos.x + dx * reach, this.pos.z + dz * reach, r)) {
        if (!this.blocks(s, feet, bodyH)) continue;
        if (inside.includes(s)) continue;
        if (s.slick) slick = true;
        else wall = true;
      }
      if (wallMove && slick) continue;
      if (!wall && !slick) continue;
      if (!look) return { nx: -dx, nz: -dz };
      const facing = look.fx * dx + look.fz * dz;
      if (facing > most) {
        most = facing;
        best = { nx: -dx, nz: -dz };
      }
    }
    return best;
  }

  /**
   * The wish direction with the part that goes into a wall taken out, and renormalised so the full acceleration is
   * spent along the wall.
   *
   * Without this, running along a wall braked you almost to a stop: the movement model splits velocity into "along the
   * wish" and "perpendicular" and brakes the perpendicular part at the turn rate, and once a wall has taken the
   * into-wall axis, the speed you have left IS the perpendicular part. Measured before: sprinting into a wall at 45
   * degrees left 0.31 m/s of 6.54. Every Source-family engine clips the wish to the wall plane instead.
   *
   * Ground only: in the air, pressing into a wall is how a climb and a wallbounce are asked for, so the wish is left
   * alone there.
   */
  private clipWishToWalls(wx: number, wz: number): { wx: number; wz: number; wl: number } {
    const r = MOVE.radius;
    const feet = this.pos.y;
    const bodyH = this.height;
    const reach = MOVE.radius * 0.35;
    const inside = this.overlapping(this.pos.x, this.pos.z, r);
    let cx = wx;
    let cz = wz;
    for (const [dx, dz] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ] as const) {
      // pressing this way at all, and a wall that way within reach
      if (cx * dx + cz * dz <= 1e-6) continue;
      let wall = false;
      for (const s of this.overlapping(this.pos.x + dx * reach, this.pos.z + dz * reach, r)) {
        if (!this.blocks(s, feet, bodyH) || inside.includes(s)) continue;
        wall = true;
        break;
      }
      if (!wall) continue;
      // the outward normal is -d: drop the component going into it
      const into = cx * dx + cz * dz;
      cx -= dx * into;
      cz -= dz * into;
    }
    const l = Math.hypot(cx, cz);
    if (l < 1e-6) return { wx: 0, wz: 0, wl: 0 };
    // renormalised: along a wall you accelerate as hard as in the open
    return { wx: cx / l, wz: cz / l, wl: 1 };
  }

  /** is there something overhead lower than a standing player's head */
  private headroomBlocked(): boolean {
    for (const s of this.overlapping(this.pos.x, this.pos.z, MOVE.radius)) {
      if (s.base > this.pos.y + MOVE.stepHeight && s.base < this.pos.y + MOVE.standHeight - 1e-4) return true;
    }
    return false;
  }

  // ---------- main step ----------

  update(dt: number, now: number, input: MoveInput): void {
    this.frame++;
    this.lastNow = now;
    this.lastDt = dt;
    this.prevY = this.pos.y;

    const jumpPressed = input.pressedNow("jump");
    const crouchPressed = input.pressedNow("crouch");

    if (this.zip) {
      this.zipPrompt = false;
      this.stepZip(now, dt, input, jumpPressed, crouchPressed);
      this.updateHeights(dt);
      this.speed = this.hSpeed();
      this.descentRate = 0;
      this.updateView(dt);
      return;
    }

    if (this.mantle) {
      // sprinting during a mantle still opens the full superglide window
      if (input.pressedNow("sprint")) this.mantle.sprint = true;
      this.checkSuperglide(now, jumpPressed, crouchPressed, input.held("jump"));
      if (this.mantle) {
        this.stepMantle(now);
        this.updateHeights(dt);
        this.speed = 0;
        this.updateView(dt);
        return;
      }
    }

    // ----- inputs: the wish direction combines every held direction -----
    let fwd = 0;
    let side = 0;
    if (input.held("forward")) fwd += 1;
    if (input.held("back")) fwd -= 1;
    if (input.held("right")) side += 1;
    if (input.held("left")) side -= 1;
    const wantCrouch = input.held("crouch");

    const { fx, fz } = this.look();
    const rx = -fz;
    const rz = fx;
    let wx = fx * fwd + rx * side;
    let wz = fz * fwd + rz * side;
    const wl = Math.hypot(wx, wz);
    if (wl > 0) {
      wx /= wl;
      wz /= wl;
    }

    // ----- zip line grab -----
    // One mid-air grab comes back after ziplineInteractRegen seconds off a rope, however you spent them.
    if (this.zipAirUses > 0 && now - this.zipRegenAt >= MOVE.ziplineInteractRegen) {
      this.zipAirUses--;
      this.zipRegenAt = now;
    }
    const zipTarget = this.findZip();
    this.zipPrompt = zipTarget !== null;
    if (zipTarget && input.pressedNow("interact")) {
      this.mountZip(now, zipTarget);
      this.updateHeights(dt);
      this.speed = this.hSpeed();
      this.updateView(dt);
      return;
    }

    // ----- crouch state: crouchDelay to go down when standing, instant to stand back up, instant both ways while
    //       sliding -----
    if (wantCrouch && !this.crouchHeld) this.crouchPressedAt = now;
    this.crouchHeld = wantCrouch;
    // You cannot stand up under something lower than your standing height: let go of crouch in a crawl space and you
    // stay crouched until you are out.
    if (!wantCrouch) this.crouched = (this.crouched || this.sliding) && this.headroomBlocked();
    else if (this.sliding) this.crouched = true;
    else if (now - this.crouchPressedAt >= MOVE.crouchDelay) this.crouched = true;

    // ----- sprint -----
    this.updateSprint(now, input, fwd, side);

    // ----- slide start on the ground -----
    const h = this.hSpeed();
    if (!this.sliding && wantCrouch && this.onGround && h >= MOVE.slideRequiredStartSpeed) {
      const vLen = Math.max(1e-6, h);
      const dot = wl > 0 ? (this.vel.x / vLen) * wx + (this.vel.z / vLen) * wz : 1;
      if (dot >= MOVE.slideMaxAngleDot) this.startSlide(now, h);
    }
    if (this.sliding && (!wantCrouch || !this.onGround)) this.endSlide();

    // ----- jumps -----
    const coyote = !this.onGround && now - this.lastGroundAt <= MOVE.jumpGracePeriod;
    if (jumpPressed) {
      if (this.climbing) this.climbJump(now, wx, wz, wl, crouchPressed);
      else if (this.wallRun) this.kickOffWall(now);
      else if (this.onGround || coyote) this.doJump(now, !this.onGround);
      // (from the ground's jump alone: counted from a wall kick too, a double jump pressed in its first 0.1 s was refused)
      else if (this.airJumpLeft && now - Math.max(this.lastGroundAt, this.groundJumpAt) > EXTRA.doubleJump.grace) this.doubleJump(now);
      // a jump pressed in the air at a wall you are not on: say why not
      else if (!this.mantle) this.explainNoAttach(wx, wz, wl);
    }

    // ----- the wall run -----
    this.stepWallRun(now, dt, wx, wz, wl, wantCrouch);

    // ----- climb -----
    if (!this.climbing) this.tryAttach(now, wx, wz, wl);
    if (this.climbing) this.stepClimb(now, dt, fwd, wx, wz, wl, crouchPressed);

    // ----- horizontal movement -----
    if (this.climbing) {
      // velocity is owned by stepClimb while on a wall
    } else if (this.onGround && !this.sliding) {
      // against a wall, the wish goes along it rather than into it
      const c = wl > 0 ? this.clipWishToWalls(wx, wz) : { wx, wz, wl };
      this.groundMove(now, dt, c.wx, c.wz, c.wl);
    } else if (this.sliding) {
      const c = wl > 0 ? this.clipWishToWalls(wx, wz) : { wx, wz, wl };
      this.slideMove(dt, c.wx, c.wz, c.wl);
    } else {
      this.tryLurch(now, input, wx, wz, wl);
      this.airMove(dt, wx, wz, wl);
    }

    // ----- gravity and integration with collision -----
    // Height uses the AVERAGE of this frame's start and end vertical speed (trapezoidal), which is exact under constant
    // gravity. Plain Euler put a 56 hu jump's apex at 57 hu at 144 fps, and the error grows as the frame rate drops.
    const vyStart = this.vel.y;
    if (!this.climbing) this.vel.y -= MOVE.gravity * dt;
    if (this.gliding && !this.onGround) {
      // The glide, in two states: where you look is the trade between falling and travelling. Level is a glide, the
      // long way to a far roof; straight down is a dive, the fast way onto the place under you.
      const k = Math.max(0, Math.min(1, (GLIDE.flatPitch - this.pitch) / (GLIDE.flatPitch - GLIDE.downPitch)));
      this.vel.y = Math.max(this.vel.y, -(GLIDE.glideFall + (GLIDE.diveFall - GLIDE.glideFall) * k));
      const across = GLIDE.glideSpeed + (GLIDE.diveSpeed - GLIDE.glideSpeed) * k;
      this.vel.x = wx * across;
      this.vel.z = wz * across;
    }
    this.integrate(dt, now, vyStart);

    // Non-upward climbing has a timer: after climbNonUpwardTime, anything slower than climbUpwardThreshold upward
    // drops you off. Read after collision: a ceiling zeroes the climb speed in integrate(), and checked before it,
    // stepClimb's own acceleration had already put it back over the line, so a climb under an overhang never let go
    // below 240 fps.
    if (this.climbing && now - this.attachedAt >= MOVE.climbNonUpwardTime && this.vel.y < MOVE.climbUpwardThreshold) {
      this.detach(MOVE.climbDetachPenalty);
    }

    // ----- auto mantle when pressed into a ledge in the air -----
    if (!this.onGround && !this.climbing && this.vel.y < 1.0) this.tryMantle(now, wx, wz, wl);

    this.updateHeights(dt);
    this.speed = this.hSpeed();
    this.descentRate = dt > 1e-6 ? (this.prevY - this.pos.y) / dt : 0;
    this.updateView(dt);
  }

  // ---------- sprint ----------

  /**
   * How the sprint key works (sprintMode). Toggle: a press arms it for up to sprintBuffer seconds until you move
   * forward, and a running sprint keeps it armed; letting go of forward ends it and needs a new press. Forward only,
   * up to 45 degrees either side, which is what W plus A or D gives.
   */
  private updateSprint(now: number, input: MoveInput, fwd: number, side: number): void {
    // always (the default): any way you move is a sprint. Fast is the point of this game, and a walk key is one more
    // thing to hold for no reward.
    if (this.sprintMode === "always") {
      this.sprinting = (fwd !== 0 || side !== 0) && !this.crouched && !this.sliding;
      return;
    }
    const blocked = this.crouched || this.sliding;
    if (this.sprintMode === "auto") {
      this.sprinting = fwd > 0 && !blocked;
      return;
    }
    if (this.sprintMode === "hold") {
      this.sprinting = input.held("sprint") && fwd > 0 && !blocked;
      return;
    }
    if (input.pressedNow("sprint")) this.sprintArmedUntil = now + MOVE.sprintBuffer;
    const wasSprinting = this.sprinting;
    // a sprint interrupted by letting go of forward is over
    if (wasSprinting && fwd <= 0) this.sprintArmedUntil = -Infinity;
    this.sprinting = now <= this.sprintArmedUntil && fwd > 0 && !blocked;
    if (this.sprinting) this.sprintArmedUntil = now + MOVE.sprintBuffer;
  }

  // ---------- slide ----------

  private startSlide(now: number, h: number): void {
    this.sliding = true;
    this.crouched = true;
    this.slideStartedAt = now;
    // The boost cooldown runs from the last slide ENTRY, boosted or not.
    this.slideBoosted = now - this.lastSlideEnterAt >= MOVE.slideBoostCooldown;
    this.lastSlideEnterAt = now;
    if (this.slideBoosted) {
      const boosted = Math.min(h + MOVE.slideSpeedBoost, MOVE.slideSpeedBoostCap);
      if (h > 1e-6 && boosted > h) {
        const k = boosted / h;
        this.vel.x *= k;
        this.vel.z *= k;
      }
    }
  }

  private endSlide(): void {
    this.sliding = false;
  }

  // ---------- jump ----------

  /**
   * The second jump, in the air, once until you touch ground, a wall or a rope again. It is a jump from a standstill
   * vertically: it replaces what is left of the fall rather than adding to it, so it always feels like the same jump
   * however far you have dropped.
   */
  private doubleJump(now: number): void {
    this.airJumpLeft = false;
    this.vel.y = Math.sqrt(2 * MOVE.gravity * EXTRA.doubleJump.height);
    this.lastJumpAt = now;
    // The second jump starts the climb's space afresh from here, so a jump, a double jump and a climb go a storey
    // higher than a climb from the ground: the city's two-storey roofs are built for exactly that chain.
    this.climbBaseline = this.pos.y;
    this.tech("DOUBLE JUMP", `${Math.round(EXTRA.doubleJump.height / HU)} hu`, true);
  }

  /**
   * A run along a wall. You have to be in the air and moving along the wall rather than into it. It lasts as long as
   * you hold it: holding forward along the wall carries you up to its speed and anything faster is kept, never sinking
   * (a run entered rising arcs up and levels off; one entered falling is caught level), so a building is as long a run
   * as it is a wall. It ends on a jump (the kick), on steering away or crouching, on the ground, when you slow below its
   * minimum, or when the wall does; an inside corner turns the run onto the next wall with its speed.
   *
   * And it ends after wallRun.duration, its last wallRun.sink no longer held up; round an inside corner it is the same
   * run, and the wall it ran out on is not taken again before the ground. A kick onto another wall starts a new one.
   */
  private stepWallRun(now: number, dt: number, wx: number, wz: number, wl: number, crouch: boolean): void {
    const W = EXTRA.wallRun;
    this.spentWall = this.onGround ? null : this.spentWall;
    if (!this.wallRun) {
      // (not gliding, and not just off a rope's end or a pull: a rope that stops under its roof ran you along the wall
      // away from it)
      if (this.onGround || this.climbing || this.mantle || this.gliding) return;
      if (now < this.noWallUntil) return;
      // (its own reach, not the climb's: a body run along a wall rides a little further off it than the climb takes)
      const n = this.wallNear(W.reach, true);
      if (!n) return;
      const plane = this.planeOf(n.nx, n.nz);
      const last = this.lastWall;
      if (last && last.nx === n.nx && last.nz === n.nz && Math.abs(last.plane - plane) < 0.2 && now - last.at < W.sameWall) return;
      const spent = this.spentWall;
      if (spent && spent.nx === n.nx && spent.nz === n.nz && Math.abs(spent.plane - plane) < 0.2) return;
      // moving ALONG it, not into it: the part of the velocity in the wall's plane is what a run is made of
      const along = this.vel.x * -n.nz + this.vel.z * n.nx;
      if (Math.abs(along) < W.minSpeed) return;
      // within keepAngle of the wall's line, all of the speed comes with you, turned along it; more head-on, only the
      // part along it
      const h = this.hSpeed();
      const angle = (Math.acos(Math.min(1, Math.abs(along) / Math.max(1e-6, h))) * 180) / Math.PI;
      const speed = Math.min(W.maxSpeed, angle <= W.keepAngle ? h : Math.abs(along));
      const dir = Math.sign(along);
      this.vel.x = -n.nz * dir * speed;
      this.vel.z = n.nx * dir * speed;
      this.wallRun = { nx: n.nx, nz: n.nz, plane, since: now, start: now };
      this.airJumpLeft = true;
      this.tech("WALL RUN", `${Math.round(speed / HU)} hu/s along it`, true);
    }
    const run = this.wallRun;
    // run out: off the wall with what speed it has, and that wall is spent until the ground
    const age = now - run.start;
    if (age >= W.duration) {
      this.spentWall = { nx: run.nx, nz: run.nz, plane: run.plane };
      this.leaveWall(now);
      return;
    }
    // which way along the wall you are going, and how fast. A frame's step into the corner ahead has its speed along
    // taken off by the collision before this reads it: then the way and the speed are the run's own from the frame before
    const along = this.vel.x * -run.nz + this.vel.z * run.nx;
    const stopped = Math.abs(along) < 1e-3 && (run.speed ?? 0) > 0;
    const dir = stopped ? (run.dir ?? 1) : Math.sign(along) || 1;
    const tx = -run.nz * dir;
    const tz = run.nx * dir;
    let speed = stopped ? (run.speed ?? 0) : Math.abs(along);
    // An inside corner ahead: the run turns onto the wall across its way, going on away from the one it leaves, with
    // all of its speed. Looked for a frame's step ahead as well as a hand's width: a hand's width alone found it at
    // 144 fps and missed it at 30, where a step went into the corner and stopped the run (7 turns of 40 at 30 fps,
    // 37 at 144, before)
    if (this.wallAt(tx, tz, MOVE.climbAttachReach + speed * dt)) {
      this.wallRun = { nx: -tx, nz: -tz, plane: this.planeOf(-tx, -tz), since: now, start: run.start, speed };
      this.vel.x = run.nx * speed;
      this.vel.z = run.nz * speed;
      this.tech("WALL TURN", `${Math.round(speed / HU)} hu/s round the corner`, true);
      if (age < W.duration - W.sink) this.holdOnWall(dt);
      return;
    }
    // steering away from the wall is how you say you are done with it, and a crouch drops you off
    const awayWish = wl > 0 ? wx * run.nx + wz * run.nz : 0;
    // (held to the wall within the reach that took it: a run taken a hand's width off the wall is held there)
    const stillOn = this.wallAt(-run.nx, -run.nz, W.reach);
    if (this.onGround || this.climbing || crouch || awayWish > 0.5 || speed < W.minSpeed * 0.5 || !stillOn) {
      this.leaveWall(now);
      return;
    }
    // holding forward along it: carried up to its speed, and anything faster kept (to maxSpeed); not pushing, a coast
    const wishAlong = wl > 0 ? wx * tx + wz * tz : 0;
    if (wishAlong > 0.1) {
      if (speed < W.speed) speed = Math.min(W.speed, speed + W.accel * wishAlong * dt);
    } else speed = Math.max(0, speed - W.drag * dt);
    speed = Math.min(speed, W.maxSpeed);
    run.dir = dir;
    run.speed = speed;
    // along the wall at that speed, and held against it (the collision takes the push back off)
    this.vel.x = tx * speed - run.nx * W.hold;
    this.vel.z = tz * speed - run.nz * W.hold;
    // its last `sink` seconds no longer held up: it drops away before it ends, rather than stopping in the air
    if (age < W.duration - W.sink) this.holdOnWall(dt);
  }

  /**
   * Never sinking: rising, gravity takes you up to where you stop as it would anywhere; then the height is held. Half a
   * frame of gravity up is exactly level after the integration's own (trapezoidal) step, at any frame rate.
   */
  private holdOnWall(dt: number): void {
    const level = (MOVE.gravity * dt) / 2;
    if (this.vel.y < level) this.vel.y = level;
  }

  /** off a wall without a kick: it is the last face left */
  private leaveWall(now: number): void {
    const n = this.wallRun;
    this.wallRun = null;
    if (n) this.lastWall = { nx: n.nx, nz: n.nz, plane: n.plane, at: now };
  }

  /** where a wall face with this normal is, along the normal: a face's runs share it, so the same wall is told apart from another */
  private planeOf(nx: number, nz: number): number {
    return this.pos.x * nx + this.pos.z * nz;
  }

  /**
   * A runnable wall within `reach` on one side (dx, dz: a unit axis; the world's walls are boxes, so every face is on
   * one). A slick face there is none, so a run along a wall ends where the wall turns slick and does not turn onto one.
   */
  private wallAt(dx: number, dz: number, reach: number): boolean {
    const r = MOVE.radius;
    const feet = this.pos.y;
    const inside = this.overlapping(this.pos.x, this.pos.z, r);
    let wall = false;
    for (const s of this.overlapping(this.pos.x + dx * reach, this.pos.z + dz * reach, r)) {
      if (!this.blocks(s, feet, this.height) || inside.includes(s)) continue;
      if (s.slick) return false;
      wall = true;
    }
    return wall;
  }

  /**
   * Off the wall with a jump: where you are looking, but at least wallRun.minOut of it away from the wall (a kick goes
   * where you mean it to), your speed kept with wallRun.boost on top, up to wallRun.maxSpeed, and up. The double jump
   * comes back with it. The first version threw every kick straight out from the wall on top of whatever you had along
   * it, which made chaining walls a fight with the camera.
   */
  private kickOffWall(now: number): void {
    const W = EXTRA.wallRun;
    const n = this.wallRun;
    this.leaveWall(now);
    // (coyote time ends: a jump after the kick stacked on it, 5.64 m up for 1.42)
    this.lastGroundAt = -Infinity;
    if (!n) return;
    const { fx, fz } = this.look();
    // the look's share away from the wall, and its part along the wall; looking straight into it, the way you were going
    let away = fx * n.nx + fz * n.nz;
    let ax = fx - n.nx * away;
    let az = fz - n.nz * away;
    let al = Math.hypot(ax, az);
    if (al < 1e-3) {
      const along = this.vel.x * -n.nz + this.vel.z * n.nx;
      ax = -n.nz * (Math.sign(along) || 1);
      az = n.nx * (Math.sign(along) || 1);
      al = 1;
    }
    away = Math.max(away, W.minOut);
    const across = Math.sqrt(Math.max(0, 1 - away * away));
    const dx = (ax / al) * across + n.nx * away;
    const dz = (az / al) * across + n.nz * away;
    const speed = Math.min(W.maxSpeed, Math.max(this.hSpeed(), W.out) + W.boost);
    this.vel.x = dx * speed;
    this.vel.z = dz * speed;
    // and never slower than `out` away from the wall, however slow the run was: a slow run's kick looking along a
    // chimney crossed it too slowly to rise
    const off = this.vel.x * n.nx + this.vel.z * n.nz;
    if (off < W.out) {
      this.vel.x += n.nx * (W.out - off);
      this.vel.z += n.nz * (W.out - off);
    }
    this.vel.y = Math.max(this.vel.y, Math.sqrt(2 * MOVE.gravity * W.up));
    this.airJumpLeft = true;
    this.lastJumpAt = now;
    this.tech("WALL KICK", `${Math.round(speed / HU)} hu/s`, true);
  }

  private doJump(now: number, coyote: boolean): void {
    // leaving the ground arms the double jump
    this.airJumpLeft = true;
    this.groundJumpAt = now;
    let height = this.sliding ? MOVE.slideJumpHeight : MOVE.jumpHeight;

    // Jump fatigue: only while the fatigue state is on, and never for a coyote jump. 30% height for 0.15 s after
    // landing, linear to full by 0.75 s.
    const sinceLand = now - this.landedAt;
    const fatigued = this.fatigueOn && !coyote && sinceLand < MOVE.antiMultiJumpTimeMax;
    if (fatigued) {
      const t = Math.max(0, (sinceLand - MOVE.antiMultiJumpTimeMin) / (MOVE.antiMultiJumpTimeMax - MOVE.antiMultiJumpTimeMin));
      const frac = MOVE.antiMultiJumpHeightFrac + (1 - MOVE.antiMultiJumpHeightFrac) * Math.min(1, t);
      height *= frac;
      this.tech("JUMP FATIGUE", `${Math.round(frac * 100)}% height`, false);
    }

    if (this.sliding) {
      // A slide jump only carries the slide speed if the slide got its boost AND you jump below slideMaxJumpSpeed or
      // at least slideJumpGraceTime in. Otherwise it is a deadslide: you jump, but the slide speed does not come with you.
      const h = this.hSpeed();
      const inTime = now - this.slideStartedAt >= MOVE.slideJumpGraceTime;
      const slowEnough = h <= MOVE.slideMaxJumpSpeed;
      if (!this.slideBoosted || (!inTime && !slowEnough)) {
        const cap = Math.min(h, MOVE.sprintSpeed);
        const k = cap / Math.max(1e-6, h);
        this.vel.x *= k;
        this.vel.z *= k;
        if (cap < h - 1e-3) {
          this.tech("DEADSLIDE", this.slideBoosted ? `jumped too early: wait ${MOVE.slideJumpGraceTime} s` : `no slide boost (${MOVE.slideBoostCooldown} s cooldown)`, false);
        }
      } else {
        this.tech("SLIDE JUMP", `${Math.round(h / HU)} hu/s`);
      }
      this.endSlide();
    }

    // The hop penalty: leaving the ground within skipTime of landing while ABOVE sprint speed costs up to
    // skipSpeedReduce, never taking you below sprint speed. The height cut does not stack on jump fatigue: the
    // measurement is a flat 30% for the whole first 0.15 s, which a stacked 0.75 would have split in two.
    const hNow = this.hSpeed();
    if (now - this.landedAt < MOVE.skipTime && hNow > MOVE.sprintSpeed) {
      const target = Math.max(MOVE.sprintSpeed, hNow - MOVE.skipSpeedReduce);
      const k = target / hNow;
      this.vel.x *= k;
      this.vel.z *= k;
      if (!fatigued) height *= MOVE.skipJumpHeightFraction;
      this.tech("HOP PENALTY", `-${Math.round((hNow - target) / HU)} hu/s`, false);
    }

    // A coyote-time jump STACKS on upward momentum you already have. The only way to be rising in coyote time is a zip
    // jump off a rope grabbed from the ground, and that is the superjump: interact, jump, jump, the second jump adding
    // a full jump on top of the zip jump's pop. A scroll wheel on jump makes the two presses land on consecutive frames.
    const stacking = coyote && this.vel.y > 0;
    if (stacking && now - this.zipExitAt < MOVE.jumpGracePeriod) this.tech("SUPERJUMP", `+${Math.round(height / HU)} hu on the zip jump`);
    this.launch(now, height, stacking);
  }

  /** set the jump velocity and open the lurch window */
  private launch(now: number, height: number, stack = false): void {
    // No per-frame compensation: the trapezoidal integration makes the apex exactly `height` at any frame rate.
    this.vel.y = (stack ? this.vel.y : 0) + jumpVelocityFor(height);
    this.onGround = false;
    this.lastJumpAt = now;
    this.fatigueOn = true;
    // Coyote time is consumed by jumping.
    this.lastGroundAt = -Infinity;
  }

  // ---------- lurch ----------

  /**
   * Lurch: pressing a direction inside lurchGraceMax of a jump redirects velocity. Only a PRESS counts (not a release,
   * not a key held since before the jump), the new direction is the combination of every direction held at that moment,
   * and the strength is full for lurchGraceMin then falls linearly to zero. The redirect blends the velocity toward
   * (speed x new direction), which is why a wide lurch costs speed and the small angles of a tap-strafe cost almost
   * none. Above lurchSpeedCap it stops working.
   */
  private tryLurch(now: number, input: MoveInput, wx: number, wz: number, wl: number): void {
    if (this.lurchFrame === this.frame) return;
    const pressed = input.pressedNow("forward") || input.pressedNow("back") || input.pressedNow("left") || input.pressedNow("right");
    if (!pressed) return;
    const since = now - this.lastJumpAt;
    if (since < 0 || since > MOVE.lurchGraceMax) return;
    this.lurchFrame = this.frame;
    const h = this.hSpeed();
    if (h < 1e-3 || h > MOVE.lurchSpeedCap) return;
    if (wl === 0) return; // opposing keys: a null lurch
    const fade = since <= MOVE.lurchGraceMin ? 1 : 1 - (since - MOVE.lurchGraceMin) / (MOVE.lurchGraceMax - MOVE.lurchGraceMin);
    const f = Math.min(MOVE.lurchMaxFraction, MOVE.lurchStrength * fade);
    const ox = this.vel.x;
    const oz = this.vel.z;
    this.vel.x += f * (h * wx - this.vel.x);
    this.vel.z += f * (h * wz - this.vel.z);
    const cross = ox * this.vel.z - oz * this.vel.x;
    const turned = Math.abs(Math.atan2(cross, ox * this.vel.x + oz * this.vel.z)) / DEG;
    if (turned >= 1) {
      this.tech("LURCH", `${Math.round(turned)} deg, ${Math.round((this.hSpeed() / h) * 100)}% speed`);
      // the camera kicks with it: which way, and how hard, from the turn itself
      this.lurchAt = now;
      this.lurchSide = Math.sign(cross) * Math.min(1, turned / 60);
    }
  }

  // ---------- climb ----------

  /**
   * Attach to a wall. You must already be off the ground, face the wall within 45.57 degrees, be pushing into it (input
   * or momentum), and be inside the climb space. After letting go you cannot reattach to the same wall until you drop
   * below your previous attach point.
   * Run into a wall taller than a mantle and you climb it without a jump (auto-climb).
   */
  private tryAttach(now: number, wx: number, wz: number, wl: number): void {
    if (this.climbing || this.mantle || this.sliding || this.gliding) return;
    // on the ground only for an auto-climb, and only up a wall too tall to mantle
    if (this.onGround && !this.tallWallAhead()) return;
    // and not with a ceiling over the body within the climb's space: on a stair core's landing, with the landing above
    // it overhead, running into the core's wall climbed it into that landing, and the mantle off its edge lifted the
    // body up through it
    if (this.onGround && this.overhead(MOVE.climbSpaceHeight)) return;
    // on the ground, the climb's space is measured from where you stand
    if (this.onGround) this.climbBaseline = this.pos.y;
    const { fx, fz } = this.look();
    const n = this.wallNear(MOVE.climbAttachReach, true, { fx, fz });
    if (!n) return;
    if (-(fx * n.nx + fz * n.nz) < MOVE.climbAngleDot) return;
    const inputInto = wl > 0 ? -(wx * n.nx + wz * n.nz) : 0;
    const velInto = -(this.vel.x * n.nx + this.vel.z * n.nz);
    if (inputInto <= 0.05 && velInto <= 0.05) return;
    if (this.pos.y >= this.climbBaseline + MOVE.climbSpaceHeight) return;
    const same = this.lastAttachNormal && this.lastAttachNormal.nx === n.nx && this.lastAttachNormal.nz === n.nz;
    if (same && this.pos.y >= this.lastAttachY - 1e-4) return;
    // off the ground into a climb: the climb's space is measured from here
    if (this.onGround) {
      if (inputInto < 0.5) return;
      this.onGround = false;
    }
    this.climbing = true;
    this.climbNormal = n;
    this.attachY = this.pos.y;
    this.attachedAt = now;
    this.lastAttachY = this.pos.y;
    this.lastAttachNormal = n;
    // starting a climb ends coyote time
    this.lastGroundAt = -Infinity;
  }

  /**
   * Why a wall in reach did not take. The same tests as tryAttach, in the same order, each with its reason; only fires
   * when jump is pressed in the air beside a wall, so the feed says what to change rather than nothing.
   */
  private explainNoAttach(wx: number, wz: number, wl: number): void {
    const n = this.wallNear(MOVE.climbAttachReach * 2, true);
    if (!n) return;
    const { fx, fz } = this.look();
    const facing = -(fx * n.nx + fz * n.nz);
    if (facing < MOVE.climbAngleDot) {
      const off = Math.round(Math.acos(Math.max(-1, Math.min(1, facing))) / DEG);
      this.tech("NO WALL", `look at it (${off} deg off, 45 max)`, false);
      return;
    }
    if (this.pos.y >= this.climbBaseline + MOVE.climbSpaceHeight) {
      this.tech("NO WALL", "climb space used up: land first", false);
      return;
    }
    const same = this.lastAttachNormal && this.lastAttachNormal.nx === n.nx && this.lastAttachNormal.nz === n.nz;
    if (same && this.pos.y >= this.lastAttachY - 1e-4) {
      this.tech("NO WALL", "same wall: drop below where you let go", false);
      return;
    }
    const inputInto = wl > 0 ? -(wx * n.nx + wz * n.nz) : 0;
    const velInto = -(this.vel.x * n.nx + this.vel.z * n.nz);
    if (inputInto <= 0.05 && velInto <= 0.05) this.tech("NO WALL", "push into it (forward, or speed toward it)", false);
  }

  private stepClimb(now: number, dt: number, fwd: number, wx: number, wz: number, wl: number, crouchPressed: boolean): void {
    const n = this.climbNormal!;
    const { fx, fz } = this.look();

    // the normal ways off: crouch, backwards, or looking more than 45.57 degrees away
    if (crouchPressed || fwd < 0 || -(fx * n.nx + fz * n.nz) < MOVE.climbAngleDot) {
      this.detach(MOVE.climbDetachPenalty);
      return;
    }
    // climbed off the side of the wall (or onto a slick part of it)
    if (!this.wallNear(MOVE.climbAttachReach * 2, true)) {
      this.detach(0);
      return;
    }
    // A ledge within reach ends the climb in a mantle, with no detach at all.
    if (this.tryMantle(now, wx, wz, wl)) {
      this.climbing = false;
      this.climbNormal = null;
      return;
    }
    // The climb space's top or the attach offset, whichever comes first, ends the climb with the end boost.
    const limit = Math.min(this.climbBaseline + MOVE.climbSpaceHeight, this.attachY + MOVE.climbAttachOffset);
    if (this.pos.y >= limit) {
      this.vel.y = jumpVelocityFor(MOVE.climbEndBoostHeight);
      this.detach(MOVE.climbDetachPenalty);
      return;
    }

    // the wall's tangent, and how the input splits into "into" and "along"
    const tx = -n.nz;
    const tz = n.nx;
    const into = wl > 0 ? -(wx * n.nx + wz * n.nz) : 0;
    const along = wl > 0 ? wx * tx + wz * tz : 0;
    let vt = this.vel.x * tx + this.vel.z * tz;
    const approach = (v: number, target: number, rate: number) => (v < target ? Math.min(target, v + rate * dt) : Math.max(target, v - rate * dt));

    if (into > 0.05) {
      // the climb upward, carrying any faster upward momentum
      if (this.vel.y < MOVE.climbSpeed) this.vel.y = Math.min(MOVE.climbSpeed, this.vel.y + MOVE.climbAccel * dt);
      else this.vel.y = Math.max(MOVE.climbSpeed, this.vel.y - MOVE.gravity * dt);
      vt = approach(vt, along * MOVE.climbUpHorizontalMax, MOVE.climbAccel);
      vt = Math.max(-MOVE.climbUpHorizontalMax, Math.min(MOVE.climbUpHorizontalMax, vt));
    } else if (Math.abs(along) > 0.05) {
      // a sideways climb along the wall, holding height
      this.vel.y = approach(this.vel.y, 0, MOVE.climbAccel);
      vt = approach(vt, Math.sign(along) * MOVE.climbSideSpeed, MOVE.climbAccel);
    } else {
      // no input: slipping down the wall under gravity
      this.vel.y -= MOVE.gravity * dt;
      vt = approach(vt, 0, MOVE.climbAccel);
    }
    // stay pressed against the face
    const stick = 0.3;
    this.vel.x = tx * vt - n.nx * stick;
    this.vel.z = tz * vt - n.nz * stick;
    // the non-upward timer is checked in update(), after collision
  }

  /** let go of the wall without jumping: drops the climb space and ends fatigue */
  private detach(penalty: number): void {
    this.climbing = false;
    this.climbNormal = null;
    this.climbBaseline -= penalty;
    this.fatigueOn = false;
  }

  /**
   * Jump off a climb. What you get depends on the zone you jump from:
   *
   *   mini    (bottom 19 hu)  28.21 hu up, 188 hu/s out, a small penalty: a mini-bounce
   *   green   (19 to 47 hu)   more height the lower you are, 258 hu/s out: a wallbounce
   *   neutral (above 47 hu)   no added height, 258 hu/s out: a wall push
   *
   * Green and neutral drop the climb space 256 hu. Vertical speed you already had carries through: a jump never slows
   * you if you were rising faster. The way you look does not matter, only the wall and your momentum along it.
   */
  private climbJump(now: number, wx: number, wz: number, wl: number, crouchPressed: boolean): void {
    const n = this.climbNormal!;
    const h = this.pos.y - this.climbBaseline;
    const hHu = h / HU;
    const zone = h <= MOVE.climbMiniZone ? "mini" : h <= MOVE.climbGreenZoneTop ? "green" : "neutral";
    // a mini-bounce with crouch on the same frame throws you harder: the crouch kick
    const kick = zone === "mini" && crouchPressed;
    let out = zone === "mini" ? (kick ? MOVE.crouchKickOut : MOVE.climbJumpOutMini) : MOVE.climbJumpOut;
    // The wallskip: keep holding into the wall and you get the height but no distance from it. The push out fades with
    // how hard you hold in.
    const into = wl > 0 ? Math.max(0, -(wx * n.nx + wz * n.nz)) : 0;
    out *= 1 - into;
    const tx = -n.nz;
    const tz = n.nx;
    const vt = this.vel.x * tx + this.vel.z * tz;
    const vy = this.vel.y;
    this.vel.x = tx * vt + n.nx * out;
    this.vel.z = tz * vt + n.nz * out;
    this.climbing = false;
    this.climbNormal = null;
    this.climbBaseline -= zone === "mini" ? MOVE.climbDetachPenalty : MOVE.climbJumpPenalty;
    // it is a jump: fatigue on, lurch window open, coyote time spent
    this.launch(now, 0);
    // The vertical part. Green zone: wallbounceVyBottom at the bottom of the zone down to wallbounceVyTop at its top.
    // Mini: the climb jump. Neutral: none, only what you were already doing.
    let up = 0;
    if (zone === "mini") up = jumpVelocityFor(MOVE.climbJumpHeight);
    else if (zone === "green") {
      const t = Math.max(0, Math.min(1, (h - MOVE.climbMiniZone) / (MOVE.climbGreenZoneTop - MOVE.climbMiniZone)));
      up = MOVE.wallbounceVyBottom + (MOVE.wallbounceVyTop - MOVE.wallbounceVyBottom) * t;
    }
    this.vel.y = up > 0 ? Math.max(vy, up) : vy;
    if (zone === "green") this.tech("WALLBOUNCE", `${Math.round(this.vel.length() / HU)} hu/s, from ${Math.round(hHu)} hu up${into > 0.5 ? " (wallskip: forward held, no distance)" : ""}`);
    else if (zone === "mini") this.tech(kick ? "CROUCH KICK" : "MINI-BOUNCE", `${Math.round(this.vel.length() / HU)} hu/s, small penalty`);
    else this.tech("WALL PUSH", `too high: ${Math.round(hHu)} hu up, the green zone is 19 to 47. Drop below your apex first`, false);
  }

  // ---------- mantle ----------

  /**
   * Look for a ledge ahead: its top above the step height but within mantleHeight, room to stand, and the movement
   * input pointing at it within 50 degrees either side.
   */
  private tryMantle(now: number, wx: number, wz: number, wl: number): boolean {
    if (this.mantle || this.sliding || wl === 0) return false;
    const { fx, fz } = this.look();
    if (wx * fx + wz * fz < MOVE.mantleInputDot) return false;
    const r = MOVE.radius;
    const feet = this.pos.y;
    const px = this.pos.x + fx * (r + 0.35);
    const pz = this.pos.z + fz * (r + 0.35);
    let ledge = -Infinity;
    for (const s of this.overlapping(px, pz, r * 0.6)) {
      if (s.top > feet + MOVE.stepHeight && s.top <= feet + MOVE.mantleHeight && s.top > ledge) ledge = s.top;
    }
    if (ledge === -Infinity) return false;
    for (const s of this.overlapping(px, pz, r * 0.6)) {
      if (s.top > ledge + 1e-4 && s.base < ledge + MOVE.crouchHeight) return false;
    }
    // Nothing over the head on the way up: a mantle runs with collision off and any slab counts as a ledge, so crouch,
    // jump and forward went up through the ceiling onto the floor above, 124 of 164 tries on the city tower's floors.
    const head = feet + this.height;
    for (const s of this.overlapping(this.pos.x, this.pos.z, r * 0.9)) {
      if (s.base >= head - 1e-4 && s.base < ledge + MOVE.crouchHeight) return false;
    }
    const rise = ledge - feet;
    const duration =
      rise > MOVE.mantleHeight * 0.75 ? MOVE.mantleDurationHigh : rise > MOVE.mantleHeight * 0.5 ? MOVE.mantleDurationAbove : rise > MOVE.mantleHeight * 0.25 ? MOVE.mantleDurationLevel : MOVE.mantleDurationBelow;
    // the landing spot must be supported and clear, since a mantle runs with collision off
    const toX = this.pos.x + fx * (r + 0.55);
    const toZ = this.pos.z + fz * (r + 0.55);
    let supported = false;
    // (0.9 of the body: it can end 4 cm inside a wall, which the push-out takes straight back, and the full width would
    // shut every window a body just fits through)
    for (const s of this.overlapping(toX, toZ, r * 0.9)) {
      if (Math.abs(s.top - ledge) < 0.02) supported = true;
      if (s.top > ledge + 1e-4 && s.base < ledge + MOVE.standHeight) return false;
    }
    if (!supported) return false;
    // (nor over the edge of the play area, with the body's width: it ended there and the next frame snapped you back)
    const b = this.bounds;
    if (toX < b.minX + r || toX > b.maxX - r || toZ < b.minZ + r || toZ > b.maxZ - r) return false;
    this.wallRun = null;
    this.mantle = {
      fromX: this.pos.x,
      fromY: feet,
      fromZ: this.pos.z,
      toX,
      toY: ledge,
      toZ,
      started: now,
      duration,
      sprint: this.sprinting || this.hSpeed() > MOVE.speed * 1.02,
      dirX: fx,
      dirZ: fz,
      entry: this.hSpeed(),
    };
    this.vel.set(0, 0, 0);
    this.endSlide();
    return true;
  }

  private stepMantle(now: number): void {
    const mt = this.mantle!;
    const t = Math.min(1, (now - mt.started) / mt.duration);
    // Absolute interpolation from the START pose, so the result does not depend on frame rate.
    //
    // Both parts are eased rather than linear. A linear ramp starts and stops with a corner in it: the climb began at
    // full speed and stopped dead at t = 0.65, and the reach forward began dead at t = 0.35, so one mantle carried three
    // jolts you could see in the camera. Smoothstep has zero slope at both ends, which is the whole of the difference
    // between a mantle that glides and one that snaps.
    const ease = (x: number): number => x * x * (3 - 2 * x);
    const up = ease(Math.min(1, t / 0.65));
    const fwd = ease(Math.max(0, Math.min(1, (t - 0.35) / 0.65)));
    this.pos.y = mt.fromY + (mt.toY - mt.fromY) * up;
    this.pos.x = mt.fromX + (mt.toX - mt.fromX) * fwd;
    this.pos.z = mt.fromZ + (mt.toZ - mt.fromZ) * fwd;
    if (t >= 1) this.finishMantle(now);
  }

  private finishMantle(now: number): void {
    this.stepSmooth = 0;
    const mt = this.mantle!;
    this.pos.set(mt.toX, mt.toY, mt.toZ);
    // Some of the speed you arrived with comes out on top, along the way you were facing. It used to be none: you
    // reached the ledge standing still and built it again, which made a run of ledges read as a series of climbs rather
    // than one movement. Capped at a sprint, so a slide into a ledge does not throw you off the far side of it.
    const carry = Math.min(mt.entry, MOVE.sprintSpeed) * MOVE.mantleCarry;
    this.vel.set(mt.dirX * carry, 0, mt.dirZ * carry);
    this.mantle = null;
    // a glide that ends on a ledge is a landing
    this.gliding = false;
    // a jump pressed in this mantle's window must not count for the next one
    this.sgJumpFrame = -10;
    this.onGround = true;
    this.lastGroundAt = now;
    this.landedAt = now;
    this.climbBaseline = this.pos.y;
    // mantling turns jump fatigue off, and gives back every mid-air rope grab
    this.fatigueOn = false;
    this.zipAirUses = 0;
  }

  /**
   * Superglide: jump, then crouch exactly one frame later, in the last superglideWindow of a mantle (superglideWalkWindow
   * out of a walk). You get a slide boost and a jump at once, in the air, where no ground friction takes it back.
   */
  private checkSuperglide(now: number, jumpPressed: boolean, crouchPressed: boolean, jumpHeld = false): void {
    const mt = this.mantle!;
    const remaining = mt.started + mt.duration - now;
    const window = mt.sprint ? MOVE.superglideWindow : MOVE.superglideWalkWindow;
    // the mantle boost: holding jump into the end of the mantle is the input, and the frame it fires on is the one the
    // window opens
    const boosted = this.mantleBoost && (jumpHeld || jumpPressed) && remaining <= window;
    if (boosted || (crouchPressed && this.sgJumpFrame === this.frame - 1 && remaining <= window + this.lastDt)) {
      const base = mt.sprint ? MOVE.sprintSpeed : MOVE.speed;
      const speed = Math.min(base + MOVE.slideSpeedBoost, MOVE.slideSpeedBoostCap);
      this.sgJumpFrame = -10;
      this.finishMantle(now);
      this.vel.set(mt.dirX * speed, 0, mt.dirZ * speed);
      this.launch(now, MOVE.superglideHeight);
      this.superglidedAt = now;
      this.tech("SUPERGLIDE", `${Math.round(speed / HU)} hu/s${boosted ? " (mantle boost)" : ""}`);
      return;
    }
    // the misses, each with what to change
    if (crouchPressed && jumpPressed) {
      this.tech("SUPERGLIDE MISS", "jump and crouch on the same frame: crouch one frame later", false);
      this.sgJumpFrame = -10;
      return;
    }
    if (crouchPressed && this.sgJumpFrame >= 0) {
      const late = this.frame - this.sgJumpFrame;
      this.tech("SUPERGLIDE MISS", `crouch ${late} frames after jump (needs exactly 1)`, false);
      this.sgJumpFrame = -10;
      return;
    }
    if (crouchPressed && remaining <= MOVE.superglideWindow + this.lastDt) {
      this.tech("SUPERGLIDE MISS", "crouch came before jump: jump first, crouch a frame later", false);
      return;
    }
    if (jumpPressed) {
      if (remaining <= window) this.sgJumpFrame = this.frame;
      else if (!mt.sprint && remaining <= MOVE.superglideWindow) this.tech("SUPERGLIDE MISS", "not sprinting into the mantle: the window is 0.01 s", false);
      else this.tech("SUPERGLIDE MISS", `jump early: ${remaining.toFixed(2)} s of mantle left (window ${window.toFixed(2)})`, false);
    }
  }

  // ---------- zip line ----------

  /**
   * The zip line you would grab if you pressed interact now, or null. It has to be within reach of your hands and in
   * view: within 35 degrees of where you face on the ground, 90 in the air, or anywhere in the air if you look steeply
   * up or down (though not down while jump fatigue is on). Not within useZiplineCooldown of leaving one, and not a
   * fourth time in the air.
   */
  private findZip(): ZipTarget | null {
    if (ZIPLINES.length === 0) return null;
    if (this.mantle) return null;
    if (this.lastNow - this.zipExitAt < MOVE.useZiplineCooldown) return null;
    if (!this.onGround && this.zipAirUses >= MOVE.ziplineMaxAirInteracts) return null;
    const hx = this.pos.x;
    const hy = this.pos.y + MOVE.ziplineHang;
    const hz = this.pos.z;
    const { fx, fz } = this.look();
    const lookLimit = Math.cos((this.onGround ? MOVE.ziplineGroundLookDeg : MOVE.ziplineAirLookDeg) * DEG);
    const steepLook = !this.onGround && (this.pitch >= MOVE.ziplineAirPitchDeg || (this.pitch <= -MOVE.ziplineAirPitchDeg && !this.fatigueOn));
    let best: ZipTarget | null = null;
    let bestD = Infinity;
    for (const line of ZIPLINES) {
      const abx = line.b.x - line.a.x;
      const aby = line.b.y - line.a.y;
      const abz = line.b.z - line.a.z;
      const len2 = abx * abx + aby * aby + abz * abz;
      const t = Math.max(0, Math.min(1, ((hx - line.a.x) * abx + (hy - line.a.y) * aby + (hz - line.a.z) * abz) / len2));
      const px = line.a.x + abx * t;
      const py = line.a.y + aby * t;
      const pz = line.a.z + abz * t;
      const d = Math.hypot(px - hx, py - hy, pz - hz);
      if (d > MOVE.ziplineReach || d >= bestD) continue;
      // Right under or beside it, where no direction is "toward" it, any facing will do.
      const tx = px - this.pos.x;
      const tz = pz - this.pos.z;
      const hd = Math.hypot(tx, tz);
      if (hd > 0.45 && (fx * tx + fz * tz) / hd < lookLimit && !steepLook) continue;
      best = { line, s: t * Math.sqrt(len2) };
      bestD = d;
    }
    return best;
  }

  /** the feet hanging from the rope at s metres from a */
  private hangAt(z: ZipRide, s: number, out: THREE.Vector3): THREE.Vector3 {
    const a = z.line.a;
    return out.set(a.x + z.dx * s, a.y + z.dy * s - MOVE.ziplineHang, a.z + z.dz * s);
  }

  /**
   * Grab the zip line. You ride it the way you are looking, except near a pole, where it takes you away from the pole.
   * Momentum already going along it is kept up to its top speed. You are pulled onto the rope over a moment.
   */
  private mountZip(now: number, target: ZipTarget): void {
    const { line, s } = target;
    // a rope gives the double jump back, as the ground and a wall do, and a wall run ends on it
    this.airJumpLeft = true;
    this.wallRun = null;
    this.gliding = false;
    const abx = line.b.x - line.a.x;
    const aby = line.b.y - line.a.y;
    const abz = line.b.z - line.a.z;
    const len = Math.hypot(abx, aby, abz);
    const dx = abx / len;
    const dy = aby / len;
    const dz = abz / len;
    const slopeDeg = Math.asin(Math.min(1, Math.abs(dy))) / DEG;
    const steep = slopeDeg > MOVE.ziplineSteepDeg;
    // the near-vertical ropes have their own, lower top speed
    const max = slopeDeg > 75 ? MOVE.ziplineVerticalSpeed : MOVE.ziplineSpeed;

    const cp = Math.cos(this.pitch * DEG);
    const { fx, fz } = this.look();
    const lookAlong = fx * cp * dx + Math.sin(this.pitch * DEG) * dy + fz * cp * dz;
    let sign: 1 | -1 = lookAlong >= 0 ? 1 : -1;
    if (s < MOVE.ziplinePoleZone) sign = 1;
    else if (s > len - MOVE.ziplinePoleZone) sign = -1;

    const along = (this.vel.x * dx + this.vel.y * dy + this.vel.z * dz) * sign;
    const ride: ZipRide = { line, len, dx, dy, dz, s, sign, speed: Math.max(0, Math.min(max, along)), max, steep, mountedAt: now, offX: 0, offY: 0, offZ: 0, pullTime: 0, climbReset: false };
    const hang = this.hangAt(ride, s, new THREE.Vector3());
    ride.offX = this.pos.x - hang.x;
    ride.offY = this.pos.y - hang.y;
    ride.offZ = this.pos.z - hang.z;
    ride.pullTime = MOVE.ziplinePullTime * Math.min(1, Math.hypot(ride.offX, ride.offY, ride.offZ) / MOVE.ziplineReach);

    if (!this.onGround) this.zipAirUses++;
    this.zip = ride;
    this.onGround = false;
    this.climbing = false;
    this.climbNormal = null;
    this.endSlide();
    this.crouched = false;
    this.sprinting = false;
    this.zipPrompt = false;
    this.vel.set(dx * sign * ride.speed, dy * sign * ride.speed, dz * sign * ride.speed);
  }

  private stepZip(now: number, dt: number, input: MoveInput, jumpPressed: boolean, crouchPressed: boolean): void {
    const z = this.zip!;
    const since = now - z.mountedAt;
    // Riding mountZiplineTime resets the climb space, so you can climb or wallbounce straight out of a ride.
    if (!z.climbReset && since >= MOVE.mountZiplineTime) {
      z.climbReset = true;
      this.climbBaseline = this.pos.y;
      this.lastAttachY = Infinity;
      this.lastAttachNormal = null;
    }

    let fwd = 0;
    let side = 0;
    if (input.held("forward")) fwd += 1;
    if (input.held("back")) fwd -= 1;
    if (input.held("right")) side += 1;
    if (input.held("left")) side -= 1;
    const { fx, fz } = this.look();
    let wx = fx * fwd - fz * side;
    let wz = fz * fwd + fx * side;
    const wl = Math.hypot(wx, wz);
    if (wl > 0) {
      wx /= wl;
      wz /= wl;
    } else {
      wx = fx;
      wz = fz;
    }

    if (jumpPressed) {
      this.zipJump(z, wx, wz);
      return;
    }
    if (crouchPressed) {
      this.zipCrouch(z, fx, fz);
      return;
    }

    const accel = since < MOVE.mountZiplineTime ? MOVE.ziplineJumpOnAcceleration : MOVE.ziplineAcceleration;
    z.speed = Math.min(z.max, z.speed + accel * dt);
    z.s += z.sign * z.speed * dt;
    const atEnd = z.s <= 0 || z.s >= z.len;
    z.s = Math.max(0, Math.min(z.len, z.s));

    const prevX = this.pos.x;
    const prevY = this.pos.y;
    const prevZ = this.pos.z;
    this.hangAt(z, z.s, this.pos);
    const pull = z.pullTime > 0 ? Math.max(0, 1 - since / z.pullTime) : 0;
    if (pull > 0) {
      const k = pull * pull;
      this.pos.x += z.offX * k;
      this.pos.y += z.offY * k;
      this.pos.z += z.offZ * k;
    }
    this.vel.set(z.dx * z.sign * z.speed, z.dy * z.sign * z.speed, z.dz * z.sign * z.speed);

    // Hitting geometry throws you off. How much speed a graze keeps is not published; half is ours.
    if (pull === 0) {
      for (const s of this.overlapping(this.pos.x, this.pos.z, MOVE.radius)) {
        if (!this.blocks(s, this.pos.y, MOVE.standHeight)) continue;
        this.pos.set(prevX, prevY, prevZ);
        this.vel.multiplyScalar(0.5);
        this.leaveZip(now);
        return;
      }
    }

    if (atEnd) this.zipEnd(now, z, fx, fz);
  }

  /** leave the rope, whichever way; starts the re-grab cooldown and the regen clock */
  private leaveZip(now: number): void {
    this.zip = null;
    this.zipExitAt = now;
    this.zipRegenAt = now;
    this.onGround = false;
    this.noWallUntil = now + EXTRA.wallRun.offFor;
  }

  private capHorizontal(max: number): void {
    const h = this.hSpeed();
    if (h > max) {
      this.vel.x *= max / h;
      this.vel.z *= max / h;
    }
  }

  /**
   * Zip jump: off with slight forward and upward momentum. Steeper than ziplineSteepDeg you go whichever way you steer
   * (or look); shallower, along the rope. It is not a jump: no jump fatigue, and no lurch window.
   */
  private zipJump(z: ZipRide, wx: number, wz: number): void {
    const damp = MOVE.ziplineJumpOffDampScale;
    const vy = this.vel.y * damp;
    const pop = jumpVelocityFor(MOVE.ziplineJumpPop);
    if (z.steep) {
      this.vel.x = wx * MOVE.ziplineJumpOffSpeed;
      this.vel.z = wz * MOVE.ziplineJumpOffSpeed;
      this.vel.y = Math.max(vy, pop);
    } else {
      this.vel.x *= damp;
      this.vel.z *= damp;
      this.vel.y = Math.max(vy, 0) + pop;
    }
    this.capHorizontal(MOVE.ziplineExitManualMax);
    this.vel.y = Math.min(this.vel.y, MOVE.ziplineExitManualMax);
    this.leaveZip(this.lastNow);
    this.tech("ZIP JUMP", `${Math.round(this.hSpeed() / HU)} hu/s`);
  }

  /** Zip crouch: drop off with the rope's forward momentum and no pop. */
  private zipCrouch(z: ZipRide, fx: number, fz: number): void {
    if (z.steep) {
      this.vel.x = fx * MOVE.ziplineSteepExitPush;
      this.vel.z = fz * MOVE.ziplineSteepExitPush;
    }
    this.capHorizontal(MOVE.ziplineExitManualMax);
    this.vel.y = Math.max(-MOVE.ziplineExitManualMax, Math.min(this.vel.y, MOVE.ziplineExitManualMax));
    this.leaveZip(this.lastNow);
    this.tech("ZIP CROUCH", `${Math.round(this.hSpeed() / HU)} hu/s`);
  }

  /** The end of the rope throws you off at up to ziplineExitEndMax. At the top of a steep rope it puts you onto the floor you rode up to. */
  private zipEnd(now: number, z: ZipRide, fx: number, fz: number): void {
    if (z.steep && z.dy * z.sign > 0) {
      const { x, z: toZ } = this.floorAhead(fx, fz);
      this.vel.set(x * MOVE.ziplineSteepExitPush, jumpVelocityFor(MOVE.ziplineJumpPop), toZ * MOVE.ziplineSteepExitPush);
    } else {
      const v = this.vel.length();
      if (v > MOVE.ziplineExitEndMax) this.vel.multiplyScalar(MOVE.ziplineExitEndMax / v);
    }
    this.leaveZip(now);
  }

  /**
   * The way off the top of a rope: the way you look if there is floor there, else the nearest way round it that has
   * some. The look alone put 10 of 16 rides up a glass lift off the far side, 27 m down to the street.
   */
  private floorAhead(fx: number, fz: number): { x: number; z: number } {
    const feet = this.pos.y;
    const R = EXTRA.zipTop;
    for (let i = 0; i < 8; i++) {
      const a = ((i + 1) >> 1) * (i % 2 ? 1 : -1) * (Math.PI / 4);
      const x = fx * Math.cos(a) - fz * Math.sin(a);
      const z = fx * Math.sin(a) + fz * Math.cos(a);
      if (this.groundUnder(this.pos.x + x * R.reach, this.pos.z + z * R.reach, MOVE.radius, feet + R.over) >= feet - R.under) return { x, z };
    }
    return { x: fx, z: fz };
  }

  // ---------- ground, slide, air ----------

  /**
   * Ground movement. Three acceleration bands by speed going forward, a hard deceleration for everything else. The
   * bands depend on speed, not stance, so crouch-walking accelerates exactly like running and only tops out lower. A
   * counter-strafe uses the deceleration rate, which is why it stops in a fifth of a second rather than grinding
   * through the slow sprint band.
   */
  private groundMove(now: number, dt: number, wx: number, wz: number, wl: number): void {
    const target = this.crouched ? MOVE.crouchSpeed : this.sprinting ? MOVE.sprintSpeed : MOVE.speed;
    // Fall stun slows acceleration while it lasts. How much is not published; fallstunAccelScale is ours.
    const stun = now < this.stunUntil ? 1 - this.stunStrength * (1 - MOVE.fallstunAccelScale) : 1;

    const h = this.hSpeed();
    if (wl === 0) {
      const drop = MOVE.deceleration * dt;
      const k = h > drop ? (h - drop) / h : 0;
      this.vel.x *= k;
      this.vel.z *= k;
      return;
    }

    const along = this.vel.x * wx + this.vel.z * wz;
    const perpX = this.vel.x - wx * along;
    const perpZ = this.vel.z - wz * along;
    const perp = Math.hypot(perpX, perpZ);
    // Changing direction brakes AND drives at once, as in every Source-family engine: friction on the old motion plus
    // acceleration toward the new. Braking alone made a strafe reversal a visible stall before the new way took over.
    const turnRate = MOVE.deceleration + MOVE.lowAcceleration;
    const perpDrop = turnRate * dt;
    const perpK = perp > perpDrop ? (perp - perpDrop) / perp : 0;

    let nextAlong: number;
    if (along < target) {
      // The bands, by SPEED: lowAcceleration below lowSpeed, then acceleration up to sprintBandStart, then the slow
      // sprint tail.
      //
      // Integrated THROUGH the band edges inside the frame. Choosing one band per frame let a frame that started just
      // under an edge run the fast band well past it: up to 42 hu/s of overshoot at 60 fps, so movement felt quicker at
      // low frame rates than high ones.
      let v = along;
      let rem = dt;
      if (v < 0) {
        const tn = -v / turnRate;
        if (tn >= rem) {
          v += turnRate * rem;
          rem = 0;
        } else {
          v = 0;
          rem -= tn;
        }
      }
      while (rem > 1e-9 && v < target) {
        const low = MOVE.lowSpeed;
        const band = MOVE.sprintBandStart;
        const accel = v < low ? MOVE.lowAcceleration : v < band ? MOVE.acceleration : MOVE.sprintAcceleration;
        const top = v < low ? low : v < band ? band : Infinity;
        const rate = accel * stun * MOVE.accelScale;
        const edge = Math.min(target, top);
        const tn = (edge - v) / rate;
        if (tn >= rem) {
          v += rate * rem;
          rem = 0;
        } else {
          v = edge;
          rem -= tn;
        }
      }
      nextAlong = Math.min(target, v);
    } else {
      nextAlong = Math.max(target, along - MOVE.deceleration * dt);
    }

    this.vel.x = wx * nextAlong + perpX * perpK;
    this.vel.z = wz * nextAlong + perpZ * perpK;
  }

  /**
   * Slide: gentle friction, a little steering, pushing against it stops it fast, and gravity along the slope in BOTH
   * directions: downhill reduces the decay and can reverse it, uphill adds to it.
   */
  private slideMove(dt: number, wx: number, wz: number, wl: number): void {
    const h = this.hSpeed();
    if (h < 1e-6) {
      this.endSlide();
      return;
    }
    // Fitted to two measured slide timings (movement.json `_slide`), and taken as the closed form of that decay rather
    // than one Euler step of it, so a slide is the same slide at 30 frames a second as at 144. Pushing against it is a
    // flat rate, where one step and the closed form are the same thing.
    let stopping = false;
    if (wl > 0) {
      const dot = (this.vel.x / h) * wx + (this.vel.z / h) * wz;
      if (dot < -0.3) stopping = true;
    }
    const next = stopping ? Math.max(0, h - MOVE.slideWantToStopDecel * dt) : slideDecay(h, dt);
    const k = next / h;
    this.vel.x *= k;
    this.vel.z *= k;
    if (wl > 0) {
      // The wish's push, along the line you are travelling only: pushing forward in a slide keeps your speed up, and
      // the turning is the steer's job below. Both at once turned a slide at twice the rate the steer is capped at,
      // which made the cap a number that meant nothing.
      const sp0 = Math.hypot(this.vel.x, this.vel.z);
      if (sp0 > 1e-4) {
        const along = (this.vel.x / sp0) * wx + (this.vel.z / sp0) * wz;
        this.vel.x += (this.vel.x / sp0) * along * MOVE.slideAccel * dt;
        this.vel.z += (this.vel.z / sp0) * along * MOVE.slideAccel * dt;
      }
      // And a steer: the speed you have, turned toward the way you are asking, at up to slideTurn a second.
      // Acceleration along the wish on its own is a drift over the length of a slide rather than a turn, so a slide
      // held its line and corners were taken by ending it. Turning the vector keeps the speed, which is what carving is.
      const sp = Math.hypot(this.vel.x, this.vel.z);
      if (sp > 1e-4) {
        const cur = Math.atan2(this.vel.z, this.vel.x);
        const want = Math.atan2(wz, wx);
        let d = want - cur;
        while (d > Math.PI) d -= Math.PI * 2;
        while (d < -Math.PI) d += Math.PI * 2;
        const most = MOVE.slideTurn * dt;
        const turn = Math.max(-most, Math.min(most, d));
        const a = cur + turn;
        this.vel.x = Math.cos(a) * sp;
        this.vel.z = Math.sin(a) * sp;
      }
    }
    // g sin(theta), where sin(theta) is the rate of height change over the speed. descentRate is positive going down
    // and negative going up.
    if (Math.abs(this.descentRate) > 1e-4) {
      const speedNow = Math.max(this.hSpeed(), 1e-3);
      const gain = MOVE.gravity * (this.descentRate / speedNow) * MOVE.slideSlopeAccelScale * dt;
      const after = Math.max(0, Math.min(this.hSpeed() + gain, MOVE.slideSlopeMaxSpeed));
      const kk = after / speedNow;
      this.vel.x *= kk;
      this.vel.z *= kk;
    }
    if (this.hSpeed() < MOVE.slideStopSpeed) this.endSlide();
  }

  /** Quake air acceleration: only add what is missing up to airSpeed */
  private airMove(dt: number, wx: number, wz: number, wl: number): void {
    if (wl === 0) return;
    const current = this.vel.x * wx + this.vel.z * wz;
    const add = MOVE.airSpeed - current;
    if (add <= 0) return;
    const accel = Math.min(add, MOVE.airAcceleration * dt);
    this.vel.x += wx * accel;
    this.vel.z += wz * accel;
  }

  // ---------- integration ----------

  /** move, resolving per axis so sliding along a wall works, then land */
  private integrate(dt: number, now: number, vyStart: number): void {
    const r = MOVE.radius;
    const feet = this.pos.y;
    const bodyH = this.crouched || this.sliding ? MOVE.crouchHeight : MOVE.standHeight;
    this.pushOut(feet, bodyH);
    // What it is still in, with no free spot near enough to find, it walks out of: the moves below pushed out by a
    // box's middle, and from inside one that was a throw of up to 44 m.
    const stuckIn = new Set(this.overlapping(this.pos.x, this.pos.z, r).filter((s) => this.blocks(s, feet, bodyH)));
    // On the ground, the feet climb with the legs: each leg after the first is tested from the floor the last one
    // reached, a step up at most. Tested all from the frame's first feet, one 0.1 s frame at a sprint met a flight's
    // third tread as a wall, and at a steady 15 fps every frame did. One leg, the common frame, is as it was.
    let legFeet = feet;
    const climb = (x: number, z: number) => {
      if (!this.onGround) return;
      const g = this.groundUnder(x, z, r, legFeet + MOVE.stepHeight);
      if (g > legFeet + 1e-4 && !this.overlapping(x, z, r).some((s) => this.blocks(s, g, bodyH))) legFeet = g;
    };

    // X. Push out to the face we came from, chosen by the PREVIOUS position. A move longer than the body's radius is
    // tested along its way, a radius at a time: tested only where it ended, one 0.1 s frame at a sprint (a hitch)
    // carried the body through a wall 0.25 m thick, and a grapple's pull through one at a steady 20 fps.
    const fromX = this.pos.x;
    const nx = fromX + this.vel.x * dt;
    const legsX = Math.max(1, Math.ceil(Math.abs(nx - fromX) / r));
    let hitX = false;
    for (let k = 1; k <= legsX && !hitX; k++) {
      const tx = fromX + ((nx - fromX) * k) / legsX;
      if (k > 1) climb(fromX + ((nx - fromX) * (k - 1)) / legsX, this.pos.z);
      for (const s of this.overlapping(tx, this.pos.z, r)) {
        if (!this.blocks(s, legFeet, bodyH)) continue;
        if (stuckIn.has(s)) continue;
        const mid = (s.minX + s.maxX) / 2;
        const face = fromX <= mid ? s.minX - r : s.maxX + r;
        if (!hitX || Math.abs(face - fromX) < Math.abs(this.pos.x - fromX)) this.pos.x = face;
        hitX = true;
        this.vel.x = 0;
      }
      // (and the edge of a sunken floor is a wall to who stands on the street beside it)
      if (!hitX && floorAt(tx, this.pos.z) > legFeet + MOVE.stepHeight) {
        hitX = true;
        this.vel.x = 0;
      }
    }
    if (!hitX) this.pos.x = nx;

    // Z, along its way too
    const fromZ = this.pos.z;
    const nz = fromZ + this.vel.z * dt;
    const legsZ = Math.max(1, Math.ceil(Math.abs(nz - fromZ) / r));
    let hitZ = false;
    for (let k = 1; k <= legsZ && !hitZ; k++) {
      const tz = fromZ + ((nz - fromZ) * k) / legsZ;
      if (k > 1) climb(this.pos.x, fromZ + ((nz - fromZ) * (k - 1)) / legsZ);
      // (the nearest face of all it meets: a long frame's leg stopped at the first box in the list, 0.25 m inside a
      // nearer wall slice when the far one came first)
      for (const s of this.overlapping(this.pos.x, tz, r)) {
        if (!this.blocks(s, legFeet, bodyH)) continue;
        if (stuckIn.has(s)) continue;
        const mid = (s.minZ + s.maxZ) / 2;
        const face = fromZ <= mid ? s.minZ - r : s.maxZ + r;
        if (!hitZ || Math.abs(face - fromZ) < Math.abs(this.pos.z - fromZ)) this.pos.z = face;
        hitZ = true;
        this.vel.z = 0;
      }
      if (!hitZ && floorAt(this.pos.x, tz) > legFeet + MOVE.stepHeight) {
        hitZ = true;
        this.vel.z = 0;
      }
    }
    if (!hitZ) this.pos.z = nz;

    // In the air the step allowance in blocks() let the body INTO a solid: a top within stepHeight of the feet is not
    // a wall, but the air landing below only takes tops at or below the feet, so it was not a floor either. A jump at
    // a 1.1 m wall went into it and out the far side. So in the air the body goes up onto such a top when there is room
    // over it (the stepped ramps rely on that), and back out the way it came when there is not.
    // (and the landing below takes the floor the legs climbed to)
    let feetY = legFeet;
    let vy0 = vyStart;
    if (!this.onGround) {
      const here = this.overlapping(this.pos.x, this.pos.z, r);
      let lift = feet;
      for (const s of here) {
        if (s.top > feet + 1e-4 && s.base < feet + bodyH - 1e-4 && !this.blocks(s, feet, bodyH)) lift = Math.max(lift, s.top);
      }
      if (lift > feet) {
        const room = !here.some((s) => s.top > lift + 1e-4 && s.base < lift + bodyH - 1e-4);
        if (room) {
          // the lift is paid for out of the rise still to come, so a jump's apex is never raised by it: rising at v from
          // `feet` peaks at feet + v^2/2g, and from the top it keeps only what is left of that
          if (vyStart > 0) {
            const apex = feet + (vyStart * vyStart) / (2 * MOVE.gravity);
            this.vel.y = apex > lift ? Math.sqrt(2 * MOVE.gravity * (apex - lift)) : 0;
          }
          // the rest of this frame moves from the top at that speed
          vy0 = this.vel.y;
          this.pos.y = lift;
          feetY = lift;
        } else {
          this.pos.x = fromX;
          this.pos.z = fromZ;
          this.vel.x = 0;
          this.vel.z = 0;
        }
      }
    }

    // Y
    const wasAir = !this.onGround;
    const wasOnGround = this.onGround;
    this.pos.y += 0.5 * (vy0 + this.vel.y) * dt;
    // Ceilings: anything whose underside is above the feet stops the head. Without this, a jump under an overhang put
    // the body inside it, and the horizontal push-out then threw the player clean out of the side.
    for (const s of this.overlapping(this.pos.x, this.pos.z, r)) {
      // (going up only: it held a falling body with its head in a box in the air, its fall building all the while)
      if (this.pos.y > feetY && s.base > feetY + MOVE.stepHeight && s.base < this.pos.y + bodyH) {
        this.pos.y = Math.max(feetY, s.base - bodyH);
        if (this.vel.y > 0) this.vel.y = 0;
      }
    }
    const ceiling = this.onGround ? feetY + MOVE.stepHeight : feetY;
    let ground = this.groundUnder(this.pos.x, this.pos.z, r, Math.max(ceiling, this.pos.y));
    // A step up into a space too low to stand in is a wall, not a step: stepping up put the head inside the box over
    // it, and the next frame's push-out threw you sideways, up to half that box's width (10 m seen; about 373 places in
    // the city, most on the tower's upper floors). Each axis that carried you onto it goes back, so a step brushed at an
    // angle is slid along.
    if (!wasAir && ground > this.pos.y + 1e-4) {
      const top = Math.max(ceiling, this.pos.y);
      const low = (x: number, z: number): boolean => {
        const g = this.groundUnder(x, z, r, top);
        return g > this.pos.y + 1e-4 && this.overlapping(x, z, r).some((s) => s.base > g + 1e-4 && s.base < g + bodyH - 1e-4);
      };
      if (low(this.pos.x, this.pos.z)) {
        if (!low(fromX, this.pos.z)) {
          this.pos.x = fromX;
          this.vel.x = 0;
        } else if (!low(this.pos.x, fromZ)) {
          this.pos.z = fromZ;
          this.vel.z = 0;
        } else {
          this.pos.x = fromX;
          this.pos.z = fromZ;
          this.vel.x = 0;
          this.vel.z = 0;
        }
        ground = this.groundUnder(this.pos.x, this.pos.z, r, top);
      }
    }
    if (this.pos.y <= ground + 1e-4) {
      // a step UP while already on the ground is a step, not a landing: the view keeps its height for a moment and
      // catches up
      if (!wasAir && ground > this.pos.y) this.stepped(ground - this.pos.y);
      this.pos.y = ground;
      const impact = Math.max(0, -this.vel.y);
      if (this.vel.y < 0) this.vel.y = 0;
      if (wasAir) this.land(now, impact);
      this.onGround = true;
      this.lastGroundAt = now;
      // the ground gives the double jump back, as a wall and a rope do
      this.airJumpLeft = true;
      this.wallRun = null;
    } else if (wasOnGround && this.vel.y <= 0 && this.pos.y - ground <= MOVE.stepHeight) {
      // Step down, so a staircase or a ramp does not make you briefly airborne.
      this.stepped(ground - this.pos.y);
      this.pos.y = ground;
      this.vel.y = 0;
      this.onGround = true;
      this.lastGroundAt = now;
    } else {
      // Leaving the ground without a jump (walking off a ledge) turns jump fatigue off.
      if (wasOnGround) this.fatigueOn = false;
      this.onGround = false;
    }

    // The climb space sits at your feet while you are on the ground, and follows you down if you drop below it.
    if (this.onGround) {
      this.climbBaseline = this.pos.y;
      this.lastAttachY = Infinity;
      this.lastAttachNormal = null;
      // touching the ground gives back every mid-air rope grab
      this.zipAirUses = 0;
    } else if (this.pos.y < this.climbBaseline) {
      this.climbBaseline = this.pos.y;
    }

    // the area's bounds
    const b = this.bounds;
    this.pos.x = Math.max(b.minX + r, Math.min(b.maxX - r, this.pos.x));
    this.pos.z = Math.max(b.minZ + r, Math.min(b.maxZ - r, this.pos.z));
  }

  /** landing: the fatigue timer, fall stun, a slide on landing, the camera dip */
  private land(now: number, impact: number): void {
    this.landedAt = now;
    {
      const { fx, fz } = this.look();
      // the sideways part of the landing, to the right of where you are facing
      this.landSide = this.vel.x * -fz + this.vel.z * fx;
      this.landAt = now;
    }
    if (this.climbing) {
      this.climbing = false;
      this.climbNormal = null;
    }
    this.landingSpeed = impact;
    if (this.gliding) {
      // the end of a glide: on your feet, no stun, no slide, a small dip
      this.gliding = false;
      this.vel.x = 0;
      this.vel.z = 0;
      this.viewDip -= MOVE.landDipMetres;
      return;
    }

    // Fall stun: none below fallstunMinSpeed, a full fallstunMaxDuration and all horizontal speed lost at
    // fallstunMaxSpeed, quadratic between.
    if (impact > MOVE.fallstunMinSpeed) {
      const x = Math.min(1, (impact - MOVE.fallstunMinSpeed) / (MOVE.fallstunMaxSpeed - MOVE.fallstunMinSpeed));
      const s = x * x;
      this.stunStrength = s;
      this.stunUntil = now + s * MOVE.fallstunMaxDuration;
      this.vel.x *= 1 - s;
      this.vel.z *= 1 - s;
    }

    // A slide on landing needs slideRequiredStartSpeedAir across AND slideRequiredFallSpeedAir downward.
    if (this.crouchHeld && this.hSpeed() >= MOVE.slideRequiredStartSpeedAir && impact >= MOVE.slideRequiredFallSpeedAir) {
      this.startSlide(now, this.hSpeed());
    }

    this.viewDip -= MOVE.landDipMetres * Math.min(1, impact / MOVE.landDipMaxSpeed);
  }

  // ---------- view ----------

  private updateView(dt: number): void {
    const targetSlideFov = this.sliding ? MOVE.slideFovScale - 1 : 0;
    this.slideFov += (targetSlideFov - this.slideFov) * Math.min(1, dt / MOVE.slideFovLerpTime);
    // Landing dip: a critically damped spring back to zero, stepped at no more than 1/120 s. In one step per frame it
    // went unstable at frame times over about 0.08 s (under 12 fps, or one long hitch): each frame grew the dip by a
    // quarter and within a second the camera was metres off.
    const w = MOVE.landDipRecover;
    const n = Math.max(1, Math.ceil(dt * 120));
    const h = dt / n;
    for (let i = 0; i < n; i++) {
      this.viewDipVel += (-w * w * this.viewDip - 2 * w * this.viewDipVel) * h;
      this.viewDip += this.viewDipVel * h;
    }
  }

  /**
   * How far the view is behind the feet, metres, after a step up or down.
   *
   * Walking onto a kerb or up a stair moves the feet by up to the step height in a single frame. The camera sat on the
   * feet, so every step was a jolt: a staircase was a stutter per step. The view keeps its old height for a moment and
   * closes the gap, which is most of the difference between this and smooth.
   */
  private stepSmooth = 0;

  /** the feet moved by a step rather than by falling: the view catches up over a moment */
  private stepped(by: number): void {
    if (Math.abs(by) < 1e-5) return;
    this.stepSmooth = Math.max(-MOVE.stepHeight, Math.min(MOVE.stepHeight, this.stepSmooth + by));
  }

  /**
   * The view and the hull move between standing and crouched height at a steady rate that covers the whole distance in
   * crouchVisualTime. An exponential ease used to do this, and it took 300 ms to get 90% of the way down: a slide that
   * had physically started on the first frame looked like it was still thinking about it.
   */
  private updateHeights(dt: number): void {
    // the view closing on the feet after a step, at a steady rate so it takes the same time from any height and never
    // crawls the last centimetre
    if (this.stepSmooth !== 0) {
      const step = (MOVE.stepHeight / MOVE.stepSmoothTime) * dt;
      this.stepSmooth = this.stepSmooth > 0 ? Math.max(0, this.stepSmooth - step) : Math.min(0, this.stepSmooth + step);
    }
    // The hull follows the crouch STATE (instant on a slide, crouchDelay after the press when standing, instant on
    // standing up). The view follows the crouch ANIMATION: a slide drops it at once; a standing crouch lowers it over
    // the crouchDelay the state takes to arrive, so both land together.
    const stateDown = this.crouched || this.sliding;
    const animDown = stateDown || (this.crouchHeld && this.onGround && !this.mantle);
    // A straight ramp on purpose: the crouch's view drop is a MEASURED timing (0.1 s to 0.635 m, checked in
    // tests/ground.test.ts), and easing it would be smoother and wrong. The smoothing this game does is on the parts
    // nobody measured: the mantle's path, the camera's leans.
    const approach = (v: number, target: number, full: number, time: number) => {
      const step = (full / time) * dt;
      return v < target ? Math.min(target, v + step) : Math.max(target, v - step);
    };
    this.height = approach(this.height, stateDown ? MOVE.crouchHeight : MOVE.standHeight, MOVE.standHeight - MOVE.crouchHeight, MOVE.crouchVisualTime);
    const eyeTime = animDown && !this.sliding && !this.crouched ? MOVE.crouchDelay : MOVE.crouchVisualTime;
    this.eye = approach(this.eye, animDown ? MOVE.eyeCrouch : MOVE.eyeStand, MOVE.eyeStand - MOVE.eyeCrouch, eyeTime);
  }

  // Reused every call rather than allocated: these run several times a frame, and garbage made per frame is a
  // collector pause waiting to land on a frame. Callers copy the result straight away.
  private readonly eyeOut = new THREE.Vector3();
  private readonly eulerTmp = new THREE.Euler(0, 0, 0, "YXZ");
  private readonly quatOut = new THREE.Quaternion();

  /** the eye position; the returned vector is reused, so copy it */
  eyePosition(): THREE.Vector3 {
    return this.eyeOut.set(this.pos.x, this.pos.y + this.eye - this.stepSmooth, this.pos.z);
  }

  /** the view rotation, with the camera's own offsets on top; the returned quaternion is reused, so copy it */
  orientation(offPitchUp = 0, offYawLeft = 0): THREE.Quaternion {
    const p = Math.max(-89, Math.min(89, this.pitch + offPitchUp));
    this.eulerTmp.set(p * DEG, (this.yaw + offYawLeft) * DEG, 0, "YXZ");
    return this.quatOut.setFromEuler(this.eulerTmp);
  }
}
