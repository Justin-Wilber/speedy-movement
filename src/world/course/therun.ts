// THE RUN: the time trial behind the lab's left-hand gate (src/config/therun.json). Nine rooms, out and back. Out up
// the left half (facing +z): jump a low wall, slide a vent, climb a wall no jump tops and slide its ramp, double jump a
// gap, wall run a pit no jump crosses. Round the far end and back down the other half (facing -z): superglide a gap off
// a ledge (or drop into its pit and climb out, the slow way), weave the pillars, double jump onto high ground and round
// a screen, and sprint to the gold line by the start.
//
// Facing +z, +x is on your LEFT; facing -z (the way back), on your right.
import * as THREE from "three";
import cfg from "../../config/therun.json";
import tutorialCfg from "../../config/tutorial.json";
import { PAL } from "../geo";
import { GLIDE_GAP, slickRoom, slickLedge, type Ledge } from "./tutorial";
import type { CourseLayout, Divider, Hazard, Room } from "./course";

/** where the course's x = 0 is in the world: its gate is at x -23.5 to -19.5 */
export const RUN_X = -21.5;
export const OUT = { x0: cfg.out[0], x1: cfg.out[1] };
export const BACK = { x0: cfg.back[0], x1: cfg.back[1] };
export const TURN_Z = cfg.turnZ;
const WH = cfg.wallH;
const DOOR = cfg.door;
export const DECK = cfg.deck;
export const FALL_Y = cfg.deck - cfg.fallBelow;
const cm = (x: number) => Math.round(x * 100) / 100;
export const inOut = (x: number) => x > OUT.x0 && x < OUT.x1;
export const inBack = (x: number) => x > BACK.x0 && x < BACK.x1;
export const OX = (OUT.x0 + OUT.x1) / 2;
export const BX = (BACK.x0 + BACK.x1) / 2;

const nearOut: [number, number] = [OUT.x0 + 1, OUT.x0 + 1 + DOOR];
const farOut: [number, number] = [OUT.x1 - 1 - DOOR, OUT.x1 - 1];
const nearBack: [number, number] = [BACK.x1 - 1 - DOOR, BACK.x1 - 1];
const farBack: [number, number] = [BACK.x0 + 1, BACK.x0 + 1 + DOOR];
const mid = (d: [number, number]) => (d[0] + d[1]) / 2;

export interface PitRoom {
  entryZ: number;
  s0: number;
  a0: number;
  a1: number;
  b0: number;
  b1: number;
  exitZ: number;
}
function pitRoom(entryZ: number, pit: number, landing: number, exitZ: number): PitRoom {
  const s0 = entryZ + 1;
  const a0 = s0 + 2;
  const a1 = a0 + cfg.runUp;
  const b0 = cm(a1 + pit);
  return { entryZ, s0, a0, a1, b0, b1: cm(b0 + landing), exitZ };
}

// ---- the way out, facing +z
const B = cfg.breach;
export const BREACH = { entryZ: cfg.start, wall: { z0: cfg.start + B.at, z1: cfg.start + B.at + B.d, top: B.h } as Ledge, exitZ: cfg.start + B.length };
const V = cfg.vent;
export const VENT = (() => {
  const entryZ = BREACH.exitZ;
  const slot: [number, number] = [mid(farOut) - V.slotW / 2, mid(farOut) + V.slotW / 2];
  return { entryZ, z0: entryZ + V.at, z1: entryZ + V.at + V.depth, slot, h: V.slot, exitZ: entryZ + V.length };
})();
const Cl = cfg.climb;
export const CLIMB = (() => {
  const entryZ = VENT.exitZ;
  const wall: Ledge = { z0: entryZ + Cl.at, z1: entryZ + Cl.at + Cl.depth, top: Cl.height };
  const angle = (Cl.slope * Math.PI) / 180;
  return { entryZ, wall, angle, rampEnd: cm(wall.z1 + Cl.height / Math.tan(angle)), exitZ: entryZ + Cl.length };
})();
export const GAP = pitRoom(CLIMB.exitZ, cfg.gap.pit, cfg.gap.landing - 0.5, CLIMB.exitZ + 3 + cfg.runUp + cfg.gap.pit + cfg.gap.landing);
export const WALLRUN = pitRoom(GAP.exitZ, cfg.wallRun.pit, cfg.wallRun.landing, TURN_Z);
export const RUN_WALL_X = OUT.x1;

