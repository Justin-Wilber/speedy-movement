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

  // fall stun: landing SPEEDS equivalent to free falls of these heights
  fallstunMinSpeed: Math.sqrt(2 * m(raw.gravity) * m(raw.fallstunMinHeight)),
  fallstunMaxSpeed: Math.sqrt(2 * m(raw.gravity) * m(raw.fallstunMaxHeight)),
  fallstunMaxDuration: raw.fallstunMaxDuration,
  fallstunAccelScale: raw.fallstunAccelScale,

  // view, cosmetic only
  landDipMaxSpeed: m(raw.landDipMaxSpeed),
  landDipMetres: raw.landDipMetres,
  landDipRecover: raw.landDipRecover,
} as const;

/** jump velocity that reaches a given height under this gravity */
export function jumpVelocityFor(height: number): number {
  return Math.sqrt(2 * MOVE.gravity * height);
}
