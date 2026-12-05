// THE CITY, drawn from its own collision.
//
// The city was laid out with a licensed art kit that this repository does not redistribute. What ships is the layout
// itself: the 145,000 boxes the movement collides with. So the city is drawn AS those boxes, every one an instance of
// a single unit cube: what you see is exactly what you can stand on, climb and run along, which for a movement game is
// the honest picture (docs/adr/0006-city-graybox.md). A grid on every face says the distances; at night the top edges
// glow in their district's colour, so every ledge a mantle or a wall run could take reads from across the street.
import * as THREE from "three";
import { loadCity, type CityData, type CityMeta } from "./citydata";
import { WORLD_SOLIDS, solidFrom, type Solid } from "../../core/solids";
import { FLOORS } from "../../core/floors";
import { ZIPLINES } from "../../core/traversal";
import { MOVE } from "../../core/movement";
import { addGrid, emissive, PAL } from "../geo";
import { neonText } from "../geo";
import type { Region } from "../region";
import { Rush } from "./rush";
import type { Spawn } from "../region";
import { solidsIn } from "../../core/solidgrid";

export { loadCity };

export interface CityRegion extends Region {
  districts: CityMeta["districts"];
  /** CITY RUSH, the checkpoint race over its roofs */
  rush: Rush;
  /** the named place or district at (x, z), or null out between them */
  placeAt(x: number, z: number): string | null;
  /** a spot to drop into a district: one of its spawns, on whatever is highest there */
  spawnIn(id: string): Spawn;
}

/** each district's colour, for its lit edges and its signs */
const DISTRICT_COLOURS: Record<string, number> = {
  c: PAL.cyan,
  n: PAL.violet,
  s: PAL.amber,
  e: PAL.magenta,
  w: PAL.green,
  ne: PAL.red,
  nw: 0xff7ab6,
  se: 0x9d7bff,
  sw: PAL.blue,
};

/** the cube every box is an instance of: unit size, its base at y = 0 so a box's matrix is its footprint and height */
function unitCube(): THREE.BoxGeometry {
  const g = new THREE.BoxGeometry(1, 1, 1);
  g.translate(0, 0.5, 0);
  return g;
}

/**
 * The city's material: the grid, and the top edges of every box lit in its district's colour. The edge is found in the
 * fragment from where the pixel sits in its box (the cube's own position, 0 to 1 up) and how big the box is (the
 * instance's scale), so the line is the same width in metres on a kerb and on a tower.
 */
function cityMaterial(): THREE.MeshStandardMaterial {
  const m = addGrid(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.82, metalness: 0.1 }), { strength: 0.14, line: 0x9fb4ff });
  const gridCompile = m.onBeforeCompile;
  m.onBeforeCompile = (shader, renderer) => {
    gridCompile(shader, renderer);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nattribute vec3 aEdge;\nvarying vec3 vEdge;\nvarying vec3 vLocal;\nvarying vec3 vSize;")
      .replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\nvEdge = aEdge;\nvLocal = position;\n#ifdef USE_INSTANCING\nvSize = vec3( length( instanceMatrix[0].xyz ), length( instanceMatrix[1].xyz ), length( instanceMatrix[2].xyz ) );\n#else\nvSize = vec3( 1.0 );\n#endif",
      );
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vEdge;\nvarying vec3 vLocal;\nvarying vec3 vSize;")
      .replace(
        "#include <emissivemap_fragment>",
        "#include <emissivemap_fragment>\nfloat toTop = ( 1.0 - vLocal.y ) * vSize.y;\nfloat toSide = min( ( 0.5 - abs( vLocal.x ) ) * vSize.x, ( 0.5 - abs( vLocal.z ) ) * vSize.z );\nfloat ew = 0.05;\nfloat edge = ( 1.0 - smoothstep( ew * 0.5, ew, toTop ) ) * ( 1.0 - smoothstep( ew * 0.5, ew, toSide ) );\nfloat rim = 1.0 - smoothstep( ew * 0.5, ew * 1.6, toTop );\ntotalEmissiveRadiance += vEdge * ( edge * 1.6 + rim * 0.06 );",
      );
  };
  m.customProgramCacheKey = () => "city-edges";
  return m;
}