// ---- the way back, facing -z
const SG = tutorialCfg.superglide;
export const GLIDE = (() => {
  const entryZ = TURN_Z;
  const face = entryZ - SG.runUp;
  const edge = cm(face - SG.top);
  const b0 = cm(edge - GLIDE_GAP);
  return { entryZ, face, edge, b0, b1: cm(b0 - cfg.superglide.landing), h: SG.ledge, exitZ: entryZ - cfg.superglide.length };
})();
const X = cfg.slalom;
export const SLALOM = { entryZ: GLIDE.exitZ, exitZ: GLIDE.exitZ - X.length };
const H = cfg.high;
export const HIGH = {
  entryZ: SLALOM.exitZ,
  ledge: { z0: SLALOM.exitZ - H.at, z1: SLALOM.exitZ - H.at - H.depth, top: H.height } as Ledge,
  screenZ: SLALOM.exitZ - H.screenAt,
  screenX1: BACK.x1 - H.gapW,
  exitZ: SLALOM.exitZ - H.length,
};
export const FINAL = { entryZ: HIGH.exitZ, exitZ: HIGH.exitZ - cfg.final.length };
export const FINISH_Z = FINAL.exitZ + cfg.finishAt;
export const BACK_EXIT = { z: FINAL.exitZ, door: nearBack };

const outSpan: [number, number] = [OUT.x0, OUT.x1];
const backSpan: [number, number] = [BACK.x0, BACK.x1];
export const DIVIDERS: Divider[] = [
  { z: BREACH.entryZ, door: nearOut, span: outSpan },
  { z: VENT.entryZ, door: farOut, span: outSpan },
  { z: CLIMB.entryZ, door: nearOut, span: outSpan },
  { z: GAP.entryZ, door: farOut, span: outSpan },
  { z: WALLRUN.entryZ, door: farOut, span: outSpan },
  { z: GLIDE.entryZ, door: nearBack, span: backSpan, facing: -1 },
  { z: SLALOM.entryZ, door: farBack, span: backSpan, facing: -1 },
  { z: HIGH.entryZ, door: nearBack, span: backSpan, facing: -1 },
  { z: FINAL.entryZ, door: farBack, span: backSpan, facing: -1 },
  { z: BACK_EXIT.z, door: BACK_EXIT.door, span: backSpan, facing: -1 },
];

const intoOut = (entryZ: number) => (x: number, _y: number, z: number) => inOut(x) && z > entryZ + 0.7;
// (a back room's far end too: the back half runs on into the start area, where every back room's trigger was met at
// once, and a run started there entered all four in the frame it began)
const intoBack = (entryZ: number, exitZ: number) => (x: number, _y: number, z: number) => inBack(x) && z < entryZ - 0.7 && z > exitZ;
/** a room's tip on the wall you came in by, over its door, facing into the room */
const tipOut = (entryZ: number) => ({ x: OX, y: 5.4, z: entryZ + 0.51, rotY: 0 });
const tipBack = (entryZ: number) => ({ x: BX, y: 5.4, z: entryZ - 0.51, rotY: Math.PI });
const tip = (name: string, body: string) => `${name}\n${body}`;

export const ROOMS: Room[] = [
  { name: "BREACH", entryZ: BREACH.entryZ, tipAt: tipOut(BREACH.entryZ), tip: tip("BREACH", "Sprint and jump the low wall. Out through the left-hand door."), trigger: intoOut(BREACH.entryZ) },
  { name: "VENT", entryZ: VENT.entryZ, tipAt: tipOut(VENT.entryZ), tip: tip("VENT", "The slot ahead is 1.25 m high. Sprint, crouch to slide, and stay down until you are through. Out right."), trigger: intoOut(VENT.entryZ) },
  { name: "CLIMB", entryZ: CLIMB.entryZ, tipAt: tipOut(CLIMB.entryZ), tip: tip("CLIMB", "No jump gets up 6.5 m. Run at the wall and keep holding forward: you climb it. Slide down the ramp for speed. Out left."), trigger: intoOut(CLIMB.entryZ) },
  { name: "GAP", entryZ: GAP.entryZ, tipAt: tipOut(GAP.entryZ), tip: tip("GAP", "Too far for one jump: double jump across, the second as the first tops out (a slide jump makes it too). The glass takes no wall run. Out left."), trigger: intoOut(GAP.entryZ) },
  { name: "WALL RUN", entryZ: WALLRUN.entryZ, tipAt: tipOut(WALLRUN.entryZ), tip: tip("WALL RUN", "No jump crosses this pit. Run the deck beside the lit wall on your left, jump at it from the end and keep holding forward."), trigger: intoOut(WALLRUN.entryZ) },
  { name: "SUPERGLIDE", entryZ: GLIDE.entryZ, tipAt: tipBack(GLIDE.entryZ), tip: tip("SUPERGLIDE", "Mantle up the ledge; at the very end, jump, then crouch one frame later, and clear the gap. Miss it and climb out of the pit, the slow way. Out left."), trigger: intoBack(GLIDE.entryZ, GLIDE.exitZ) },
  { name: "SLALOM", entryZ: SLALOM.entryZ, tipAt: tipBack(SLALOM.entryZ), tip: tip("SLALOM", "Slide and weave between the pillars: a slide steers. Out right."), trigger: intoBack(SLALOM.entryZ, SLALOM.exitZ) },
  { name: "HIGH GROUND", entryZ: HIGH.entryZ, tipAt: tipBack(HIGH.entryZ), tip: tip("HIGH GROUND", "Double jump onto the platform, drop off its far side and round the screen by the right-hand wall. Out left."), trigger: intoBack(HIGH.entryZ, HIGH.exitZ) },
  { name: "FINAL", entryZ: FINAL.entryZ, tipAt: tipBack(FINAL.entryZ), tip: tip("FINAL SPRINT", "Slide, hop and cross the gold line."), trigger: intoBack(FINAL.entryZ, FINAL.exitZ) },
];

