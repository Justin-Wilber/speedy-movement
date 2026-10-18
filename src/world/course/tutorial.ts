// TRAINING: the moves a room at a time, behind the lab's right-hand gate (src/config/tutorial.json).
//
// Nine rooms. In behind the right-hand gate and out up that bay (facing +z): move, jump up a ledge, double jump up a
// ledge, a ledge over a pit only a double jump and a mantle reach, a pit only a wall run crosses. Across the far end and
// back down the middle bay (facing -z): DASH across a pit, a platform only a double jump reaches, a wall only a climb
// gets up, and the superglide with its optional bridge. Then out of the middle gate into the lab.
//
// Facing +z, +x is on your LEFT; facing -z (the way back), on your right.
import * as THREE from "three";
import cfg from "../../config/tutorial.json";
import { PAL } from "../geo";
import type { CourseBuilder, CourseLayout, Divider, Hazard, Room } from "./course";

export const OUT = { x0: cfg.out[0], x1: cfg.out[1] };
export const BACK = { x0: cfg.back[0], x1: cfg.back[1] };
export const TURN_Z = cfg.turnZ;
const cm = (x: number) => Math.round(x * 100) / 100;
export const inOut = (x: number) => x > OUT.x0 && x < OUT.x1;
export const inBack = (x: number) => x > BACK.x0 && x < BACK.x1;
export const OX = (OUT.x0 + OUT.x1) / 2;
export const BX = (BACK.x0 + BACK.x1) / 2;
export const DECK = cfg.deck;
/** over a pit off a deck, below this you have fallen */
export const FALL_Y = cfg.deck - cfg.fallBelow;

/** the superglide's gap, between the furthest an approach gets without one and the least one carries */
const SG = cfg.superglide;
export const GLIDE_GAP = cm((SG.without * SG.over + SG.carry * SG.under) / 2);

/** a ledge across a room: its near face, its far face, its top (z falls on the way back) */
export interface Ledge {
  z0: number;
  z1: number;
  top: number;
}
/** a pit room: the step up (s0 to a0), the deck (a0 to a1), the pit (a1 to b0), what is past it (b0 to b1) */
export interface PitRoom {
  entryZ: number;
  s0: number;
  a0: number;
  a1: number;
  b0: number;
  b1: number;
  top: number;
  exitZ: number;
}
function pitRoom(entryZ: number, dir: 1 | -1, pit: number, beyond: number, top: number, exitZ: number): PitRoom {
  const s0 = entryZ + dir;
  const a0 = s0 + 2 * dir;
  const a1 = a0 + cfg.runUp * dir;
  const b0 = cm(a1 + pit * dir);
  return { entryZ, s0, a0, a1, b0, b1: cm(b0 + beyond * dir), top, exitZ };
}

// ---- the way out, facing +z
export const MOVE_ROOM = { entryZ: cfg.start, exitZ: cfg.start + cfg.move.length };
const ledgeRoom = (entryZ: number, r: { length: number; at: number; height: number; depth: number }) => ({
  entryZ,
  ledge: { z0: entryZ + r.at, z1: entryZ + r.at + r.depth, top: r.height } as Ledge,
  exitZ: entryZ + r.length,
});
export const JUMP = ledgeRoom(MOVE_ROOM.exitZ, cfg.jump);
export const DOUBLE = ledgeRoom(JUMP.exitZ, cfg.double);
export const MANTLE = pitRoom(DOUBLE.exitZ, 1, cfg.mantle.pit, cfg.mantle.depth, cfg.mantle.top, DOUBLE.exitZ + cfg.mantle.length);
export const WALLRUN = pitRoom(MANTLE.exitZ, 1, cfg.wallRun.pit, cfg.wallRun.landing, DECK, TURN_Z);
/** the wall to run: the bay's outer one, its inner face */
export const RUN_WALL_X = OUT.x1;

