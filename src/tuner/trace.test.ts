import { describe, expect, it } from "vitest";
import { displayCents, instruction, TraceBuffer } from "./trace";

describe("instruction", () => {
  it("says which way to turn the peg and how far off it is", () => {
    expect(instruction(-6)).toEqual({ label: "Podkręć", tone: "near" });
    expect(instruction(51)).toEqual({ label: "Popuść", tone: "far" });
    expect(instruction(-15)).toEqual({ label: "Podkręć", tone: "near" });
    expect(instruction(15.1)).toEqual({ label: "Popuść", tone: "far" });
  });

  it("calls anything within 5 cents clean", () => {
    expect(instruction(4.9)).toEqual({ label: "Czysto", tone: "ok" });
    expect(instruction(-5)).toEqual({ label: "Czysto", tone: "ok" });
    expect(instruction(0)).toEqual({ label: "Czysto", tone: "ok" });
  });

  it("says nothing without a signal", () => {
    expect(instruction(null)).toEqual({ label: null, tone: null });
  });
});

describe("displayCents", () => {
  it("is a whole number with a typographic sign", () => {
    expect(displayCents(-6.4)).toBe("−6");
    expect(displayCents(50.6)).toBe("+51");
    expect(displayCents(0.3)).toBe("0");
    expect(displayCents(-0.4)).toBe("0");
  });
});

describe("TraceBuffer", () => {
  it("keeps only the last 3 seconds, newest last, ages measured from now", () => {
    const b = new TraceBuffer();
    for (let t = 0; t <= 3500; t += 500) b.push(t / 100, t);
    expect(b.points(3500)).toEqual([
      { ageMs: 3000, cents: 5 },
      { ageMs: 2500, cents: 10 },
      { ageMs: 2000, cents: 15 },
      { ageMs: 1500, cents: 20 },
      { ageMs: 1000, cents: 25 },
      { ageMs: 500, cents: 30 },
      { ageMs: 0, cents: 35 },
    ]);
  });

  it("keeps nulls so the line breaks", () => {
    const b = new TraceBuffer();
    b.push(3, 0);
    b.push(null, 16);
    b.push(-2, 32);
    expect(b.points(32).map((p) => p.cents)).toEqual([3, null, -2]);
  });

  it("empties as time passes without new readings, and on clear", () => {
    const b = new TraceBuffer(1000);
    b.push(1, 0);
    expect(b.points(1500)).toEqual([]);
    b.push(2, 2000);
    b.clear();
    expect(b.points(2000)).toEqual([]);
  });
});
