// A first visit's settings honour the system's accessibility preference: reduced motion starts the camera's bob, roll
// and kick at their minimum; otherwise the defaults stand.
import { describe, expect, it } from "vitest";
import { DEFAULTS, firstVisitSettings } from "../src/ui/settings";

describe("a first visit's settings", () => {
  it("start with minimal camera motion when the system asks for reduced motion", () => {
    expect(firstVisitSettings(true).cameraMotion).toBe("minimal");
  });

  it("are the defaults otherwise", () => {
    expect(firstVisitSettings(false)).toEqual(DEFAULTS);
  });
});
