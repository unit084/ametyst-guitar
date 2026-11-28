import { describe, expect, it } from "vitest";
import { activePickups, formatValue, layoutCells, valueToAngle } from "./knob";

describe("valueToAngle", () => {
  it("maps the range onto -135…+135 degrees", () => {
    expect(valueToAngle(0, 0, 10)).toBe(-135);
    expect(valueToAngle(10, 0, 10)).toBe(135);
    expect(valueToAngle(5, 0, 10)).toBe(0);
  });

  it("clamps values outside the range", () => {
    expect(valueToAngle(12, 0, 10)).toBe(135);
    expect(valueToAngle(-3, 0, 10)).toBe(-135);
  });
});

describe("formatValue", () => {
  it("shows halves and drops a trailing .0", () => {
    expect(formatValue(6.5)).toBe("6.5");
    expect(formatValue(10)).toBe("10");
    expect(formatValue(7.0000001)).toBe("7");
  });
});

describe("layoutCells", () => {
  const xs = (n: number, cols: number) => layoutCells(n, cols, 100, 90).map((c) => [c.x, c.y]);

  it("fills rows left to right", () => {
    expect(xs(4, 2)).toEqual([
      [25, 0],
      [75, 0],
      [25, 90],
      [75, 90],
    ]);
  });

  it("centres an incomplete last row", () => {
    expect(xs(3, 2)[2]).toEqual([50, 90]);
  });
});

describe("activePickups", () => {
  it.each([
    ["Mostek", [false, false, true]],
    ["Mostek+środek", [false, true, true]],
    ["Środek", [false, true, false]],
    ["Środek+gryf", [true, true, false]],
    ["Gryf", [true, false, false]],
    ["Oba", [true, false, true]],
    ["coś innego", [false, false, false]],
  ])("%s lights [neck, middle, bridge]", (option, [neck, middle, bridge]) => {
    expect(activePickups(option)).toEqual({ neck, middle, bridge });
  });
});
