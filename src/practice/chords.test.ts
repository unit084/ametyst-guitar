import { describe, expect, it } from "vitest";
import { chordMidis, chordPitchClasses, CHORDS, fretWindow } from "./chords";

// Root first. C=0 … B=11
const SPELLING: Record<string, number[]> = {
  C: [0, 4, 7],
  D: [2, 6, 9],
  E: [4, 8, 11],
  G: [7, 11, 2],
  A: [9, 1, 4],
  Am: [9, 0, 4],
  Em: [4, 7, 11],
  Dm: [2, 5, 9],
  F: [5, 9, 0],
  B7: [11, 3, 6, 9],
  E7: [4, 8, 11, 2],
  A7: [9, 1, 4, 7],
  D7: [2, 6, 9, 0],
  Cadd9: [0, 4, 7, 2],
  E5: [4, 11],
  A5: [9, 4],
  D5: [2, 9],
  G5: [7, 2],
};

describe("CHORDS", () => {
  it("contains exactly the planned set", () => {
    expect(CHORDS.map((c) => c.name).sort()).toEqual(Object.keys(SPELLING).sort());
    expect(new Set(CHORDS.map((c) => c.id)).size).toBe(CHORDS.length);
  });

  it.each(CHORDS.map((c) => [c.name, c] as const))("%s sounds its own notes with the root in the bass", (name, c) => {
    const spelled = SPELLING[name];
    expect([...chordPitchClasses(c)].sort()).toEqual([...spelled].sort());
    expect(chordMidis(c)[0] % 12).toBe(spelled[0]);
  });

  it.each(CHORDS.map((c) => [c.name, c] as const))("%s has a playable shape", (_name, c) => {
    expect(c.frets).toHaveLength(6);
    expect(c.frets.every((f) => Number.isInteger(f) && f >= -1 && f <= 12)).toBe(true);
    expect(c.fingers).toHaveLength(6);
    c.frets.forEach((f, i) => {
      const finger = c.fingers![i];
      if (f > 0) expect(finger).toBeGreaterThanOrEqual(1);
      else expect(finger).toBe(0);
      expect(finger).toBeLessThanOrEqual(4);
    });
    if (c.barre) expect(c.frets.filter((f) => f === c.barre).length).toBeGreaterThanOrEqual(2);
  });
});

describe("chordMidis", () => {
  it("lists sounding strings from the low string, skipping muted ones", () => {
    expect(chordMidis(CHORDS.find((c) => c.name === "C")!)).toEqual([48, 52, 55, 60, 64]);
  });
});

describe("fretWindow", () => {
  it("starts at the nut while everything fits in five frets", () => {
    expect(fretWindow([-1, 3, 2, 0, 1, 0])).toEqual({ first: 1, count: 5 });
    expect(fretWindow([3, 5, 5, -1, -1, -1])).toEqual({ first: 1, count: 5 });
    expect(fretWindow([0])).toEqual({ first: 1, count: 5 });
    expect(fretWindow([])).toEqual({ first: 1, count: 5 });
  });

  it("moves up the neck for higher shapes", () => {
    expect(fretWindow([-1, 7, 9, 9])).toEqual({ first: 7, count: 5 });
    expect(fretWindow([12])).toEqual({ first: 8, count: 5 });
  });
});
