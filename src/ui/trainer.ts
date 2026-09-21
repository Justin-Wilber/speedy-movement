// The superglide trainer and the mantle boost cue.
//
// A superglide is a jump in the last 0.15 s of a mantle (0.01 s if you did not sprint into it) and a crouch exactly one
// frame later (src/core/player.ts checkSuperglide). That is about seven milliseconds at 144 fps, and nobody learns a
// seven millisecond window by feel without being shown where they were.
//
// The trainer watches every mantle: a bar of the mantle's last 0.3 s with the window shaded, a needle for the time
// left to jump on, where your jump and your crouch landed, the frames between them, and your last ten tries.
import type { Player, MoveInput } from "../core/player";

export interface TrainerHud {
  /** seconds the bar shows, the window, and your presses as seconds before the mantle's end */
  span: number;
  window: number;
  jump: number | null;
  crouch: number | null;
  /** while live, the time left in the mantle: the needle you jump on */
  left: number | null;
  /** frames from the jump to the crouch */
  frames: number | null;
  result: "SUPERGLIDE" | "MISS" | null;
  reason: string;
  /** the last ten tries, oldest first */
  tries: boolean[];
  live: boolean;
  age: number;
}

const SPAN = 0.3;

export class SuperglideTrainer {
  private cur: { end: number; window: number; jump: number | null; crouch: number | null; jumpFrame: number; crouchFrame: number } | null = null;
  private last: TrainerHud | null = null;
  private lastAt = 0;
  private frame = 0;
  private sawGlide = false;
  private missReason = "";
  tries: boolean[] = [];
  /** the window is open this frame: the cue on the crosshair */
  cue = false;

  /** from the tech feed: a superglide landed, or a miss with its reason */
  onTech(name: string, detail: string): void {
    if (name === "SUPERGLIDE") this.sawGlide = true;
    else if (name === "SUPERGLIDE MISS" && !this.missReason) this.missReason = detail;
  }

  update(now: number, player: Player, input: MoveInput): void {
    this.frame++;
    const mi = player.mantleInfo;
    if (mi && !this.cur) {
      this.cur = { end: mi.started + mi.duration, window: mi.window, jump: null, crouch: null, jumpFrame: -1, crouchFrame: -1 };
      this.sawGlide = false;
      this.missReason = "";
    }
    const c = this.cur;
    this.cue = !!mi && mi.remaining <= mi.window + 1e-6;
    if (!c) return;
    if (input.pressedNow("jump") && c.jump === null) {
      c.jump = c.end - now;
      c.jumpFrame = this.frame;
    }
    if (input.pressedNow("crouch") && c.crouch === null) {
      c.crouch = c.end - now;
      c.crouchFrame = this.frame;
    }
    // the mantle is over (landed, or the superglide ended it): a try, if you pressed jump
    if (!mi) {
      if (c.jump !== null || this.sawGlide) {
        const ok = this.sawGlide;
        this.tries.push(ok);
        if (this.tries.length > 10) this.tries.shift();
        this.last = {
          span: SPAN,
          window: c.window,
          jump: c.jump,
          crouch: c.crouch,
          left: null,
          frames: c.jump !== null && c.crouch !== null ? c.crouchFrame - c.jumpFrame : null,
          result: ok ? "SUPERGLIDE" : "MISS",
          reason: ok ? "" : this.missReason || (c.crouch === null ? "no crouch after the jump" : "outside the window"),
          tries: this.tries.slice(),
          live: false,
          age: 0,
        };
        this.lastAt = now;
      }
      this.cur = null;
    }
  }

  hud(now: number): TrainerHud | null {
    const c = this.cur;
    if (c) return { span: SPAN, window: c.window, jump: c.jump, crouch: c.crouch, left: c.end - now, frames: c.jump !== null && c.crouch !== null ? c.crouchFrame - c.jumpFrame : null, result: null, reason: "", tries: this.tries.slice(), live: true, age: 0 };
    if (this.last && now - this.lastAt < 2.5) return { ...this.last, age: now - this.lastAt };
    return null;
  }
}
