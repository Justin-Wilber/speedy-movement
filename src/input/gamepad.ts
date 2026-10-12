// Controller support, through the browser's Gamepad API.
//
// The layout (gamepad.json): left stick move, right stick look, A jump, B crouch, X interact (a zip line in reach),
// LB the ability, L3 sprint (with auto sprint off), Back the places list, Start the menu, Y restart.
//
// The stick's direction is turned into the four movement actions at a threshold, so every movement rule (the lurch,
// sprint within 45 degrees, air strafing) sees the same inputs a keyboard gives. Look: a radial deadzone, a response
// curve, and yaw and pitch speeds from a look sensitivity of 1 to 8.
import type { Action } from "./input";
import PAD from "../config/gamepad.json";

export interface PadSettings {
  /** 1 to 8: look speed, PAD.yawPerLevel degrees a second of yaw per level at full deflection */
  look: number;
  /** inner deadzone, 0 to 0.3 */
  deadzone: number;
  /** outer deadzone: the last share of the stick's travel counts as full, 0 to 0.3 */
  outerDeadzone: number;
  /** the response curve's power: 1 is linear, higher is finer near the centre */
  exponent: number;
  /** pushing the stick most of the way forward sprints (only read when the sprint mode needs a key at all) */
  autoSprint: boolean;
  invertY: boolean;
  /** the buttons the prompts name: the pad's own (read off its id), or Xbox's or PlayStation's whatever is in hand */
  prompts: "auto" | PadFamily;
}

export type PadFamily = "xbox" | "playstation";

export const PAD_DEFAULTS: PadSettings = {
  look: 4,
  deadzone: PAD.defaults.deadzone,
  outerDeadzone: PAD.defaults.outerDeadzone,
  exponent: PAD.defaults.exponent,
  autoSprint: true,
  invertY: false,
  prompts: "auto",
};

/** a stick's share past its deadzone under which it is resting */
const PAD_REST = 0.02;

/**
 * A stick through its deadzones by its direction, not axis by axis. Per axis, the small axis fell in the deadzone and
 * the aim bent onto the axes: 0.3 at 30 degrees off up looked 4 degrees off up, in the range every small correction is
 * made in, and a full diagonal was 0.74 of full speed.
 */
export function padRadial(s: Pick<PadSettings, "deadzone" | "outerDeadzone">, x: number, y: number): { x: number; y: number } {
  const m = Math.hypot(x, y);
  if (m <= s.deadzone) return { x: 0, y: 0 };
  const out = Math.min(1, (m - s.deadzone) / Math.max(1e-3, 1 - s.deadzone - s.outerDeadzone));
  if (out < PAD_REST) return { x: 0, y: 0 };
  const k = out / m;
  return { x: x * k, y: y * k };
}

/** the response curve on how far the stick is pushed, keeping its direction */
export function padCurve(s: Pick<PadSettings, "exponent">, x: number, y: number): { x: number; y: number } {
  const m = Math.hypot(x, y);
  if (m <= 0) return { x: 0, y: 0 };
  const k = Math.pow(m, s.exponent) / m;
  return { x: x * k, y: y * k };
}

/** the standard mapping's button indices */
const B = { A: 0, B: 1, X: 2, Y: 3, LB: 4, RB: 5, LT: 6, RT: 7, BACK: 8, START: 9, L3: 10, R3: 11, UP: 12, DOWN: 13, LEFT: 14, RIGHT: 15 } as const;
type Button = keyof typeof B;

/** which button does which action (gamepad.json buttons) */
const BUTTONS = PAD.buttons as Partial<Record<Action | "menu", Button>>;

export class GamepadInput {
  settings: PadSettings = { ...PAD_DEFAULTS };
  /** a pad is plugged in and has been seen */
  connected = false;
  /** the pad's id as the browser gives it */
  id = "";
  private down = new Set<number>();
  private pressed = new Set<number>();
  /** the move stick as the four movement actions, this frame */
  private moveHeld = new Set<Action>();
  private movePressed = new Set<Action>();
  /** the look stick this frame, after deadzone and curve, -1 to 1 */
  look = { x: 0, y: 0 };
  /** anything on the pad moved this frame: the device in hand is the pad */
  touched = false;

  /** in use: connected, and touched since the last keyboard or mouse input (the Input decides that) */
  get active(): boolean {
    return this.connected;
  }

