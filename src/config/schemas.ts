// The config files' contracts. Every gameplay number lives in src/config/*.json, and a typo there (a negative gravity,
// a crouch taller than standing, a key bound to nothing, a rank time out of order) would not fail to compile: the game
// would load and play wrong. These schemas say what each file must hold, and tests/config.test.ts checks every file
// against them, and the rules every file shares, on every push. They are read by the tests only, so the game's bundle
// does not carry the schema library.
import { z } from "zod";

/** a number that must be finite (JSON cannot hold NaN, but a hand-edit can hold a string) */
const num = z.number().finite();
const pos = num.positive();
const nonNeg = num.nonnegative();
/** a share, 0 to 1 */
const share = num.min(0).max(1);
/** a section note inside a file: the why of the numbers that follow it */
const note = z.string().min(10);

/** the controller's numbers: every one finite, the ones that are sizes, speeds and times positive */
export const Movement = z
  .object({
    _note: note,
    standHeight: pos,
    crouchHeight: pos,
    radius: pos,
    eyeFromTop: nonNeg,
    stepHeight: pos,
    speed: pos,
    sprintSpeed: pos,
    crouchSpeed: pos,
    acceleration: pos,
    deceleration: pos,
    gravity: pos,
  })
  .catchall(z.union([num, z.string(), z.record(z.string(), z.unknown()), z.boolean()]))
  .refine((m) => m.crouchHeight < m.standHeight, "crouching must be lower than standing")
  .refine((m) => m.stepHeight < m.crouchHeight, "a step must be lower than a crouched body")
  .refine((m) => m.crouchSpeed < m.speed && m.speed <= m.sprintSpeed, "crouch < walk <= sprint")
  .refine((m) => m.eyeFromTop < m.crouchHeight, "the eye must be inside the crouched body");

const ability = z.object({ _note: note, cooldown: pos }).catchall(z.union([num, z.string(), z.boolean(), z.record(z.string(), z.unknown())]));
export const Abilities = z.object({ _note: note, dash: ability, slam: ability, leap: ability, grapple: ability });

/** every action bound to at least one key or wheel direction, and no key bound to two actions */
export const Binds = z
  .object({ _note: note })
  .catchall(z.array(z.string().regex(/^(Key[A-Z]|Digit\d|[A-Z][A-Za-z]+|wheelup|wheeldown)$/)).min(1))
  .refine((b) => {
    const keys = Object.entries(b).filter(([k]) => !k.startsWith("_")).flatMap(([, v]) => v as string[]);
    return new Set(keys).size === keys.length;
  }, "a key is bound to two actions");

const hex = z.string().regex(/^(#[0-9a-f]{6}|rgba\(\d+,\d+,\d+,(0|1|0?\.\d+)\))$/i);
export const Hud = z.object({ _note: note, feedSeconds: pos, feedRows: z.number().int().positive(), speedMax: pos, noticeSeconds: pos, colors: z.record(z.string(), hex) });

export const Pads = z.object({ _note: note, reach: pos, windowReach: pos, standOn: pos, cooldown: nonNeg, settle: nonNeg, launchSpeed: pos, launchUp: pos });

const BUTTONS = ["A", "B", "X", "Y", "LB", "RB", "LT", "RT", "BACK", "START", "L3", "R3", "UP", "DOWN", "LEFT", "RIGHT"] as const;
export const Gamepad = z.object({
  _note: note,
  moveThreshold: share,
  triggerThreshold: share,
  autoSprintAt: share,
  yawPerLevel: pos,
  pitchShare: share,
  defaults: z.object({ deadzone: share, outerDeadzone: share, exponent: pos }),
  buttons: z.record(z.string(), z.enum(BUTTONS)).refine((b) => new Set(Object.values(b)).size === Object.values(b).length, "a button does two things"),
});

const xyz = z.object({ x: num, y: num, z: num });
export const Rush = z
  .object({
    _note: note,
    radius: pos,
    height: pos,
    start: z.object({ x: num, z: num, yaw: num }),
    checkpoints: z.array(xyz.extend({ name: z.string(), pad: xyz })).min(2),
    finish: xyz.extend({ name: z.string() }),
    ranks: z.object({ S: pos, A: pos, B: pos }),
  })
  .refine((r) => r.ranks.S < r.ranks.A && r.ranks.A < r.ranks.B, "rank times must rise from S to B")
  .refine((r) => new Set(r.checkpoints.map((c) => c.name)).size === r.checkpoints.length, "checkpoint names repeat");

export const Coach = z.object({
  _note: note,
  model: z.string().regex(/^claude-[a-z0-9-]+$/),
  effort: z.enum(["low", "medium", "high", "xhigh", "max"]),
  maxTokens: z.number().int().min(1024).max(128000),
  tips: z.number().int().min(1).max(6),
  maxMisses: z.number().int().positive(),
  retries: z.number().int().min(0).max(5),
  timeoutMs: z.number().int().min(5000),
});

/** each config file and its schema; a file with no entry here still has to meet the shared rules */
export const SCHEMAS: Record<string, z.ZodType> = {
  "movement.json": Movement,
  "abilities.json": Abilities,
  "binds.json": Binds,
  "hud.json": Hud,
  "pads.json": Pads,
  "gamepad.json": Gamepad,
  "rush.json": Rush,
  "coach.json": Coach,
};
