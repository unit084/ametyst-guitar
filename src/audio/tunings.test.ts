import { describe, expect, it } from "vitest";
import { IN_TUNE_CENTS, TUNINGS, nearestString } from "./tunings";

const byId = (id: string) => TUNINGS.find((t) => t.id === id)!;

describe("tunings", () => {
  it.each([
    ["standard", [40, 45, 50, 55, 59, 64]],
    ["drop-d", [38, 45, 50, 55, 59, 64]],
    ["eb", [39, 44, 49, 54, 58, 63]],
    ["d-standard", [38, 43, 48, 53, 57, 62]],
    ["open-g", [38, 43, 50, 55, 59, 62]],
  ])("%s has the right strings (6 to 1)", (id, strings) => {
    expect(byId(id).strings).toEqual(strings);
  });

  it("every tuning has a label and unique id", () => {
    const ids = new Set(TUNINGS.map((t) => t.id));
    expect(ids.size).toBe(TUNINGS.length);
    for (const t of TUNINGS) expect(t.label.length).toBeGreaterThan(0);
  });

  it("finds the nearest string", () => {
    const r = nearestString(147, byId("standard"));
    expect(r.index).toBe(2);
    expect(r.cents).toBeCloseTo(2.1, 0);
  });

  it("returns negative cents below the string", () => {
    const r = nearestString(80, byId("standard"));
    expect(r.index).toBe(0);
    expect(r.cents).toBeLessThan(0);
  });

  it("exposes the in-tune threshold", () => {
    expect(IN_TUNE_CENTS).toBe(5);
  });
});