// ---- the way back, facing -z
export const DASH = pitRoom(TURN_Z, -1, cfg.dash.pit, cfg.dash.depth, cfg.dash.top, TURN_Z - cfg.dash.length);
const H = cfg.high;
export const HIGH = { entryZ: DASH.exitZ, ledge: { z0: DASH.exitZ - H.at, z1: DASH.exitZ - H.at - H.depth, top: H.height } as Ledge, exitZ: DASH.exitZ - H.length };
const C = cfg.climb;
export const CLIMB = { entryZ: HIGH.exitZ, ledge: { z0: HIGH.exitZ - C.at, z1: HIGH.exitZ - C.at - C.depth, top: C.height } as Ledge, exitZ: HIGH.exitZ - C.length };
/** the superglide room: its lane (x0 to the slick wall), the optional bridge's lane beyond it */
export const GLIDE = (() => {
  const entryZ = CLIMB.exitZ;
  const face = entryZ - SG.runUp;
  const edge = cm(face - SG.top);
  const b0 = cm(edge - GLIDE_GAP);
  const b1 = cm(b0 - SG.landing);
  const laneX1 = BACK.x1 - SG.bridgeW - SG.wall;
  return { entryZ, face, edge, b0, b1, h: SG.ledge, fallY: SG.ledge - cfg.fallBelow, laneX1, bridgeX0: laneX1 + SG.wall };
})();
/** the way out: the lab's middle gate */
export const EXIT = { z: 9.5, x0: -2, x1: 2, h: cfg.exit.doorH };

const tip = (name: string, body: string) => `${name}\n${body}`;

const ROOMS: Room[] = [
  { name: "MOVE", entryZ: MOVE_ROOM.entryZ, tip: tip("MOVE", "Forward to the door."), tipAt: { x: OUT.x1 - 4.5, y: 2.6, z: MOVE_ROOM.exitZ - 0.52, rotY: Math.PI }, trigger: (x, _y, z) => inOut(x) && z > MOVE_ROOM.entryZ + 0.7 },
  { name: "JUMP", entryZ: JUMP.entryZ, tip: tip("JUMP", "Jump up onto the ledge."), tipAt: { x: OUT.x0 + 4.5, y: 2.6, z: JUMP.exitZ - 0.82, rotY: Math.PI }, trigger: (x, _y, z) => inOut(x) && z > JUMP.entryZ + 0.7 },
  { name: "DOUBLE JUMP", entryZ: DOUBLE.entryZ, tip: tip("DOUBLE JUMP", "Too high for one jump: jump, and jump again in the air."), tipAt: { x: OUT.x1 - 4.5, y: 2.6, z: DOUBLE.exitZ - 0.82, rotY: Math.PI }, trigger: (x, _y, z) => inOut(x) && z > DOUBLE.entryZ + 0.7 },
  { name: "MANTLE", entryZ: MANTLE.entryZ, tip: tip("MANTLE", "Over the pit with a double jump, and grab the ledge: you pull yourself up."), tipAt: { x: OUT.x0 + 4.5, y: 2.6, z: MANTLE.exitZ - 0.82, rotY: Math.PI }, trigger: (x, _y, z) => inOut(x) && z > MANTLE.entryZ + 0.7 },
  { name: "WALL RUN", entryZ: WALLRUN.entryZ, tip: tip("WALL RUN", "Jump at the lit wall from the end of the deck and hold forward."), tipAt: { x: RUN_WALL_X - 0.02, y: 3.4, z: WALLRUN.a0 + 4, rotY: -Math.PI / 2 }, trigger: (x, _y, z) => inOut(x) && z > WALLRUN.entryZ + 0.7 },
  { name: "DASH", entryZ: DASH.entryZ, tip: tip("DASH", "Double jump off the deck's edge, then dash across."), tipAt: { x: BX + 2.5, y: 2.6, z: TURN_Z + 0.52, rotY: 0 }, trigger: (x, _y, z) => inBack(x) && z < DASH.entryZ - 0.7 },
  { name: "HIGH GROUND", entryZ: HIGH.entryZ, tip: tip("HIGH GROUND", "Double jump up onto the platform."), tipAt: { x: BX + 2.5, y: 2.6, z: HIGH.exitZ + 0.82, rotY: 0 }, trigger: (x, _y, z) => inBack(x) && z < HIGH.entryZ - 0.7 },
  { name: "CLIMB", entryZ: CLIMB.entryZ, tip: tip("CLIMB", "Run at the wall and keep holding forward: you climb it."), tipAt: { x: BX - 2.5, y: 2.6, z: CLIMB.exitZ + 0.52, rotY: 0 }, trigger: (x, _y, z) => inBack(x) && z < CLIMB.entryZ - 0.7 },
  {
    name: "SUPERGLIDE",
    entryZ: GLIDE.entryZ,
    tip: tip("SUPERGLIDE", "Jump at the ledge: as you pull yourself up, jump, and crouch a frame later. Or take the bridge: it is optional."),
    tipAt: { x: (BACK.x0 + GLIDE.laneX1) / 2, y: 1.9, z: GLIDE.face + 0.02, rotY: 0 },
    trigger: (x, _y, z) => inBack(x) && z < GLIDE.entryZ - 0.7,
  },
];