/** the pits: below the fall line over one and you are back at its door (the superglide's pit is no hazard) */
const HAZARDS: Hazard[] = [GAP, WALLRUN].map((r, i) => ({ minZ: r.a1, maxZ: r.b0, minX: OUT.x0, maxX: OUT.x1, fallY: FALL_Y, respawn: new THREE.Vector3(mid(DIVIDERS[3 + i].door), 0, r.entryZ + 1.5), yaw: 180 }));

/** points through every room, start line to finish (course x): the tests walk them */
export const RUN_ROUTE: Array<[number, number, number]> = [
  [mid(nearOut), 0, 11],
  [mid(nearOut), 0, BREACH.entryZ + 2],
  [mid(farOut), 0, VENT.entryZ + 2],
  [mid(nearOut), 0, CLIMB.entryZ + 2],
  [mid(farOut), 0, GAP.entryZ + 1.5],
  [mid(farOut), 0, WALLRUN.entryZ + 1.5],
  [mid(nearBack), 0, GLIDE.entryZ - 2],
  [mid(farBack), 0, SLALOM.entryZ - 2],
  [mid(nearBack), 0, HIGH.entryZ - 2],
  [mid(farBack), 0, FINAL.entryZ - 2],
  [mid(nearBack), 0, FINISH_Z - 1],
];

const R = cfg.ranks;