  /** read the first pad once a frame, before the movement reads the actions */
  poll(): void {
    this.pressed.clear();
    this.movePressed.clear();
    this.touched = false;
    const pads = typeof navigator !== "undefined" && navigator.getGamepads ? navigator.getGamepads() : [];
    const p = Array.from(pads ?? []).find((g): g is Gamepad => !!g && g.connected);
    if (!p) {
      this.connected = false;
      this.down.clear();
      this.moveHeld.clear();
      this.look = { x: 0, y: 0 };
      return;
    }
    this.connected = true;
    this.id = p.id;
    const s = this.settings;
    for (let i = 0; i < p.buttons.length; i++) {
      const on = p.buttons[i].pressed || p.buttons[i].value > PAD.triggerThreshold;
      if (on && !this.down.has(i)) {
        this.pressed.add(i);
        this.touched = true;
      }
      if (on) this.down.add(i);
      else this.down.delete(i);
    }
    // the move stick, as four keys at a threshold
    const mv = padRadial(s, p.axes[0] ?? 0, p.axes[1] ?? 0);
    const want = new Set<Action>();
    if (mv.y < -PAD.moveThreshold) want.add("forward");
    if (mv.y > PAD.moveThreshold) want.add("back");
    if (mv.x < -PAD.moveThreshold) want.add("left");
    if (mv.x > PAD.moveThreshold) want.add("right");
    for (const a of want) if (!this.moveHeld.has(a)) this.movePressed.add(a);
    this.moveHeld = want;
    if (want.size) this.touched = true;
    // auto sprint: the stick most of the way forward
    this.stickSprint = s.autoSprint && -mv.y > PAD.autoSprintAt;
    // the look stick
    const lk = padCurve(s, padRadial(s, p.axes[2] ?? 0, p.axes[3] ?? 0).x, padRadial(s, p.axes[2] ?? 0, p.axes[3] ?? 0).y);
    this.look = { x: lk.x, y: s.invertY ? -lk.y : lk.y };
    if (lk.x !== 0 || lk.y !== 0) this.touched = true;
  }

  /** the stick is past auto sprint's line this frame */
  stickSprint = false;

  /** degrees to turn this frame from the look stick (yaw left, pitch up) */
  lookDelta(dt: number): { yawLeft: number; pitchUp: number } {
    const yawRate = this.settings.look * PAD.yawPerLevel;
    return { yawLeft: -this.look.x * yawRate * dt, pitchUp: -this.look.y * yawRate * PAD.pitchShare * dt };
  }

  private buttonOf(action: Action | "menu"): number | null {
    const b = BUTTONS[action];
    return b ? B[b] : null;
  }

  held(action: Action): boolean {
    if (this.moveHeld.has(action)) return true;
    if (action === "sprint" && this.stickSprint) return true;
    const i = this.buttonOf(action);
    return i !== null && this.down.has(i);
  }

  pressedNow(action: Action): boolean {
    if (this.movePressed.has(action)) return true;
    const i = this.buttonOf(action);
    return i !== null && this.pressed.has(i);
  }

  /** Start: the menu */
  menuPressed(): boolean {
    const i = this.buttonOf("menu");
    return i !== null && this.pressed.has(i);
  }

  /** whose buttons the prompts name: the player's pick, or read off the pad's USB vendor (Sony 054c) or its name */
  get family(): PadFamily {
    if (this.settings.prompts !== "auto") return this.settings.prompts;
    return /054c|playstation|dualshock|dualsense|wireless controller/i.test(this.id) ? "playstation" : "xbox";
  }

  /** a button by name went down this frame (the menu's own navigation) */
  buttonPressed(name: Button): boolean {
    return this.pressed.has(B[name]);
  }

  /** a short rumble, where the pad has one (a landing from height, a SLAM) */
  rumble(strong: number, weak: number, ms: number): void {
    const p = Array.from(navigator.getGamepads?.() ?? []).find((g): g is Gamepad => !!g && g.connected);
    const act = (p as (Gamepad & { vibrationActuator?: { playEffect?: (t: string, o: object) => Promise<unknown> } }) | undefined)?.vibrationActuator;
    act?.playEffect?.("dual-rumble", { duration: ms, strongMagnitude: strong, weakMagnitude: weak }).catch(() => undefined);
  }
}

/** an action's button as the pad in hand names it, or null where no button does it */
export function padLabel(action: Action | "menu", family: PadFamily): string | null {
  const b = BUTTONS[action];
  if (!b) return action === "forward" || action === "back" || action === "left" || action === "right" ? "L STICK" : null;
  const ps: Partial<Record<Button, string>> = { A: "CROSS", B: "CIRCLE", X: "SQUARE", Y: "TRIANGLE", LB: "L1", RB: "R1", LT: "L2", RT: "R2", BACK: "SHARE", START: "OPTIONS", L3: "L3", R3: "R3" };
  return family === "playstation" ? (ps[b] ?? b) : b;
}
