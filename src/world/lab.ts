// THE MOVEMENT LAB: a walled yard of stations, one move each, every number in src/config/lab.json. You spawn at its
// back wall looking down it; the training course and the time trial are through the gates behind you.
//
//   the speed strip    a mark every 10 m down the middle, and a speed trap that says your average speed between two gates
//   the slide ramp     up a stair to a deck, and down a ramp at the angle a slide gains speed on
//   superglide ledges  three ledges a mantle takes, on a runway, for the trainer
//   the tower          a rope up its face, a roof pad beside it, and a zip line from its top back down the yard
//   climb blocks       2, 4 and 8 m: a mantle, a climb, a double jump and a climb
//   the wall-run wall  one long wall, runnable both sides
//   gap decks          a storey up, a 4 m gap and a 6 m gap
//   the bounce wall    tall, with the wallbounce's green zone marked on it
import * as THREE from "three";
import cfg from "../config/lab.json";
import { WORLD_SOLIDS, solidFrom } from "../core/solids";
import { MOVE } from "../core/movement";
import { PAL, boxMesh, emissive, gridded, textPanel } from "./geo";
import { ZIPLINES } from "../core/traversal";
import { LADDERS } from "../core/traversal";
import type { Pad } from "../core/pads";
import type { Player } from "../core/player";
import type { Region } from "./region";
import { buildCourses, type Courses } from "./course/courses";

/** the speed trap's last reading, for the HUD */
export interface TrapReading {
  speed: number;
  at: number;
}

export interface Lab extends Region {
  trap: TrapReading | null;
  courses: Courses;
}

