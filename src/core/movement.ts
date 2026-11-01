// Movement constants converted from Source units to metres, once, here.
//
// The raw values live in src/config/movement.json in the units the engine
// stores them, so each one can be checked against its source without
// arithmetic. Everything the controller reads comes from MOVE (and EXTRA for
// the moves this project adds); no movement number is typed anywhere else.
import raw from "../config/movement.json";

/** metres per Source unit: 1 hu = 1 inch */
export const HU = 0.0254;

const m = (hu: number) => hu * HU;

export const MOVE = {
  // hull
  standHeight: m(raw.standHeight),
  crouchHeight: m(raw.crouchHeight),
  radius: m(raw.radius),
  eyeStand: m(raw.standHeight - raw.eyeFromTop),
  eyeCrouch: m(raw.crouchHeight - raw.eyeFromTop),
  stepHeight: m(raw.stepHeight),
  /** how long the view takes to catch up with the feet after a step, seconds */
  stepSmoothTime: raw.stepSmoothTime,

  // ground: accelerate-to-target in three bands
  speed: m(raw.speed),
  sprintSpeed: m(raw.sprintSpeed),
  crouchSpeed: m(raw.crouchSpeed),
  lowSpeed: m(raw.lowSpeed),
  acceleration: m(raw.acceleration),
  lowAcceleration: m(raw.lowAcceleration),
  sprintAcceleration: m(raw.sprintAcceleration),
  sprintBandStart: m(raw.sprintBandStart),
  accelScale: raw.accelScale,
  deceleration: m(raw.deceleration),
  crouchAcceleration: m(raw.crouchAcceleration),
  sprintBuffer: raw.sprintBuffer,
  crouchDelay: raw.crouchDelay,
  crouchVisualTime: raw.crouchVisualTime,

  // air: Quake-style, with zero friction
  gravity: m(raw.gravity),
  jumpHeight: m(raw.jumpHeight),
  slideJumpHeight: m(raw.slideJumpHeight),
  airAcceleration: m(raw.airAcceleration),
  airSpeed: m(raw.airSpeed),
  jumpGracePeriod: raw.jumpGracePeriod,
  antiMultiJumpHeightFrac: raw.antiMultiJumpHeightFrac,
  antiMultiJumpTimeMin: raw.antiMultiJumpTimeMin,
  antiMultiJumpTimeMax: raw.antiMultiJumpTimeMax,
  skipTime: raw.skipTime,
  skipSpeedReduce: m(raw.skipSpeedReduce),
  skipJumpHeightFraction: raw.skipJumpHeightFraction,

  // slide
  slideRequiredStartSpeed: m(raw.slideRequiredStartSpeed),
  slideRequiredStartSpeedAir: m(raw.slideRequiredStartSpeedAir),
  slideRequiredFallSpeedAir: m(raw.slideRequiredFallSpeedAir),
  slideSpeedBoost: m(raw.slideSpeedBoost),
  slideSpeedBoostCap: m(raw.slideSpeedBoostCap),
  slideDecel: m(raw.slideDecel),
  slideExcessAbove: m(raw.slideExcessAbove),
  slideExcessDecayRate: raw.slideExcessDecayRate,
  slideAccel: m(raw.slideAccel),
  slideWantToStopDecel: m(raw.slideWantToStopDecel),
  slideStopSpeed: m(raw.slideStopSpeed),
  slideMaxJumpSpeed: m(raw.slideMaxJumpSpeed),
  slideJumpGraceTime: raw.slideJumpGraceTime,
  slideBoostCooldown: raw.slideBoostCooldown,
  slideMaxAngleDot: raw.slideMaxAngleDot,
  /** how fast a slide can be steered, radians a second */
  slideTurn: (raw.slideTurn * Math.PI) / 180,
  slideSlopeAccelScale: raw.slideSlopeAccelScale,
  slideSlopeMaxSpeed: m(raw.slideSlopeMaxSpeed),
  slideFovScale: raw.slideFovScale,
  slideFovLerpTime: raw.slideFovLerpTime,

  // mantle
  mantleHeight: m(raw.mantleHeight),
  mantleDurationBelow: raw.mantleDurationBelow,
  mantleDurationLevel: raw.mantleDurationLevel,
  mantleDurationAbove: raw.mantleDurationAbove,
  mantleDurationHigh: raw.mantleDurationHigh,
  mantleInputDot: raw.mantleInputDot,
  /** how much of the speed you arrive at a ledge with comes out on top of it */
  mantleCarry: raw.mantleCarry,

  // climb
  climbSpeed: m(raw.climbSpeed),
  climbSideSpeed: m(raw.climbSideSpeed),
  climbUpHorizontalMax: m(raw.climbUpHorizontalMax),
  climbSpaceHeight: m(raw.climbSpaceHeight),
  climbAttachOffset: m(raw.climbAttachOffset),
  climbEndBoostHeight: m(raw.climbEndBoostHeight),
  climbUpwardThreshold: m(raw.climbUpwardThreshold),
  climbNonUpwardTime: raw.climbNonUpwardTime,
  climbAngleDot: raw.climbAngleDot,
  climbAttachReach: m(raw.climbAttachReach),
  climbDetachPenalty: m(raw.climbDetachPenalty),
  climbJumpPenalty: m(raw.climbJumpPenalty),
  climbMiniZone: m(raw.climbMiniZone),
  climbJumpHeight: m(raw.climbJumpHeight),
  climbJumpOutMini: m(raw.climbJumpOutMini),
  climbJumpOut: m(raw.climbJumpOut),
  climbAccel: m(raw.climbAccel),
  climbGreenZoneTop: m(raw.climbGreenZoneTop),
  wallbounceVyBottom: m(raw.wallbounceVyBottom),
  wallbounceVyTop: m(raw.wallbounceVyTop),
  crouchKickOut: m(raw.crouchKickOut),

  // lurch
  lurchGraceMin: raw.lurchGraceMin,
  lurchGraceMax: raw.lurchGraceMax,
  lurchStrength: raw.lurchStrength,
  lurchMaxFraction: raw.lurchMaxFraction,
  lurchSpeedCap: m(raw.lurchSpeedCap),

  // superglide
  superglideHeight: m(raw.superglideHeight),
  superglideWindow: raw.superglideWindow,
  superglideWalkWindow: raw.superglideWalkWindow,

  // fall stun: landing SPEEDS equivalent to free falls of these heights
  fallstunMinSpeed: Math.sqrt(2 * m(raw.gravity) * m(raw.fallstunMinHeight)),
  fallstunMaxSpeed: Math.sqrt(2 * m(raw.gravity) * m(raw.fallstunMaxHeight)),
  fallstunMaxDuration: raw.fallstunMaxDuration,
  fallstunAccelScale: raw.fallstunAccelScale,

  // zip lines
  ziplineSpeed: m(raw.ziplineSpeed),
  ziplineVerticalSpeed: m(raw.ziplineVerticalSpeed),
  ziplineAcceleration: m(raw.ziplineAcceleration),
  ziplineJumpOnAcceleration: m(raw.ziplineJumpOnAcceleration),
  mountZiplineTime: raw.mountZiplineTime,
  useZiplineCooldown: raw.useZiplineCooldown,
  ziplineJumpOffSpeed: m(raw.ziplineJumpOffSpeed),
  ziplineJumpOffDampScale: raw.ziplineJumpOffDampScale,
  ziplineExitManualMax: m(raw.ziplineExitManualMax),
  ziplineExitEndMax: m(raw.ziplineExitEndMax),
  ziplineMaxAirInteracts: raw.ziplineMaxAirInteracts,
  ziplineInteractRegen: raw.ziplineInteractRegen,
  ziplineSteepDeg: raw.ziplineSteepDeg,
  ziplineGroundLookDeg: raw.ziplineGroundLookDeg,
  ziplineAirLookDeg: raw.ziplineAirLookDeg,
  ziplineAirPitchDeg: raw.ziplineAirPitchDeg,
  ziplineReach: m(raw.ziplineReach),
  ziplineHang: m(raw.ziplineHang),
  ziplinePullTime: raw.ziplinePullTime,
  ziplinePoleZone: m(raw.ziplinePoleZone),
  ziplineJumpPop: m(raw.ziplineJumpPop),
  ziplineSteepExitPush: m(raw.ziplineSteepExitPush),

  // view, cosmetic only
  landDipMaxSpeed: m(raw.landDipMaxSpeed),
  landDipMetres: raw.landDipMetres,
  landDipRecover: raw.landDipRecover,
} as const;