const DOOR = cfg.door;
const outSpan: [number, number] = [OUT.x0, OUT.x1];
const backSpan: [number, number] = [BACK.x0, BACK.x1];
const nearOut: [number, number] = [OUT.x0 + 1, OUT.x0 + 1 + DOOR];
const farOut: [number, number] = [OUT.x1 - 1 - DOOR, OUT.x1 - 1];
const nearBack: [number, number] = [BACK.x0 + 1, BACK.x0 + 1 + DOOR];
const farBack: [number, number] = [BACK.x1 - 1 - DOOR, BACK.x1 - 1];
/** the doors, one a room: DIVIDERS[i] is the way into ROOMS[i] */
export const DIVIDERS: Divider[] = [
  { z: MOVE_ROOM.entryZ, door: [OX - DOOR / 2, OX + DOOR / 2], span: outSpan },
  { z: JUMP.entryZ, door: nearOut, span: outSpan },
  { z: DOUBLE.entryZ, door: farOut, span: outSpan },
  { z: MANTLE.entryZ, door: nearOut, span: outSpan },
  { z: WALLRUN.entryZ, door: farOut, span: outSpan },
  { z: DASH.entryZ, door: nearBack, span: backSpan, facing: -1 },
  { z: HIGH.entryZ, door: farBack, span: backSpan, facing: -1 },
  { z: CLIMB.entryZ, door: nearBack, span: backSpan, facing: -1 },
  { z: GLIDE.entryZ, door: farBack, span: backSpan, facing: -1 },
];

/** the pits: below the fall line over one and you are back at its door */
const HAZARDS: Hazard[] = [
  ...[MANTLE, WALLRUN].map((r) => ({ minZ: r.a1, maxZ: r.b0, minX: OUT.x0, maxX: OUT.x1, fallY: FALL_Y, respawn: new THREE.Vector3(OX, 0, r.entryZ + 1.5), yaw: 180 })),
  { minZ: DASH.b0, maxZ: DASH.a1, minX: BACK.x0, maxX: BACK.x1, fallY: FALL_Y, respawn: new THREE.Vector3(BX, 0, DASH.entryZ - 1.5), yaw: 0 },
  { minZ: GLIDE.b0, maxZ: GLIDE.edge, minX: BACK.x0, maxX: BACK.x1, fallY: GLIDE.fallY, respawn: new THREE.Vector3(BX, 0, GLIDE.entryZ - 1.5), yaw: 0 },
];
/** the dash room's pit: a fall there gives the dash back */
export const DASH_HAZARD = 2;

/**
 * The slick walls of a room, between z0 and z1, in a bay: both sides, and the dividers' faces at its ends but their
 * doors. THE RUN's slick rooms are these too, with its own thickness and height.
 */
