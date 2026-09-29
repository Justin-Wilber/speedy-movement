// The city's data: its collision boxes in a small binary file, and everything else (floors, ropes, pads, districts,
// signs) in JSON. Both are baked by the layout pipeline and served from public/city/.
//
// The boxes are 145,000 of them, six numbers each. As JSON that was 5.2 MB to download and a long parse on the main
// thread; as little-endian float32 it is 3.5 MB that is already the array the game wants, with no parse at all
// (docs/adr/0006-city-graybox.md).
//
//   solids.bin:  "SMB1" (4 bytes), the box count (uint32), then per box minX maxX minZ maxZ base top (float32 each)

export interface CityPad {
  x: number;
  z: number;
  dx: number;
  dz: number;
  y?: number;
  up?: number;
  over?: number;
  hold?: number;
}

export interface CityMeta {
  version: number;
  /** half the city's width: the play area is this far either way of its middle */
  half: number;
  boxes: number;
  /** where the world's floor is under y = 0 (sunken halls) */
  floors: Array<{ minX: number; maxX: number; minZ: number; maxZ: number; y: number }>;
  halls: Array<{ minX: number; maxX: number; minZ: number; maxZ: number; y: number; top: number }>;
  ropes: Array<{ a: [number, number, number]; b: [number, number, number] }>;
  pads: CityPad[];
  /** the nine districts, each with spawn spots */
  districts: Array<{ id: string; name: string; x: number; z: number; radius: number; spawns: Array<[number, number]> }>;
  /** named places inside them */
  places: Array<{ id: string; name: string; x: number; z: number; y?: number; radius: number }>;
  /** neon names over the streets */
  signs: Array<{ text: string; at: [number, number, number]; yaw: number; w: number; h: number; colour: string }>;
}

export interface CityData {
  meta: CityMeta;
  /** six floats a box: minX maxX minZ maxZ base top */
  boxes: Float32Array;
}

const MAGIC = 0x31424d53; // "SMB1", little-endian

/** the boxes out of solids.bin; throws on a file that is not one */
export function parseSolids(buf: ArrayBuffer): Float32Array {
  const view = new DataView(buf);
  if (buf.byteLength < 8 || view.getUint32(0, true) !== MAGIC) throw new Error("not a city solids file");
  const n = view.getUint32(4, true);
  if (buf.byteLength !== 8 + n * 24) throw new Error(`solids file is ${buf.byteLength} bytes, expected ${8 + n * 24}`);
  // copied out to an aligned array (the header leaves the floats at offset 8, which a Float32Array view allows, but a
  // copy lets the download's buffer go)
  return new Float32Array(buf.slice(8));
}

/** a fetch with progress, where the server says how long the file is */
async function fetchWithProgress(url: string, onBytes: (got: number, total: number) => void): Promise<ArrayBuffer> {
  const res = await fetch(url);
  if (!res.ok || !res.body) throw new Error(`${url}: ${res.status}`);
  const total = Number(res.headers.get("content-length")) || 0;
  const reader = res.body.getReader();
  const parts: Uint8Array[] = [];
  let got = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    parts.push(value);
    got += value.length;
    onBytes(got, total);
  }
  const out = new Uint8Array(got);
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out.buffer;
}

/** fetch the city's two files; `progress` hears 0 to 1 as the boxes come in */
export async function loadCity(progress?: (share: number) => void): Promise<CityData> {
  const base = import.meta.env.BASE_URL;
  const metaP = fetch(`${base}city/city.json`).then((r) => {
    if (!r.ok) throw new Error(`city.json: ${r.status}`);
    return r.json() as Promise<CityMeta>;
  });
  const bin = await fetchWithProgress(`${base}city/solids.bin`, (got, total) => progress?.(total ? got / total : 0));
  const meta = await metaP;
  const boxes = parseSolids(bin);
  if (boxes.length / 6 !== meta.boxes) throw new Error(`city.json says ${meta.boxes} boxes, solids.bin has ${boxes.length / 6}`);
  progress?.(1);
  return { meta, boxes };
}
