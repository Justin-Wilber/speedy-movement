// The diagnostics a player copies for a bug report: frame-time percentiles that show a hitch an average hides, an error
// log that keeps the last few and tells the page once, and redaction that keeps every credential out of a report
// whatever field (or error message) it turns up in.
import { describe, expect, it } from "vitest";
import { ErrorLog, FrameStats, percentile, redact } from "../src/game/diagnostics";

describe("frame times", () => {
  it("takes percentiles by nearest rank", () => {
    const s = Array.from({ length: 100 }, (_, i) => i + 1);
    expect([percentile(s, 0.5), percentile(s, 0.95), percentile(s, 0.99), percentile(s, 1)]).toEqual([50, 95, 99, 100]);
    expect(percentile([], 0.5)).toBe(0);
  });

  it("shows a hitch the average hides", () => {
    const f = new FrameStats(100);
    for (let i = 0; i < 98; i++) f.push(6);
    f.push(80);
    f.push(90);
    const s = f.summary();
    expect(s.p50).toBe(6);
    expect(s.p99).toBe(80);
    expect(s.worst).toBe(90);
    expect(s.fps).toBe(167);
  });

  it("keeps only the newest frames", () => {
    const f = new FrameStats(10);
    for (let i = 0; i < 10; i++) f.push(100);
    for (let i = 0; i < 10; i++) f.push(5);
    expect(f.summary()).toMatchObject({ frames: 10, worst: 5 });
  });
});

describe("the error log", () => {
  it("keeps the last few errors and tells the page on the first", () => {
    const log = new ErrorLog(3);
    const told: string[] = [];
    log.onFirst = (e) => told.push(e.message);
    for (let i = 1; i <= 5; i++) log.add(new Error(`fault ${i}`));
    log.add("a rejected promise's reason, not an Error");
    expect(log.errors.map((e) => e.message)).toEqual(["fault 4", "fault 5", "a rejected promise's reason, not an Error"]);
    expect(told[0]).toBe("fault 1");
  });
});

describe("redaction", () => {
  it("removes a key by its field's name, at any depth", () => {
    const r = redact({ settings: { apiKey: "anything", nested: [{ token: "t" }], keyHints: true } });
    expect(r).toEqual({ settings: { apiKey: "[redacted]", nested: [{ token: "[redacted]" }], keyHints: true } });
  });

  it("removes a credential by its look, wherever it appears", () => {
    const r = redact({ errors: [{ message: "401 for sk-ant-api03-AbC_123-xyz", stack: "Authorization: Bearer abc.def-123" }] });
    expect(JSON.stringify(r)).not.toMatch(/sk-ant-api03|abc\.def/);
    expect(r.errors[0].message).toBe("401 for [redacted]");
  });

  it("leaves everything else as it was", () => {
    const v = { place: "lab", frames: { p50: 6.9 }, list: [1, "two", null] };
    expect(redact(v)).toEqual(v);
  });
});