export function slickRoom(b: CourseBuilder, bay: { x0: number; x1: number }, z0: number, z1: number, doors: Array<[number, number] | null>, T = cfg.slick, WH = cfg.wallH): void {
  const lo = Math.min(z0, z1);
  const hi = Math.max(z0, z1);
  for (const [x0, x1] of [
    [bay.x0, bay.x0 + T],
    [bay.x1 - T, bay.x1],
  ]) {
    b.box(x1 - x0, WH, hi - lo, (x0 + x1) / 2, 0, (lo + hi) / 2, b.glassMat, false);
    b.slick(x0, x1, lo, hi, 0, WH);
    const face = x0 === bay.x0 ? x1 + 0.02 : x0 - 0.02;
    for (const y of [1.2, 4.6]) b.glow(0.04, 0.1, hi - lo, face, y, (lo + hi) / 2, PAL.red, 1.3);
  }
  // across the room at each end (the room's side of the divider), but the doorway
  [lo, hi].forEach((z, i) => {
    const door = doors[i];
    const fz = i === 0 ? z + 0.5 : z - 0.5 - T;
    const pieces: Array<[number, number]> = door ? [[bay.x0, door[0]], [door[1], bay.x1]] : [[bay.x0, bay.x1]];
    for (const [x0, x1] of pieces) {
      if (x1 - x0 < 0.05) continue;
      b.box(x1 - x0, WH, T, (x0 + x1) / 2, 0, fz + T / 2, b.glassMat, false);
      b.slick(x0, x1, fz, fz + T, 0, WH);
    }
    if (door) {
      b.box(door[1] - door[0], WH - 3.3, T, (door[0] + door[1]) / 2, 3.3, fz + T / 2, b.glassMat, false);
      b.slick(door[0], door[1], fz, fz + T, 3.3, WH);
    }
  });
}

/** a slick ledge across a bay, drawn and solid, its near top edge lit so its height reads from the room */
export function slickLedge(b: CourseBuilder, bay: { x0: number; x1: number }, l: Ledge): void {
  const lo = Math.min(l.z0, l.z1);
  const hi = Math.max(l.z0, l.z1);
  b.box(bay.x1 - bay.x0, l.top, hi - lo, (bay.x0 + bay.x1) / 2, 0, (lo + hi) / 2, b.platMat, false);
  b.slick(bay.x0, bay.x1, lo, hi, 0, l.top);
  b.glow(bay.x1 - bay.x0, 0.06, 0.12, (bay.x0 + bay.x1) / 2, l.top - 0.06, l.z0 + (l.z0 < l.z1 ? -0.06 : 0.06), PAL.amber, 1.4);
}

