// Every config file meets its contract (src/config/schemas.ts) and the rules all of them share: a top-level _note saying
// why the numbers are what they are, every underscore key a note, every number finite. A config typo then fails CI
// with the file, the field and the reason, instead of loading and playing wrong.
import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { SCHEMAS } from "../src/config/schemas";

const dir = join(__dirname, "..", "src", "config");
const files = readdirSync(dir).filter((f) => f.endsWith(".json"));
const read = (f: string) => JSON.parse(readFileSync(join(dir, f), "utf8")) as Record<string, unknown>;

/** every value in a config, with its path, so a failure names the field */
function* walk(v: unknown, path: string): Generator<[string, unknown]> {
  yield [path, v];
  if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) yield* walk(x, `${path}.${k}`);
}

describe("every config file", () => {
  it.each(files)("%s says why: a top-level _note", (f) => {
    expect(typeof read(f)._note).toBe("string");
    expect((read(f)._note as string).length).toBeGreaterThan(40);
  });

  it.each(files)("%s: every underscore key is a note, every number finite", (f) => {
    for (const [path, v] of walk(read(f), f)) {
      const key = path.split(".").pop()!;
      if (key.startsWith("_")) expect(typeof v, path).toBe("string");
      if (typeof v === "number") expect(Number.isFinite(v), path).toBe(true);
    }
  });

  it("each schema's file exists", () => {
    for (const f of Object.keys(SCHEMAS)) expect(files).toContain(f);
  });
});

describe("each config file meets its contract", () => {
  it.each(Object.keys(SCHEMAS))("%s", (f) => {
    const r = SCHEMAS[f].safeParse(read(f));
    expect(r.success, r.success ? "" : r.error.issues.map((i) => `${i.path.join(".") || "(file)"}: ${i.message}`).join("; ")).toBe(true);
  });
});

describe("the contracts catch what they are for", () => {
  // each a fault a hand-edit could make, put into a copy of the real file: the schema must refuse it
  const broken: Array<[string, string, (d: Record<string, unknown>) => void]> = [
    ["movement.json", "a crouch taller than standing", (d) => (d.crouchHeight = (d.standHeight as number) + 0.1)],
    ["movement.json", "a negative gravity", (d) => (d.gravity = -9.8)],
    ["movement.json", "a speed typed as text", (d) => (d.speed = "4.5")],
    ["binds.json", "one key on two actions", (d) => (d.jump = ["KeyW"])],
    ["binds.json", "an action bound to nothing", (d) => (d.jump = [])],
    ["rush.json", "ranks out of order", (d) => ((d.ranks as Record<string, number>).A = 10)],
    ["coach.json", "an effort the API has no level for", (d) => (d.effort = "extreme")],
    ["gamepad.json", "a deadzone over 1", (d) => ((d.defaults as Record<string, number>).deadzone = 1.5)],
  ];
  it.each(broken)("%s: %s", (f, _what, breakIt) => {
    const d = read(f);
    breakIt(d);
    expect(SCHEMAS[f].safeParse(d).success).toBe(false);
  });
});
