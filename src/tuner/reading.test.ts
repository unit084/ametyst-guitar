import { describe, expect, it } from "vitest";
import { TUNINGS } from "../audio/tunings";
import { InTuneTracker, computeReading, formatOffset } from "./reading";

const standard = TUNINGS[0];

describe("computeReading", () => {
  it("auto mode picks the nearest string", () => {
    const r = computeReading(111, "auto", standard, 0);
    expect(r.stringIndex).toBe(1);
    expect(r.label).toBe("A");
    expect(r.octave).toBe(2);
    expect(r.cents).toBeGreaterThan(0);
  });

  it("manual mode measures against the selected string even when far", () => {
    const r = computeReading(110, "manual", standard, 0); // A2 vs E2 target
    expect(r.stringIndex).toBe(0);
    expect(r.label).toBe("E");
    expect(r.cents).toBeCloseTo(500, 0);
  });

  it("chromatic mode uses the nearest semitone and no string", () => {
    const r = computeReading(452, "chromatic", standard, 0);
    expect(r.stringIndex).toBeNull();
    expect(r.label).toBe("A");
    expect(r.octave).toBe(4);
    expect(r.cents).toBeCloseTo(46.6, 0);
  });
});

describe("InTuneTracker", () => {
  it("confirms after 500 ms inside the window, once", () => {
    const t = new InTuneTracker();
    expect(t.update(2, 0)).toBe(false);
    expect(t.update(-3, 300)).toBe(false);
    expect(t.update(1, 520)).toBe(true);
    expect(t.update(1, 700)).toBe(false);
  });

  it("restarts the hold when leaving the window", () => {
    const t = new InTuneTracker();
    t.update(2, 0);
    t.update(9, 300);
    expect(t.update(1, 600)).toBe(false);
    expect(t.update(1, 1110)).toBe(true);
  });

  it("confirms the next string even when it follows without silence", () => {
    const t = new InTuneTracker();
    t.update(2, 0, "E");
    expect(t.update(2, 520, "E")).toBe(true);
    expect(t.update(-1, 540, "A")).toBe(false); // new target: hold starts over
    expect(t.update(-1, 900, "A")).toBe(false);
    expect(t.update(-1, 1050, "A")).toBe(true);
  });

  it("restarts on null (no signal)", () => {
    const t = new InTuneTracker();
    t.update(0, 0);
    t.update(null, 200);
    expect(t.update(0, 520)).toBe(false);
  });
});

describe("formatOffset", () => {
  it("shows cents with a Polish decimal comma and a sign", () => {
    expect(formatOffset(18)).toBe("+18,0 ct");
    expect(formatOffset(-3.24)).toBe("−3,2 ct");
    expect(formatOffset(0.02)).toBe("0,0 ct");
  });

  it("switches to semitones beyond ±100 cents, with Polish plurals", () => {
    expect(formatOffset(500)).toBe("+5 półtonów");
    expect(formatOffset(-200)).toBe("−2 półtony");
    expect(formatOffset(120)).toBe("+1 półton");
    expect(formatOffset(99.9)).toBe("+99,9 ct");
  });
});