export function buildLab(): Lab {
  const group = new THREE.Group();
  group.name = "lab";
  const Y = cfg.yard;
  const floorMat = gridded(PAL.floor, 0.92, 0.18);
  const wallMat = gridded(PAL.wall, 0.8, 0.12);
  const platMat = gridded(PAL.plat, 0.8, 0.2);
  const coverMat = gridded(PAL.cover, 0.75, 0.2);

  /** a drawn and solid box, base at y */
  const solid = (w: number, h: number, d: number, x: number, y: number, z: number, mat: THREE.Material, slick = false) => {
    group.add(boxMesh(w, h, d, x, y, z, mat));
    WORLD_SOLIDS.push(solidFrom(x - w / 2, x + w / 2, z - d / 2, z + d / 2, y, y + h, slick));
  };
  /** a lit strip, drawn only */
  const glow = (w: number, h: number, d: number, x: number, y: number, z: number, color: number, k = 2) => {
    const m = boxMesh(w, h, d, x, y, z, emissive(color, k));
    m.castShadow = false;
    group.add(m);
  };
  /** a sign on a post, facing the spawn (+z) */
  const sign = (text: string, x: number, y: number, z: number, w = 3.4, h = 1.6, color = "#2ee6ff", turn = 0) => {
    const s = textPanel(text, w, h, { color });
    s.position.set(x, y, z);
    s.rotation.y = turn;
    group.add(s);
  };

  // ---------- the yard ----------
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(Y.maxX - Y.minX + 40, Y.maxZ - Y.minZ + 260), floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(0, 0, (Y.minZ + Y.maxZ) / 2 + 100);
  floor.receiveShadow = true;
  group.add(floor);
  const W = Y.wallT;
  const len = Y.maxZ - Y.minZ;
  solid(W, Y.wallH, len + W * 2, Y.minX - W / 2, 0, (Y.minZ + Y.maxZ) / 2, wallMat);
  solid(W, Y.wallH, len + W * 2, Y.maxX + W / 2, 0, (Y.minZ + Y.maxZ) / 2, wallMat);
  solid(Y.maxX - Y.minX, Y.wallH, W, 0, 0, Y.minZ - W / 2, wallMat);
  // the back wall, with three gates into the courses behind it (src/world/course/courses.ts cuts them)
  const back = buildCourses(group);
  for (const [x0, x1] of back.wallPieces(Y.minX, Y.maxX)) solid(x1 - x0, Y.wallH, W, (x0 + x1) / 2, 0, Y.maxZ + W / 2, wallMat);
  for (const [x0, x1] of back.gates) solid(x1 - x0, Y.wallH - 3.5, W, (x0 + x1) / 2, 3.5, Y.maxZ + W / 2, wallMat);
  // a lit line along the top of the walls, so the yard's edge reads from anywhere in it
  glow(Y.maxX - Y.minX, 0.12, 0.14, 0, Y.wallH - 0.12, Y.minZ + 0.05, PAL.cyan, 1.6);
  glow(0.14, 0.12, len, Y.minX + 0.05, Y.wallH - 0.12, (Y.minZ + Y.maxZ) / 2, PAL.cyan, 1.6);
  glow(0.14, 0.12, len, Y.maxX - 0.05, Y.wallH - 0.12, (Y.minZ + Y.maxZ) / 2, PAL.cyan, 1.6);

  // ---------- the speed strip ----------
  const S = cfg.strip;
  const strip = new THREE.Mesh(new THREE.PlaneGeometry(S.x1 - S.x0, S.length), gridded(0x5f6674, 0.9, 0.12));
  strip.rotation.x = -Math.PI / 2;
  strip.position.set((S.x0 + S.x1) / 2, 0.004, S.z0 - S.length / 2);
  strip.receiveShadow = true;
  group.add(strip);
  for (let d = S.every; d <= S.length; d += S.every) {
    const major = d % 50 === 0;
    glow(S.x1 - S.x0, 0.01, major ? 0.3 : 0.12, (S.x0 + S.x1) / 2, 0.005, S.z0 - d, major ? PAL.amber : PAL.white, major ? 1.4 : 0.6);
    const n = textPanel(`${d} m`, 1.6, 0.7, { color: major ? "#ffb020" : "#9aa3b2", back: "rgba(0,0,0,0)" });
    n.rotation.x = -Math.PI / 2;
    n.position.set(S.x1 + 1.1, 0.01, S.z0 - d);
    group.add(n);
  }
  // the trap's two gates: a lit arch at each
  for (const z of S.trap) {
    for (const x of [S.x0 - 0.2, S.x1 + 0.2]) glow(0.16, 3.2, 0.16, x, 0, z, PAL.magenta, 2.2);
    glow(S.x1 - S.x0 + 0.56, 0.16, 0.16, (S.x0 + S.x1) / 2, 3.2, z, PAL.magenta, 2.2);
  }
  sign("SPEED STRIP\nA mark every 10 m. Run through the two pink gates: the trap reads your average speed between them.", S.x0 - 2.4, 2.6, S.z0 - 1, 3.6, 1.7, "#ff4fd8");

  // ---------- the slide ramp ----------
  const R = cfg.ramp;
  const rw = R.x1 - R.x0;
  const rx = (R.x0 + R.x1) / 2;
  const run = R.h / Math.tan((R.slope * Math.PI) / 180);
  // the deck, and a stair up to it from the far side, each rise under a step's height so it is walked
  solid(rw, R.h, R.deck, rx, 0, R.top - R.deck / 2, platMat);
  const rise = 0.5;
  const steps = Math.ceil(R.h / rise);
  for (let i = 0; i < steps; i++) solid(rw, Math.min(R.h, rise * (i + 1)), 1, rx, 0, R.top - R.deck - (steps - i) + 0.5, coverMat);
  // the ramp: drawn as one slab, solid as thin steps (each under a step's height, so a slide runs down it)
  {
    const slab = new THREE.Mesh(new THREE.BoxGeometry(rw, 0.3, R.h / Math.sin((R.slope * Math.PI) / 180)), platMat);
    slab.position.set(rx, R.h / 2 - 0.15, R.top + run / 2);
    slab.rotation.x = (R.slope * Math.PI) / 180;
    slab.castShadow = slab.receiveShadow = true;
    group.add(slab);
    for (let i = 0; i < R.steps; i++) {
      const t0 = i / R.steps;
      WORLD_SOLIDS.push(solidFrom(R.x0, R.x1, R.top + run * t0, R.top + run * ((i + 1) / R.steps), 0, R.h * (1 - t0)));
    }
    glow(rw, 0.06, 0.12, rx, R.h - 0.03, R.top + 0.06, PAL.green, 1.6);
  }
  sign(`SLIDE RAMP\nUp the stair, run off the deck and crouch: a ${R.slope.toFixed(1)} degree ramp, where a slide gains speed.`, R.x0 - 1.3, 2.4, R.top + run + 2, 3.4, 1.6, "#7ddc8a", -Math.PI / 2);

  // ---------- superglide ledges ----------
  const L = cfg.ledges;
  const lx = (L.x0 + L.x1) / 2;
  L.at.forEach((z, i) => {
    solid(L.x1 - L.x0, L.heights[i], L.depth, lx, 0, z - L.depth / 2, coverMat);
    glow(L.x1 - L.x0, 0.05, 0.1, lx, L.heights[i] - 0.05, z + 0.05, PAL.amber, 1.6);
  });
  sign("SUPERGLIDE\nSprint at a ledge and jump. At the very end of the mantle: jump, then crouch one frame later. The bar on screen times it.", lx, 2.6, L.runFrom + 2, 4.2, 1.9, "#ffb020");

  // ---------- the tower: a rope up its face and a zip line down the yard ----------
  const T = cfg.tower;
  const tx = (T.x0 + T.x1) / 2;
  solid(T.x1 - T.x0, T.h, T.z1 - T.z0, tx, 0, (T.z0 + T.z1) / 2, wallMat);
  glow(T.x1 - T.x0, 0.12, 0.14, tx, T.h - 0.12, T.z1 + 0.05, PAL.violet, 2);
  const ropeMat = emissive(PAL.cyan, 2.4);
  const ropeBetween = (a: THREE.Vector3, b: THREE.Vector3) => {
    const len = a.distanceTo(b);
    const m = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, len, 6), ropeMat);
    m.position.copy(a).add(b).multiplyScalar(0.5);
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
    group.add(m);
    ZIPLINES.push({ a: a.clone(), b: b.clone() });
  };
  // the rope up the face, from hand height off the floor to over the top's edge
  const ropeFoot = new THREE.Vector3(T.rope[0], MOVE.ziplineHang - 0.2, T.rope[1]);
  const ropeTop = new THREE.Vector3(T.rope[0], T.h + MOVE.ziplineHang * 0.9, T.rope[1]);
  ropeBetween(ropeFoot, ropeTop);
  // the zip line off the top, back down the yard
  const zipFrom = new THREE.Vector3(T.x1 - 1, T.h + MOVE.ziplineHang, T.z1 - 1);
  const zipTo = new THREE.Vector3(...(T.zipTo as [number, number, number]));
  ropeBetween(zipFrom, zipTo);
  for (const p of [zipFrom, zipTo]) solid(0.3, p.y + 0.3 - (p === zipFrom ? T.h : 0), 0.3, p.x, p === zipFrom ? T.h : 0, p.z, emissive(PAL.cyan, 1.2));
  sign("THE TOWER\nE on the rope rides it up. From the top, the zip line back down the yard: E to grab, jump or crouch to let go.", tx, 3.2, T.z1 + 0.06, 4.4, 1.8, "#2ee6ff");

  // the roof pad beside the tower: up its column, and across onto the roof once you are over its edge
  const pads: Pad[] = [];
  {
    const [px, pz] = cfg.tower.pad;
    const g = MOVE.gravity;
    const up = Math.sqrt(2 * g * (cfg.tower.h + 1.6));
    pads.push({ x: px, z: pz, y: 0, up, dx: -4.6, dz: 0, over: cfg.tower.h + 0.4 });
    const ring = new THREE.Mesh(new THREE.TorusGeometry(1.1, 0.07, 8, 40), emissive(PAL.green, 2.6));
    ring.rotation.x = Math.PI / 2;
    ring.position.set(px, 0.06, pz);
    group.add(ring);
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.9, cfg.tower.h + 2, 24, 1, true), new THREE.MeshBasicMaterial({ color: PAL.green, transparent: true, opacity: 0.08, depthWrite: false, side: THREE.DoubleSide }));
    beam.position.set(px, (cfg.tower.h + 2) / 2, pz);
    group.add(beam);
  }

  // ---------- climb blocks ----------
  const C = cfg.climbs;
  C.xs.forEach((x, i) => {
    const h = C.heights[i];
    solid(C.w, h, C.d, x, 0, C.z, wallMat);
    glow(C.w, 0.08, 0.1, x, h - 0.2, C.z + C.d / 2 + 0.05, PAL.cyan, 2);
    const n = textPanel(`${h} m`, 1.4, 0.6, { color: "#2ee6ff" });
    n.position.set(x, Math.min(h - 0.6, 1.4), C.z + C.d / 2 + 0.03);
    group.add(n);
  });
  // a ladder on the storey block: rungs that say "climb here" (the climb is the ordinary wall climb)
  {
    const x = C.xs[cfg.ladder.block];
    const h = C.heights[cfg.ladder.block];
    const z = C.z + C.d / 2;
    LADDERS.push({ x, z, nx: 0, nz: 1, base: 0, top: h, width: 0.6 });
    const rail = emissive(PAL.amber, 1.2);
    for (const s of [-0.28, 0.28]) group.add(boxMesh(0.05, h + 0.9, 0.05, x + s, 0, z + 0.06, rail));
    for (let y = 0.3; y < h + 0.6; y += 0.3) group.add(boxMesh(0.56, 0.03, 0.03, x, y, z + 0.06, rail));
  }
  sign("CLIMB\n2 m: a mantle. 4 m: run at it and hold forward. 8 m: double jump, then climb.", C.xs[1], 2.6, C.z + C.d / 2 + 4, 3.6, 1.6);

  // ---------- the wall-run wall ----------
  const WR = cfg.wall;
  solid(WR.t, WR.h, WR.z0 - WR.z1, WR.x, 0, (WR.z0 + WR.z1) / 2, wallMat);
  for (const side of [-1, 1]) glow(0.04, 0.1, WR.z0 - WR.z1, WR.x + side * (WR.t / 2 + 0.02), 2.2, (WR.z0 + WR.z1) / 2, PAL.blue, 2);
  sign("WALL RUN\nJump at the wall running along it and hold forward. Jump to kick off. Either side.", WR.x - 2.6, 2.6, WR.z0 + 1.5, 3.4, 1.6, "#3b8bff");

  // ---------- gap decks ----------
  const G = cfg.gaps;
  const gx = (G.x0 + G.x1) / 2;
  for (const [z0, z1] of G.decks) {
    solid(G.x1 - G.x0, G.y, z0 - z1, gx, 0, (z0 + z1) / 2, platMat);
    glow(G.x1 - G.x0, 0.05, 0.12, gx, G.y, z1 + 0.06, PAL.green, 1.6);
  }
  // a stair up to the first deck, each rise under a step's height
  for (let i = 0; i < Math.ceil(G.y / 0.5); i++) solid(G.x1 - G.x0, 0.5 * (i + 1), 1, gx, 0, G.stairFrom - i - 0.5, coverMat);
  sign("GAPS\nA storey up: 4 m (a jump), then 6 m (a double jump).", G.x0 - 1.5, 2.4, G.stairFrom - 3, 3.2, 1.4, "#7ddc8a", -Math.PI / 2);

  // ---------- the bounce wall ----------
  const B = cfg.bounce;
  solid(B.x1 - B.x0, B.h, B.z1 - B.z0, (B.x0 + B.x1) / 2, 0, (B.z0 + B.z1) / 2, wallMat);
  // the green zone's top over the floor after a ground jump: where a jump off the climb still gets its full bounce
  const greenTop = MOVE.jumpHeight + MOVE.climbGreenZoneTop;
  glow(B.x1 - B.x0, 0.06, 0.08, (B.x0 + B.x1) / 2, greenTop, B.z1 + 0.04, PAL.green, 2.2);
  sign("WALLBOUNCE\nJump and climb, then jump off before the green line: height and distance. Above it, only a push.", (B.x0 + B.x1) / 2, 4.8, B.z1 + 0.05, 4, 1.7, "#7ddc8a");

  // ---------- light ----------
  const sun = new THREE.DirectionalLight(0xffe2c4, 2.6);
  sun.name = "sun";
  sun.castShadow = true;
  sun.shadow.mapSize.set(4096, 4096);
  const c = sun.shadow.camera;
  c.left = -130;
  c.right = 130;
  c.top = 130;
  c.bottom = -130;
  c.near = 1;
  c.far = 400;
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.035;
  group.add(sun, sun.target);

  // the speed trap
  let trapIn: number | null = null;
  let lastZ = Infinity;
  // what the lab put into the world, kept so a later visit puts the same boxes, ropes and ladders back (mount)
  const solids = WORLD_SOLIDS.slice();
  const ropes = ZIPLINES.slice();
  const ladders = LADDERS.slice();
  let built = true;
  const region: Lab = {
    id: "lab",
    name: "THE MOVEMENT LAB",
    group,
    bounds: { minX: Y.minX, maxX: Y.maxX, minZ: Y.minZ, maxZ: 212 },
    spawn: { x: cfg.spawn.x, y: 0, z: cfg.spawn.z, yaw: cfg.spawn.yaw },
    look: "dusk",
    bloom: 0.45,
    pads,
    fallY: -20,
    trap: null,
    courses: back,
    update(now: number, _dt: number, p: Player) {
      // the speed trap: the time between crossing its two gates in the strip's lane
      const z = p.pos.z;
      const inLane = p.pos.x > S.x0 - 1 && p.pos.x < S.x1 + 1;
      const [g0, g1] = S.trap;
      if (inLane && lastZ > g0 && z <= g0) trapIn = now;
      if (inLane && trapIn !== null && lastZ > g1 && z <= g1) {
        const t = now - trapIn;
        // (both gates in one frame is a teleport, not a run: it read 10,000 m/s)
        if (t > 0.1) region.trap = { speed: (g0 - g1) / t, at: now };
        trapIn = null;
      }
      if (!inLane) trapIn = null;
      lastZ = z;
    },
    mount() {
      // (on the first visit they are in already: building the lab put them there)
      if (built) {
        built = false;
        return;
      }
      WORLD_SOLIDS.push(...solids);
      ZIPLINES.push(...ropes);
      LADDERS.push(...ladders);
    },
    dispose() {
      group.removeFromParent();
    },
  };
  return region;
}

/** aim the lab's sun along a look's direction, its shadow box over the yard */
export function placeSun(group: THREE.Group, dir: [number, number, number]): void {
  const sun = group.getObjectByName("sun") as THREE.DirectionalLight | undefined;
  if (!sun) return;
  const centre = new THREE.Vector3(0, 0, -40);
  sun.position.set(...dir).normalize().multiplyScalar(180).add(centre);
  sun.target.position.copy(centre);
}