/** the instanced boxes, in chunks a frustum can leave out */
function buildBoxes(d: CityData, group: THREE.Group): number {
  const b = d.boxes;
  const n = b.length / 6;
  const districts = d.meta.districts;
  const mat = cityMaterial();
  const geo = unitCube();
  // 48 m chunks: about a hundred of them, each one draw that the frustum can drop
  const CHUNK = 48;
  const buckets = new Map<string, number[]>();
  for (let i = 0; i < n; i++) {
    const cx = Math.floor((b[i * 6] + b[i * 6 + 1]) / 2 / CHUNK);
    const cz = Math.floor((b[i * 6 + 2] + b[i * 6 + 3]) / 2 / CHUNK);
    const k = `${cx},${cz}`;
    let list = buckets.get(k);
    if (!list) buckets.set(k, (list = []));
    list.push(i);
  }
  const lists = [...buckets.values()];
  const m4 = new THREE.Matrix4();
  const colour = new THREE.Color();
  const tint = new THREE.Color();
  const edge = new THREE.Color();
  let drawn = 0;
  for (const list of lists) {
    const mesh = new THREE.InstancedMesh(geo, mat, list.length);
    const edges = new Float32Array(list.length * 3);
    list.forEach((i, k) => {
      const [x0, x1, z0, z1, y0, y1] = [b[i * 6], b[i * 6 + 1], b[i * 6 + 2], b[i * 6 + 3], b[i * 6 + 4], b[i * 6 + 5]];
      m4.makeScale(Math.max(0.02, x1 - x0), Math.max(0.02, y1 - y0), Math.max(0.02, z1 - z0));
      m4.setPosition((x0 + x1) / 2, y0, (z0 + z1) / 2);
      mesh.setMatrixAt(k, m4);
      // its district: the nearest middle
      const mx = (x0 + x1) / 2;
      const mz = (z0 + z1) / 2;
      let best = districts[0];
      let bd = Infinity;
      for (const q of districts) {
        const dd = (q.x - mx) ** 2 + (q.z - mz) ** 2;
        if (dd < bd) {
          bd = dd;
          best = q;
        }
      }
      const hue = DISTRICT_COLOURS[best.id] ?? PAL.cyan;
      // the surface: a dark slate with a little of the district in it, lighter the higher it stands (the roofs read
      // over the street), and a small step between neighbours so a wall of slices is not one flat colour
      const h = Math.min(1, y1 / 60);
      const jitter = ((i * 2654435761) % 1000) / 1000;
      colour.setHex(0x434a5e).lerp(tint.setHex(hue), 0.12).offsetHSL(0, 0, h * 0.12 + jitter * 0.025);
      if (y1 - y0 < 0.6 && x1 - x0 > 3 && z1 - z0 > 3) colour.offsetHSL(0, -0.05, 0.05);
      mesh.setColorAt(k, colour);
      // lit edges on what can be stood on or run along: not on slivers, not under the street
      const big = y1 > 0.4 && Math.max(x1 - x0, z1 - z0) > 0.6;
      edge.setHex(hue).multiplyScalar(big ? 1 : 0);
      edges.set([edge.r, edge.g, edge.b], k * 3);
    });
    // each chunk its own copy of the cube, to carry its own edge colours
    mesh.geometry = geo.clone();
    mesh.geometry.setAttribute("aEdge", new THREE.InstancedBufferAttribute(edges, 3));
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
    mesh.receiveShadow = true;
    group.add(mesh);
    drawn += list.length;
  }
  return drawn;
}