export const THE_RUN: CourseLayout = {
  id: "therun",
  title: "THE RUN",
  x: RUN_X,
  wallH: WH,
  out: OUT,
  back: BACK,
  farZ: cfg.farZ,
  startZ: 12,
  finish: { z: FINISH_Z, span: backSpan },
  ranks: [
    ["S", R.S],
    ["A", Math.round(R.S * R.a * 2) / 2],
    ["B", Math.round(R.S * R.b * 2) / 2],
    ["C", Infinity],
  ],
  rooms: ROOMS,
  dividers: DIVIDERS,
  hazards: HAZARDS,
  startPose: { x: mid(nearOut), z: 10.6, yaw: 180 },
  sign: "THE RUN\nCross the green line to start the clock and the gold line to stop it: out up the left side, round the far end, and back down the other side to finish here. The dark glass walls take no wall run.\n\nEvery room's fastest way is written over the door you came in by. R restarts.",
  signAt: { x: BACK.x0 + 0.51, z: 15 },
  build(b) {
    const w = OUT.x1 - OUT.x0;
    // between the halves, from the start area to the turn: one wall, the full height
    b.box(OUT.x0 - BACK.x1, WH, TURN_Z - (cfg.start - 0.5), (BACK.x1 + OUT.x0) / 2, 0, (cfg.start - 0.5 + TURN_Z) / 2, b.wallMat);

    // 1: the low wall, and a box past it
    b.box(w, BREACH.wall.top, BREACH.wall.z1 - BREACH.wall.z0, OX, 0, (BREACH.wall.z0 + BREACH.wall.z1) / 2, b.coverMat);
    b.box(1.6, 1.3, 1.6, 9, 0, BREACH.wall.z1 + 3.5, b.coverMat);

    // 2: the vent, a block across the half with the slot through it at crouch height
    {
      const [s0, s1] = VENT.slot;
      const d = VENT.z1 - VENT.z0;
      const zc = (VENT.z0 + VENT.z1) / 2;
      if (s0 > OUT.x0) b.box(s0 - OUT.x0, WH, d, (OUT.x0 + s0) / 2, 0, zc, b.wallMat);
      if (s1 < OUT.x1) b.box(OUT.x1 - s1, WH, d, (s1 + OUT.x1) / 2, 0, zc, b.wallMat);
      b.box(s1 - s0, WH - VENT.h, d, (s0 + s1) / 2, VENT.h, zc, b.wallMat);
      b.glow(s1 - s0, 0.06, 0.04, (s0 + s1) / 2, VENT.h - 0.06, VENT.z0 - 0.02, PAL.amber);
    }

    // 3: the wall to climb, its top edge lit, and the ramp down its far side: drawn as one slab, solid as steps (each
    // under a step's height, so a body slides down it rather than dropping off each)
    {
      const c = CLIMB.wall;
      b.box(w, c.top, c.z1 - c.z0, OX, 0, (c.z0 + c.z1) / 2, b.wallMat);
      b.glow(w, 0.06, 0.12, OX, c.top - 0.06, c.z0 - 0.06, PAL.amber, 1.4);
      const run = CLIMB.rampEnd - c.z1;
      const len = c.top / Math.sin(CLIMB.angle);
      const ramp = new THREE.Mesh(new THREE.BoxGeometry(w, 0.3, len), b.platMat);
      ramp.position.set(OX, c.top / 2 - 0.15, c.z1 + run / 2);
      ramp.rotation.x = CLIMB.angle;
      ramp.receiveShadow = ramp.castShadow = true;
      b.add(ramp);
      const STEPS = 40;
      for (let i = 0; i < STEPS; i++) {
        const t0 = i / STEPS;
        b.solid(OUT.x0, OUT.x1, c.z1 + run * t0, c.z1 + run * ((i + 1) / STEPS), 0, c.top * (1 - t0));
      }
    }

    // 4 and 5: a step up, the deck, the pit, the landing deck; 4's in slick glass, 5's beside the lit wall
    const deckOf = (r: PitRoom) => {
      b.box(w, cfg.step, r.a0 - r.s0, OX, 0, (r.s0 + r.a0) / 2, b.platMat);
      b.box(w, DECK, r.a1 - r.a0, OX, 0, (r.a0 + r.a1) / 2, b.platMat);
      b.hazardFloor(r.a1, r.b0, OUT.x0, OUT.x1);
      b.glow(w, 0.05, 0.15, OX, DECK, r.a1 - 0.1, PAL.green, 1.4);
      b.box(w, DECK, r.b1 - r.b0, OX, 0, (r.b0 + r.b1) / 2, b.platMat);
      b.glow(w, 0.05, 0.15, OX, DECK, r.b0 + 0.1, PAL.green, 1.4);
    };
    slickRoom(b, OUT, GAP.entryZ, GAP.exitZ, [DIVIDERS[3].door, DIVIDERS[4].door], cfg.slick, WH);
    deckOf(GAP);
    deckOf(WALLRUN);
    const lit = parseInt(cfg.wallRun.lit.slice(1), 16);
    b.glow(0.04, 0.12, WALLRUN.b0 - WALLRUN.a1 + 6, RUN_WALL_X - 0.03, DECK + 2.2, (WALLRUN.a1 + WALLRUN.b0) / 2, lit, 1.6);

    // 6: the superglide, in slick glass: the ledge, the pit (no hazard: the slow way is out up its far side), the deck
    const G = GLIDE;
    const bw = BACK.x1 - BACK.x0;
    slickRoom(b, BACK, G.exitZ, G.entryZ, [DIVIDERS[6].door, DIVIDERS[5].door], cfg.slick, WH);
    b.box(bw, G.h, G.face - G.edge, BX, 0, (G.face + G.edge) / 2, b.platMat);
    b.box(bw, G.h, G.b0 - G.b1, BX, 0, (G.b0 + G.b1) / 2, b.platMat);
    b.glow(bw, 0.06, 0.12, BX, G.h - 0.06, G.face + 0.06, PAL.amber, 1.4);
    b.glow(bw, 0.05, 0.15, BX, G.h, G.edge + 0.1, PAL.green, 1.4);
    b.glow(bw, 0.05, 0.15, BX, G.h, G.b0 - 0.1, PAL.green, 1.4);

    // 7: the pillars
    for (const [x, z] of X.pillars) {
      b.box(1.2, X.pillarH, 1.2, x, 0, z, b.coverMat);
      b.glow(1.24, 0.06, 1.24, x, X.pillarH - 0.06, z, PAL.violet, 1.6);
    }

    // 8: the slick platform across the half, and the screen past it, the gap by the middle wall
    slickLedge(b, BACK, HIGH.ledge);
    b.box(HIGH.screenX1 - BACK.x0, H.screenH, 0.5, (BACK.x0 + HIGH.screenX1) / 2, 0, HIGH.screenZ, b.coverMat);
    b.glow(HIGH.screenX1 - BACK.x0, 0.05, 0.52, (BACK.x0 + HIGH.screenX1) / 2, H.screenH - 0.05, HIGH.screenZ, PAL.amber, 1.2);
  },
};
