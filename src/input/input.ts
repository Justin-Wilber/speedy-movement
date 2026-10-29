// Pointer-lock mouse and keyboard. Raw (unadjusted) movement is asked for, so the OS pointer acceleration cannot bend
// the counts-to-degrees relationship the sensitivity setting promises.
import bindsJson from "../config/binds.json";
import { GamepadInput } from "./gamepad";

export type Action = Exclude<keyof typeof bindsJson, "_note">;
/** binds.json as shipped: the defaults the Controls tab resets to */
export const DEFAULT_BINDS: Readonly<Record<Action, readonly string[]>> = Object.fromEntries(Object.entries(bindsJson).filter(([k]) => !k.startsWith("_"))) as Record<Action, string[]>;
/** the live bindings: the defaults with the player's changes on top */
const BINDS: Record<string, string[]> = Object.fromEntries(Object.entries(DEFAULT_BINDS).map(([k, v]) => [k, [...v]]));

/**
 * Keys the game consumes, derived from the bindings so a rebind cannot leave a key falling through to the browser.
 * Everything else reaches the browser untouched, which is why F5 and F12 still work.
 */
let GAME_KEYS: Set<string>;

/**
 * Put the player's bindings on (the Controls tab, src/ui/binds.ts): every action they changed takes their list, every
 * other one the default. The keys the game swallows follow, so a key bound away reaches the browser again.
 */
export function setBinds(changes: Partial<Record<Action, string[]>>): void {
  for (const a of Object.keys(DEFAULT_BINDS) as Action[]) BINDS[a] = [...(changes[a] ?? DEFAULT_BINDS[a])];
  GAME_KEYS = Input.boundKeys();
}

/** the live bindings */
export const currentBinds = (): Readonly<Record<Action, readonly string[]>> => BINDS as Record<Action, string[]>;

/** "mouse3" -> 3, anything else -> null */
function mouseIndex(bind: string): number | null {
  const m = /^mouse([0-4])$/.exec(bind);
  return m ? Number(m[1]) : null;
}

/**
 * The scroll wheel as a button. Each notch is a press that lasts one frame, which is exactly what a scroll-bound
 * tap-strafe feeds the game: a stream of separate forward presses, every one of them a fresh lurch.
 */
type Wheel = "wheelup" | "wheeldown";
const isWheel = (b: string): b is Wheel => b === "wheelup" || b === "wheeldown";

/** a binding's name as the HUD and the Controls tab say it */
export function bindName(b: string): string {
  if (b === "wheelup") return "Wheel up";
  if (b === "wheeldown") return "Wheel down";
  const mi = mouseIndex(b);
  if (mi !== null) return ["Mouse 1", "Mouse 3", "Mouse 2", "Mouse 4", "Mouse 5"][mi];
  return b.replace(/^Key/, "").replace(/^Digit/, "").replace("ControlLeft", "Ctrl").replace("ControlRight", "R Ctrl").replace("ShiftLeft", "Shift").replace("Slash", "/");
}

export class Input {
  private dx = 0;
  private dy = 0;
  private down = new Set<string>();
  private pressed = new Set<string>();
  /** five buttons: 0 left, 1 middle, 2 right, 3 and 4 the thumb buttons */
  mouseDown = [false, false, false, false, false];
  private mousePressed = [false, false, false, false, false];
  /** scroll notches this frame, by direction */
  private wheel: Record<Wheel, number> = { wheelup: 0, wheeldown: 0 };
  locked = false;
  /**
   * What the player last used, the keyboard and mouse or a controller: the prompts follow it. A key, a click or the
   * mouse moving in play turns it to the keyboard; a stick or a button, to the pad (after the pad's poll).
   */
  device: "keyboard" | "pad" = "keyboard";
  /** a controller, read once a frame; its actions join the keyboard's */
  readonly pad = new GamepadInput();
  /**
   * Playing with a controller and no pointer lock: a pad needs none, and a pad button cannot ask for one (the browser
   * wants a real click for that).
   */
  padPlaying = false;
  /** mouse movement comes from pointerrawupdate (lowest latency) */
  rawMouse = false;
  onLockChange: ((locked: boolean) => void) | null = null;
  /** the browser refused the pointer lock (too soon after Esc, or not allowed here) */
  onLockRefused: (() => void) | null = null;

  /**
   * A page driven by a test tool (puppeteer sets navigator.webdriver) never takes the real locks. Headless Chrome still
   * has a real, invisible window, and pointer lock pins the OS cursor inside it: the developer's mouse was held in a
   * small square in a corner of one monitor for as long as a screenshot run lasted. The game is told it is locked and
   * nothing is asked of the browser.
   */
  private readonly automated = typeof navigator !== "undefined" && navigator.webdriver === true;
  private fakeLock = false;

