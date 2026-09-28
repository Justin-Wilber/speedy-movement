// The movement abilities: one equipped at a time, on the ability key, each with its cooldown (src/config/abilities.json).
// This file holds the slot and the clock; src/abilities/runtime.ts what each one does to the body.
import cfg from "../config/abilities.json";

export type AbilityId = "dash" | "slam" | "leap" | "grapple";

export interface AbilityDef {
  id: AbilityId;
  name: string;
  blurb: string;
}

/** every ability, in the order the menu lists them */
export const ABILITIES: readonly AbilityDef[] = [
  { id: "dash", name: "DASH", blurb: "A fast blink the way you look, your momentum kept." },
  { id: "grapple", name: "GRAPPLE", blurb: "A line that pulls you to a surface." },
  { id: "leap", name: "LEAP", blurb: "Straight up about four storeys, then glide." },
  { id: "slam", name: "SLAM", blurb: "Up, a moment's hang, then down hard onto a spot." },
];

export const abilityDef = (id: string): AbilityDef | null => ABILITIES.find((a) => a.id === id) ?? null;

/** the ability's cooldown, seconds */
export function cooldownOf(id: AbilityId): number {
  return (cfg as unknown as Record<AbilityId, { cooldown: number }>)[id].cooldown;
}

export class Abilities {
  /** the one equipped */
  equipped: AbilityId = ABILITIES[0].id;
  /** when it can be used again (the controller's clock) */
  private readyAt = -Infinity;
  /** no cooldowns at all (the lab's practice setting) */
  free = false;

  /** seconds until it is ready, 0 when it is */
  left(now: number): number {
    return this.free ? 0 : Math.max(0, this.readyAt - now);
  }

  /** the share of the cooldown still to run, 1 just used to 0 ready (the HUD's ring) */
  fraction(now: number): number {
    return this.left(now) / cooldownOf(this.equipped);
  }

  /** take it if it is ready: true when it fires, and the cooldown starts */
  use(now: number): boolean {
    if (this.left(now) > 0) return false;
    this.readyAt = now + cooldownOf(this.equipped);
    return true;
  }

  /** a use that did nothing (no wall to hook, no room to blink to): it is not spent */
  refund(): void {
    this.readyAt = -Infinity;
  }

  /** ready at once: a respawn, a course restart, a change of ability */
  reset(): void {
    this.readyAt = -Infinity;
  }
}