export function buildCityRegion(d: CityData): CityRegion {
  const meta = d.meta;
  const group = new THREE.Group();
  group.name = "city";
  buildBoxes(d, group);

  // the street: a dark floor under it all, wide past the edge so the fog has something to swallow
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(1400, 1400), addGrid(new THREE.MeshStandardMaterial({ color: 0x14161f, roughness: 0.6, metalness: 0.2 }), { strength: 0.1, line: 0x6f7cff, major: 8 }));
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.01;
  ground.receiveShadow = true;
  group.add(ground);

  // the ropes: lit lines, each with a post at its foot
  const ropeMat = emissive(PAL.cyan, 2.6);
  for (const r of meta.ropes) {
    const a = new THREE.Vector3(...r.a);
    const b = new THREE.Vector3(...r.b);
    const m = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, a.distanceTo(b), 6), ropeMat);
    m.position.copy(a).add(b).multiplyScalar(0.5);
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
    group.add(m);
  }

  // the pads: a ring on the floor and a faint column of light over it
  const padMat = emissive(PAL.green, 2.6);
  const beamMat = new THREE.MeshBasicMaterial({ color: PAL.green, transparent: true, opacity: 0.07, depthWrite: false, side: THREE.DoubleSide });
  for (const p of meta.pads) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(1.1, 0.07, 8, 40), padMat);
    ring.rotation.x = Math.PI / 2;
    ring.position.set(p.x, (p.y ?? 0) + 0.06, p.z);
    group.add(ring);
    const tall = p.over !== undefined ? p.over - (p.y ?? 0) + 2 : 6;
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.9, tall, 20, 1, true), beamMat);
    beam.position.set(p.x, (p.y ?? 0) + tall / 2, p.z);
    group.add(beam);
  }

  // the districts' names, in neon over their streets
  for (const s of meta.signs) {
    const sign = neonText(s.text, s.h * 0.7, s.colour);
    sign.position.set(s.at[0], s.at[1], s.at[2]);
    sign.rotation.y = (s.yaw * Math.PI) / 180;
    group.add(sign);
  }

  // a moon to shade the faces, and the edges and the signs do the rest
  const moon = new THREE.DirectionalLight(0x8ea2ff, 0.55);
  moon.name = "sun";
  group.add(moon, moon.target);

  // the collision, made once and kept: entering the city again pushes the same boxes back
  const n = d.boxes.length / 6;
  const solids: Solid[] = new Array(n);
  for (let i = 0; i < n; i++) {
    const o = i * 6;
    solids[i] = solidFrom(d.boxes[o], d.boxes[o + 1], d.boxes[o + 2], d.boxes[o + 3], d.boxes[o + 4], d.boxes[o + 5]);
  }
  const ropes = meta.ropes.map((r) => ({ a: new THREE.Vector3(...r.a), b: new THREE.Vector3(...r.b) }));

  const H = meta.half;
  const centre = meta.districts.find((q) => q.id === "c") ?? meta.districts[0];
  const region: CityRegion = {
    id: "city",
    name: "THE CITY",
    group,
    bounds: { minX: -H, maxX: H, minZ: -H, maxZ: H },
    spawn: { x: centre.spawns[0][0], y: 0, z: centre.spawns[0][1], yaw: 0 },
    look: "night",
    bloom: 0.5,
    pads: meta.pads,
    fallY: -30,
    districts: meta.districts,
    rush: new Rush(group),
    mount() {
      for (let i = 0; i < solids.length; i++) WORLD_SOLIDS.push(solids[i]);
      for (const f of meta.floors) FLOORS.push(f);
      for (const r of ropes) ZIPLINES.push(r);
    },
    placeAt(x, z) {
      let best: string | null = null;
      let bd = Infinity;
      for (const p of meta.places) {
        const dd = Math.hypot(p.x - x, p.z - z);
        if (dd < p.radius && dd < bd) {
          bd = dd;
          best = p.name;
        }
      }
      if (best) return best;
      for (const q of meta.districts) {
        const dd = Math.hypot(q.x - x, q.z - z);
        if (dd < q.radius && dd < bd) {
          bd = dd;
          best = q.name;
        }
      }
      return best;
    },
    spawnIn(id) {
      const q = meta.districts.find((x) => x.id === id) ?? centre;
      const [x, z] = q.spawns[Math.floor(Math.random() * q.spawns.length)];
      // on whatever is highest there, with room to stand
      let y = 0;
      const r = MOVE.radius;
      for (const s of solidsIn(x - r, x + r, z - r, z + r)) if (s.top > y && x + r > s.minX && x - r < s.maxX && z + r > s.minZ && z - r < s.maxZ) y = s.top;
      return { x, y, z, yaw: (Math.atan2(x - q.x, z - q.z) * 180) / Math.PI };
    },
    dispose() {
      group.removeFromParent();
    },
  };
  return region;
}