/**
 * The moves this project adds on top of the base table (movement.json `extra`): a double jump and a wall run. Kept
 * apart from MOVE because everything in MOVE follows the measured base model, and these are ours.
 */
export const EXTRA = {
  doubleJump: { height: m(raw.extra.doubleJump.height), grace: raw.extra.doubleJump.grace },
  zipTop: raw.extra.zipTop,
  wallRun: {
    offFor: raw.extra.wallRun.offFor,
    minSpeed: m(raw.extra.wallRun.minSpeed),
    keepAngle: raw.extra.wallRun.keepAngle,
    speed: m(raw.extra.wallRun.speed),
    accel: m(raw.extra.wallRun.accel),
    maxSpeed: m(raw.extra.wallRun.maxSpeed),
    drag: m(raw.extra.wallRun.drag),
    out: m(raw.extra.wallRun.out),
    up: m(raw.extra.wallRun.up),
    boost: m(raw.extra.wallRun.boost),
    minOut: raw.extra.wallRun.minOut,
    sameWall: raw.extra.wallRun.sameWall,
    hold: m(raw.extra.wallRun.hold),
    duration: raw.extra.wallRun.duration,
    sink: raw.extra.wallRun.sink,
    reach: m(raw.extra.wallRun.reach),
  },
} as const;

