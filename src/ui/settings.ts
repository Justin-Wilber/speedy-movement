// The player's settings: defaults here, their changes in localStorage, read once at start and written on every
// change. Storage can be missing or throw (a private window, blocked site data), so every read and write is guarded and
// the game runs on the defaults without it.
import type { SprintMode } from "../core/player";
import type { CameraMotion } from "../game/camerafeel";
import camera from "../config/camera.json";
import type { AbilityId } from "../abilities/abilities";
import { PAD_DEFAULTS, type PadSettings } from "../input/gamepad";

export interface Settings {
  /** centimetres of mouse travel for a full turn, at `dpi` */
  cm360: number;
  dpi: number;
  invertY: boolean;
  /** horizontal field of view, degrees, measured at 4:3 */
  fov: number;
  sprintMode: SprintMode;
  mantleBoost: boolean;
  cameraMotion: CameraMotion;
  ability: AbilityId;
  /** the lab and the courses with no cooldowns, for practising an ability */
  freeAbilities: boolean;
  /** the drawing buffer against the window's pixels */
  renderScale: number;
  shadows: boolean;
  bloom: boolean;
  volume: number;
  showFps: boolean;
  pad: PadSettings;
  /** the actions the player rebound, and to what */
  binds: Record<string, string[]>;
}

export const DEFAULTS: Settings = {
  cm360: 30,
  dpi: 800,
  invertY: false,
  fov: camera.fovDefault,
  sprintMode: "always",
  mantleBoost: false,
  cameraMotion: "normal",
  ability: "dash",
  freeAbilities: false,
  renderScale: 1,
  shadows: true,
  bloom: true,
  volume: 0.7,
  showFps: false,
  pad: { ...PAD_DEFAULTS },
  binds: {},
};

const KEY = "speedy.settings.v1";

/**
 * The settings a first visit starts with: the defaults, except that a system set to reduce motion (an accessibility
 * setting in every major OS) starts with the camera's bob, roll and kick at their minimum. Only the first visit: once
 * the player has saved settings, their choice stands.
 */
export function firstVisitSettings(reduceMotion = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches): Settings {
  const s = structuredClone(DEFAULTS);
  if (reduceMotion) s.cameraMotion = "minimal";
  return s;
}

export function loadSettings(): Settings {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return firstVisitSettings();
    const saved = JSON.parse(raw) as Partial<Settings>;
    // a field added since the save takes its default; a field that no longer exists is dropped
    const out = structuredClone(DEFAULTS);
    for (const k of Object.keys(DEFAULTS) as Array<keyof Settings>) {
      if (saved[k] !== undefined && typeof saved[k] === typeof DEFAULTS[k]) (out as unknown as Record<string, unknown>)[k] = saved[k];
    }
    out.pad = { ...PAD_DEFAULTS, ...(saved.pad ?? {}) };
    return out;
  } catch {
    return structuredClone(DEFAULTS);
  }
}

export function saveSettings(s: Settings): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    // no storage here: the settings last for this visit
  }
}

/** degrees of turn per mouse count, from centimetres per full turn at a DPI */
export function degPerCount(s: Pick<Settings, "cm360" | "dpi">): number {
  const countsPer360 = (s.cm360 / 2.54) * s.dpi;
  return 360 / Math.max(1, countsPer360);
}