export const TUTORIAL: CourseLayout = {
  id: "training",
  title: "TRAINING",
  x: 0,
  wallH: cfg.wallH,
  out: OUT,
  back: BACK,
  farZ: cfg.farZ,
  rooms: ROOMS,
  dividers: DIVIDERS,
  hazards: HAZARDS,
  startPose: { x: OX, z: 12, yaw: 180 },
  sign: "TRAINING\nEvery move, a room at a time. A room's door opens once you have done its move, and the dark glass walls cannot be climbed or run on.\n\nFall into a pit and you are back at its door. Stuck on a room? Hold interact to skip it.",
  signAt: { x: OUT.x0 + 0.51, z: 15.5 },
  build(b) {
    const WH = cfg.wallH;
    // between the bays, out to the turn: one block, the full height
    b.box(OUT.x0 - BACK.x1, WH, TURN_Z - 10, (BACK.x1 + OUT.x0) / 2, 0, (10 + TURN_Z) / 2, b.wallMat);

    // 2 and 3: a slick ledge across the bay, in a slick room
    for (const [r, i] of [
      [JUMP, 1],
      [DOUBLE, 2],
    ] as const) {
      slickRoom(b, OUT, r.entryZ, r.exitZ, [DIVIDERS[i].door, DIVIDERS[i + 1].door]);
      slickLedge(b, OUT, r.ledge);
    }

    // 4, 5 and 6: a step up, the deck, the pit; 4's and 6's far side a slick ledge, 5's a deck past the lit wall
    const deckOf = (r: PitRoom, bay: { x0: number; x1: number }) => {
      const w = bay.x1 - bay.x0;
      const cx = (bay.x0 + bay.x1) / 2;
      b.box(w, cfg.step, Math.abs(r.a0 - r.s0), cx, 0, (r.s0 + r.a0) / 2, b.platMat);
      b.box(w, DECK, Math.abs(r.a1 - r.a0), cx, 0, (r.a0 + r.a1) / 2, b.platMat);
      b.hazardFloor(Math.min(r.a1, r.b0), Math.max(r.a1, r.b0), bay.x0, bay.x1);
      b.glow(w, 0.05, 0.15, cx, DECK, r.a1 - Math.sign(r.a1 - r.a0) * 0.1, PAL.green, 1.4);
    };
    slickRoom(b, OUT, MANTLE.entryZ, MANTLE.exitZ, [DIVIDERS[3].door, DIVIDERS[4].door]);
    deckOf(MANTLE, OUT);
    slickLedge(b, OUT, { z0: MANTLE.b0, z1: MANTLE.b1, top: MANTLE.top });
    deckOf(WALLRUN, OUT);
    b.box(OUT.x1 - OUT.x0, DECK, WALLRUN.b1 - WALLRUN.b0, OX, 0, (WALLRUN.b0 + WALLRUN.b1) / 2, b.platMat);
    b.glow(OUT.x1 - OUT.x0, 0.05, 0.15, OX, DECK, WALLRUN.b0 + 0.1, PAL.green, 1.4);
    const lit = parseInt(cfg.wallRun.lit.slice(1), 16);
    b.glow(0.04, 0.12, WALLRUN.b0 - WALLRUN.a1 + 6, RUN_WALL_X - 0.03, DECK + 2.2, (WALLRUN.a1 + WALLRUN.b0) / 2, lit, 1.6);
    // and a lit line up the deck from its door to the lit wall, then along the wall to the take-off: run it and you are
    // where a jump takes the wall
    {
      const door = DIVIDERS[4].door;
      const fromX = (door[0] + door[1]) / 2;
      const lineX = RUN_WALL_X - 0.55;
      const z0 = WALLRUN.a0 + 0.5;
      const z1 = WALLRUN.a0 + 3.5;
      const len = Math.hypot(lineX - fromX, z1 - z0);
      const diag = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.03, len), new THREE.MeshStandardMaterial({ color: 0, emissive: lit, emissiveIntensity: 1.8 }));
      diag.position.set((fromX + lineX) / 2, DECK + 0.02, (z0 + z1) / 2);
      diag.rotation.y = Math.atan2(lineX - fromX, z1 - z0);
      b.add(diag);
      b.glow(0.16, 0.03, WALLRUN.a1 - z1, lineX, DECK, (z1 + WALLRUN.a1) / 2, lit, 1.8);
    }
    slickRoom(b, BACK, DASH.entryZ, DASH.exitZ, [DIVIDERS[6].door, DIVIDERS[5].door]);
    deckOf(DASH, BACK);
    slickLedge(b, BACK, { z0: DASH.b0, z1: DASH.b1, top: DASH.top });

    // 7: the platform you double jump onto, in a slick room; 8: the wall you climb (not slick)
    slickRoom(b, BACK, HIGH.entryZ, HIGH.exitZ, [DIVIDERS[7].door, DIVIDERS[6].door]);
    slickLedge(b, BACK, HIGH.ledge);
    const cl = CLIMB.ledge;
    b.box(BACK.x1 - BACK.x0, cl.top, cl.z0 - cl.z1, BX, 0, (cl.z0 + cl.z1) / 2, b.wallMat);
    b.glow(BACK.x1 - BACK.x0, 0.06, 0.12, BX, cl.top - 0.06, cl.z0 + 0.06, PAL.amber, 1.4);

    // 9: the superglide. Its lane: slick walls, the ledge, the pit, the landing deck across the whole bay; the other
    // lane, behind a slick wall, the optional way: stairs up to the ledge's height and a bridge over the pit
    const G = GLIDE;
    const T = cfg.slick;
    b.box(T, WH, G.entryZ - G.b1, BACK.x0 + T / 2, 0, (G.entryZ + G.b1) / 2, b.glassMat, false);
    b.slick(BACK.x0, BACK.x0 + T, G.b1, G.entryZ, 0, WH);
    b.box(SG.wall, 6, G.face - G.b0, G.laneX1 + SG.wall / 2, 0, (G.face + G.b0) / 2, b.glassMat, false);
    b.slick(G.laneX1, G.laneX1 + SG.wall, G.b0, G.face, 0, 6);
    b.glow(0.04, 0.1, G.face - G.b0, G.laneX1 - 0.02, 1.2, (G.face + G.b0) / 2, PAL.red, 1.3);
    b.box(G.laneX1 - BACK.x0, G.h, SG.top, (BACK.x0 + G.laneX1) / 2, 0, (G.face + G.edge) / 2, b.platMat);
    b.box(BACK.x1 - BACK.x0, G.h, G.b0 - G.b1, BX, 0, (G.b0 + G.b1) / 2, b.platMat);
    b.hazardFloor(G.b0, G.edge, BACK.x0, BACK.x1);
    b.glow(G.laneX1 - BACK.x0, 0.05, 0.15, (BACK.x0 + G.laneX1) / 2, G.h, G.edge + 0.1, PAL.green, 1.4);
    b.glow(BACK.x1 - BACK.x0, 0.05, 0.15, BX, G.h, G.b0 - 0.1, PAL.green, 1.4);
    const bw = BACK.x1 - G.bridgeX0;
    const bx = (G.bridgeX0 + BACK.x1) / 2;
    const rise = G.h / SG.stairs;
    for (let i = 0; i < SG.stairs; i++) b.box(bw, rise * (i + 1), 1, bx, 0, G.face + (SG.stairs - i) - 0.5, b.coverMat);
    b.box(bw, 0.3, G.face - G.b0, bx, G.h - 0.3, (G.face + G.b0) / 2, b.coverMat);
    b.glow(0.06, 0.06, G.face - G.b0, BACK.x1 - 0.2, G.h + 1.0, (G.face + G.b0) / 2, PAL.green, 1.6);
  },
};