/**
 * Slide friction at a given speed: a gentle constant, plus a fast shed of any speed above slideExcessAbove. Fitted to
 * two measured slide timings (movement.json `_slide`).
 */
export function slideFriction(speed: number): number {
  return MOVE.slideDecel + MOVE.slideExcessDecayRate * Math.max(0, speed - MOVE.slideExcessAbove);
}

/**
 * What a slide's speed IS after `dt` of that friction, rather than what one step of it takes away.
 *
 * Above `slideExcessAbove` the friction depends on the speed, so the speed obeys dv/dt = -(a + b(v - c)) and decays
 * exponentially. Taking the rate off once a frame is Euler's method on that, and Euler's method is wrong by an amount
 * that depends on the frame: measured, a slide at 30 frames a second ended 10.6 cm further along and 2.1 hu/s faster
 * than the same slide at 144. That is a player on a laptop sliding differently from a player on a desktop, which is
 * the one kind of jank nobody who has it can see.
 *
 * This is the closed form instead, so the answer is the same at any frame rate: the exponential while the speed is
 * above the knee, the straight line the friction becomes below it, and the crossing between them solved rather than
 * stepped over (docs/adr/0003-closed-form-slide.md).
 */
export function slideDecay(speed: number, dt: number): number {
  const a = MOVE.slideDecel;
  const b = MOVE.slideExcessDecayRate;
  const c = MOVE.slideExcessAbove;
  if (speed <= c || b <= 1e-9) return Math.max(0, speed - a * dt);
  // v(t) = c - a/b + (v0 - c + a/b) e^(-bt), while v is above the knee
  const rest = a / b;
  const u0 = speed - c + rest;
  const toKnee = Math.log(u0 / rest) / b;
  if (toKnee >= dt) return c - rest + u0 * Math.exp(-b * dt);
  return Math.max(0, c - a * (dt - toKnee));
}

/** The shallowest slope on which a slide at `speed` holds its speed: where g sin(theta) equals slide friction. */
export function slideBreakEvenAngle(speed: number): number {
  return Math.asin(Math.min(1, slideFriction(speed) / MOVE.gravity));
}

/** jump velocity that reaches a given height under this gravity */
export function jumpVelocityFor(height: number): number {
  return Math.sqrt(2 * MOVE.gravity * height);
}
