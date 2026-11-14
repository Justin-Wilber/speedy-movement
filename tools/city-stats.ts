// Numbers about the city, read off its baked data: how many boxes, how much of it can be stood on at each height, the
// ropes and pads, and each district's share. `npm run city:stats`. A layout change is judged by these before anyone
// looks at a picture of it: a new roof tier shows as standable area at its height, a lost bridge as a district's drop.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parseSolids, type CityMeta } from "../src/world/city/citydata";

const dir = join(import.meta.dirname, "..", "public", "city");
const meta = JSON.parse(readFileSync(join(dir, "city.json"), "utf8")) as CityMeta;
const bin = readFileSync(join(dir, "solids.bin"));
const b = parseSolids(bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength));
const n = b.length / 6;

/** standable top area by height band, square metres (tops at least a body wide either way) */
const bands = [0.5, 4, 8, 16, 32, 64, 1000];
const area = new Array(bands.length).fill(0);
let tallest = 0;
for (let i = 0; i < n; i++) {
  const w = b[i * 6 + 1] - b[i * 6];
  const d = b[i * 6 + 3] - b[i * 6 + 2];
  const top = b[i * 6 + 5];
  tallest = Math.max(tallest, top);
  if (w < 0.82 || d < 0.82 || top < 0.25) continue;
  const k = bands.findIndex((h) => top < h);
  area[k] += w * d;
}

const ropeLen = meta.ropes.reduce((s, r) => s + Math.hypot(r.b[0] - r.a[0], r.b[1] - r.a[1], r.b[2] - r.a[2]), 0);
console.log(`THE CITY: ${n.toLocaleString()} boxes over ${meta.half * 2} m square, tallest top ${tallest.toFixed(1)} m`);
console.log(`ropes ${meta.ropes.length} (${ropeLen.toFixed(0)} m of rope), pads ${meta.pads.length}, districts ${meta.districts.length}, named places ${meta.places.length}`);
console.log("standable area by height (tops at least a body wide):");
let lo = 0.25;
bands.forEach((h, k) => {
  console.log(`  ${String(lo).padStart(5)} to ${h === 1000 ? " top" : String(h).padStart(4)} m  ${Math.round(area[k]).toLocaleString().padStart(8)} m2`);
  lo = h;
});
for (const d of meta.districts) {
  let c = 0;
  for (let i = 0; i < n; i++) {
    const mx = (b[i * 6] + b[i * 6 + 1]) / 2;
    const mz = (b[i * 6 + 2] + b[i * 6 + 3]) / 2;
    if (Math.hypot(mx - d.x, mz - d.z) < d.radius) c++;
  }
  console.log(`  ${d.name.padEnd(12)} ${c.toLocaleString().padStart(7)} boxes within ${d.radius} m`);
}