// ---------- the steps ----------

/** what a step reads of the game each frame */
export interface StepCheck {
  pos: THREE.Vector3;
  onGround: boolean;
}

export interface Step {
  title: string;
  /** what to do; {action} is that action's key */
  text: string;
  done: (c: StepCheck) => boolean;
  /** what it says once you have fallen in a few times, or been a minute in it */
  stuck?: string;
  /** where to go now you are in its room */
  goal?: (c: StepCheck) => THREE.Vector3 | null;
}

const at = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const mid = (l: { z0: number; z1: number }) => (l.z0 + l.z1) / 2;
const doorAt = (d: Divider) => at((d.door[0] + d.door[1]) / 2, 0, d.z);
const LANE_X = (BACK.x0 + GLIDE.laneX1) / 2;

/** on a ledge's top, or past it the way the room runs */
const onOrPast = (l: Ledge, inBay: (x: number) => boolean) => (c: StepCheck) => {
  if (!inBay(c.pos.x)) return false;
  const out = l.z1 > l.z0;
  const past = out ? c.pos.z > l.z1 : c.pos.z < l.z1;
  const over = out ? c.pos.z > l.z0 - 0.2 : c.pos.z < l.z0 + 0.2;
  return past || (over && c.pos.y > l.top - 0.3);
};