  constructor(private el: HTMLElement) {
    GAME_KEYS = Input.boundKeys();
    // Mouse movement. `pointerrawupdate` delivers each report as the mouse sends it, where `mousemove` is batched and
    // handed over once a frame, so with it the frame reads movement that arrived after the batch. Chrome has it on
    // secure pages (localhost counts); elsewhere, mousemove.
    const raw = "onpointerrawupdate" in window;
    const onMove = (e: MouseEvent) => {
      if (!this.locked) return;
      this.dx += e.movementX;
      this.dy += e.movementY;
      // (a nudge of a pixel or two is a desk bump, not a hand on the mouse)
      if (Math.abs(e.movementX) + Math.abs(e.movementY) > 3) this.device = "keyboard";
    };
    if (raw) document.addEventListener("pointerrawupdate" as "pointermove", onMove);
    else document.addEventListener("mousemove", onMove);
    this.rawMouse = raw;
    document.addEventListener("mousedown", (e) => {
      this.device = "keyboard";
      if (!this.playing) return;
      if (e.button < 5) {
        this.mouseDown[e.button] = true;
        this.mousePressed[e.button] = true;
      }
      e.preventDefault();
    });
    document.addEventListener("mouseup", (e) => {
      if (e.button < 5) this.mouseDown[e.button] = false;
      // (the thumb buttons are the browser's back and forward on the way up, which left the page for a bound button)
      if (e.button === 3 || e.button === 4) e.preventDefault();
    });
    document.addEventListener("contextmenu", (e) => {
      if (this.playing) e.preventDefault();
    });
    document.addEventListener(
      "wheel",
      (e) => {
        if (!this.playing) return;
        if (e.deltaY < 0) this.wheel.wheelup++;
        else if (e.deltaY > 0) this.wheel.wheeldown++;
        e.preventDefault();
      },
      { passive: false },
    );
    document.addEventListener("keydown", (e) => {
      this.device = "keyboard";
      if (!this.playing) return;
      if (!this.down.has(e.code)) this.pressed.add(e.code);
      this.down.add(e.code);
      // Swallow only the keys the game uses. A blanket preventDefault ate F5 and F12; letting Ctrl through instead would
      // have made Ctrl+W (crouch plus forward) close the tab mid-run.
      if (GAME_KEYS.has(e.code)) e.preventDefault();
    });
    document.addEventListener("keyup", (e) => {
      this.down.delete(e.code);
    });
    document.addEventListener("pointerlockchange", () => {
      this.locked = document.pointerLockElement === this.el;
      if (!this.locked) {
        this.padPlaying = false;
        this.down.clear();
        this.mouseDown = [false, false, false, false, false];
      }
      this.onLockChange?.(this.locked);
    });
    window.addEventListener("blur", () => {
      this.down.clear();
      // (a key held at blur reported pressedNow on return)
      this.pressed.clear();
      this.mouseDown = [false, false, false, false, false];
    });
    document.addEventListener("pointerlockerror", () => this.onLockRefused?.());
  }

  /** in play: the pointer is locked, or a controller is in use with the menu away */
  get playing(): boolean {
    return this.locked || (this.padPlaying && this.pad.active);
  }

  /** take the mouse (a click on Play or Resume) */
  async lock(): Promise<void> {
    // A controller in hand plays without the pointer; its A on the menu's Play is no click, so the browser would refuse
    // the lock and the menu would stay up over the run.
    if (this.device === "pad" && this.pad.connected) {
      if (!this.padPlaying) {
        this.padPlaying = true;
        this.onLockChange?.(true);
      }
      return;
    }
    if (this.automated) {
      if (!this.locked) {
        this.fakeLock = true;
        this.locked = true;
        this.onLockChange?.(true);
      }
      return;
    }
    const el = this.el as HTMLElement & { requestPointerLock: (opts?: { unadjustedMovement?: boolean }) => Promise<void> | void };
    try {
      await el.requestPointerLock({ unadjustedMovement: true });
    } catch {
      try {
        await el.requestPointerLock();
      } catch {
        // no user gesture, too soon after Esc, or an embedded page without permission: the menu says so
        this.onLockRefused?.();
      }
    }
  }

  unlock(): void {
    if (this.fakeLock) {
      this.fakeLock = false;
      this.locked = false;
      this.padPlaying = false;
      this.down.clear();
      this.mouseDown = [false, false, false, false, false];
      this.onLockChange?.(false);
      return;
    }
    if (this.padPlaying && !this.locked) {
      this.padPlaying = false;
      this.onLockChange?.(false);
      return;
    }
    if (document.pointerLockElement) document.exitPointerLock();
  }

  /** mouse counts since the last call */
  consumeMouse(): { dx: number; dy: number } {
    const r = { dx: this.dx, dy: this.dy };
    this.dx = 0;
    this.dy = 0;
    return r;
  }

  /**
   * Is any binding for this action held. A scroll notch counts as held for the one frame it happened in, so it combines
   * with held keys the way the movement combines directions for a lurch.
   */
  held(action: Action): boolean {
    if (this.playing && this.pad.held(action)) return true;
    for (const b of BINDS[action] ?? []) {
      if (isWheel(b)) {
        if (this.wheel[b] > 0) return true;
        continue;
      }
      // pressed this frame counts as held for this frame, as the wheel does: a tap that goes down and up between two
      // frames (a hitch is up to 0.1 s) was otherwise never in a lurch's direction
      const mi = mouseIndex(b);
      if (mi === null ? this.down.has(b) || this.pressed.has(b) : this.mouseDown[mi] || this.mousePressed[mi]) return true;
    }
    return false;
  }

  /** did any binding for this action go down this frame */
  pressedNow(action: Action): boolean {
    if (this.playing && this.pad.pressedNow(action)) return true;
    for (const b of BINDS[action] ?? []) {
      if (isWheel(b)) {
        if (this.wheel[b] > 0) return true;
        continue;
      }
      const mi = mouseIndex(b);
      if (mi === null ? this.pressed.has(b) : this.mousePressed[mi]) return true;
    }
    return false;
  }

  /** a raw key, for the menu's own shortcuts */
  keyPressed(code: string): boolean {
    return this.pressed.has(code);
  }

  /** the keyboard codes the bindings use, so they can be kept from the browser */
  static boundKeys(): Set<string> {
    const out = new Set<string>();
    for (const list of Object.values(BINDS)) for (const b of list) if (mouseIndex(b) === null && !isWheel(b)) out.add(b);
    return out;
  }

  /** call at the end of each frame */
  endFrame(): void {
    this.pressed.clear();
    this.mousePressed = [false, false, false, false, false];
    this.wheel.wheelup = 0;
    this.wheel.wheeldown = 0;
  }
}