export const STEPS: Step[] = [
  { title: "MOVE", text: "Walk forward to the door with {forward}, looking round as you go. You always run: there is no walking.", done: (c) => inOut(c.pos.x) && c.pos.z > MOVE_ROOM.exitZ - 3, goal: () => doorAt(DIVIDERS[1]) },
  { title: "JUMP", text: "Press {jump} to jump up onto the ledge.", done: onOrPast(JUMP.ledge, inOut), goal: () => at(OX, JUMP.ledge.top, mid(JUMP.ledge)) },
  { title: "DOUBLE JUMP", text: "Too high for one jump. Press {jump}, then {jump} again in the air: a double jump.", done: onOrPast(DOUBLE.ledge, inOut), stuck: "Jump close to the ledge, then jump again near the top of the first jump.", goal: () => at(OX, DOUBLE.ledge.top, mid(DOUBLE.ledge)) },
  { title: "MANTLE", text: "That grab at the top was a MANTLE: jump at a ledge in reach and you pull yourself up. Double jump over the pit and mantle onto the ledge.", done: onOrPast({ z0: MANTLE.b0, z1: MANTLE.b1, top: MANTLE.top }, inOut), stuck: "Jump at the pit's edge, double jump as you start to fall, and keep {forward} held into the ledge.", goal: () => at(OX, MANTLE.top, (MANTLE.b0 + MANTLE.b1) / 2) },
  {
    title: "WALL RUN",
    text: "Too far for any jump. Run up the deck along the lit line, right beside the lit wall on your left, jump at the end and keep {forward} held: you run along the wall, for up to 3 s.",
    done: (c) => inOut(c.pos.x) && c.pos.z > WALLRUN.b0,
    stuck: "Get right up against the lit wall on the deck (the lit line), jump at its end, and keep {forward} held.",
    goal: (c) => (c.pos.z < WALLRUN.a1 - 1.5 && c.pos.y < DECK + 0.6 ? at(RUN_WALL_X - 0.7, DECK, WALLRUN.a1 - 1) : at(OX, DECK, WALLRUN.b0 + 4)),
  },
  { title: "DASH", text: "Your ability is on: {ability} is DASH, a 26 m blink the way you look. Double jump off the edge, then dash at the ledge. These walls cannot be run on.", done: onOrPast({ z0: DASH.b0, z1: DASH.b1, top: DASH.top }, inBack), stuck: "Double jump first, then dash at the top of it: from a jump alone the dash leaves you under the ledge's top. Fall in and your dash is back at once.", goal: () => at(BX, DASH.top, (DASH.b0 + DASH.b1) / 2) },
  { title: "HIGH GROUND", text: "Double jump up onto the platform.", done: onOrPast(HIGH.ledge, inBack), stuck: "Jump near the platform and jump again at the top of the first.", goal: () => at(BX, HIGH.ledge.top, mid(HIGH.ledge)) },
  { title: "CLIMB", text: "Run at the wall and keep holding {forward}: you climb it, and pull yourself over the top.", done: onOrPast(CLIMB.ledge, inBack), goal: () => at(BX, CLIMB.ledge.top, mid(CLIMB.ledge)) },
  {
    title: "SUPERGLIDE",
    text: "Last, the hard one. Sprint at the ledge, and as you pull yourself up press {jump}, then {crouch} a frame later. Or take the bridge on your right: it is optional.",
    done: (c) => inBack(c.pos.x) && c.pos.z < GLIDE.b0,
    stuck: "Hard to time? Settings, Movement, Mantle boost: on, then hold {jump} through the climb up. Or take the bridge on the right.",
    goal: (c) => (c.pos.z > GLIDE.edge ? at(LANE_X, GLIDE.h, GLIDE.face - 0.3) : at(LANE_X, GLIDE.h, GLIDE.b0 - 3)),
  },
  { title: "OUT", text: "That is every move. Walk out through the door into the Movement Lab, where every station is a move to practise.", done: (c) => c.pos.z < EXIT.z - 0.6 && c.pos.x > EXIT.x0 - 1 && c.pos.x < EXIT.x1 + 1, goal: () => at((EXIT.x0 + EXIT.x1) / 2, 0, EXIT.z) },
];
/** the room your ability comes on in */
export const DASH_STEP = STEPS.findIndex((s) => s.title === "DASH");
