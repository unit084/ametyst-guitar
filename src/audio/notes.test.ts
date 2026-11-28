import { describe, expect, it } from "vitest";
import { freqToNote, midiToFreq, midiToName } from "./notes";

describe("notes", () => {
  it("maps 440 Hz to A4 exactly", () => {
    expect(freqToNote(440)).toEqual({ name: "A", octave: 4, midi: 69, cents: 0 });
  });

  it("reports cents rounded to 0.1", () => {
    expect(freqToNote(445).cents).toBeCloseTo(19.6, 1);
  });

  it("maps 82.41 Hz to E2 within 1 cent", () => {
    const n = freqToNote(82.41);
    expect(n.name).toBe("E");
    expect(n.octave).toBe(2);
    expect(n.midi).toBe(40);
    expect(Math.abs(n.cents)).toBeLessThan(1);
  });

  it("uses sharps for accidentals and handles negative cents", () => {
    const n = freqToNote(midiToFreq(61) * Math.pow(2, -20 / 1200));
    expect(n.name).toBe("C#");
    expect(n.octave).toBe(4);
    expect(n.cents).toBeCloseTo(-20, 1);
  });

  it("names MIDI numbers", () => {
    expect(midiToName(40)).toBe("E2");
    expect(midiToName(60)).toBe("C4");
    expect(midiToName(70)).toBe("A#4");
  });

  it("converts MIDI to frequency with custom A4", () => {
    expect(midiToFreq(69)).toBe(440);
    expect(midiToFreq(69, 442)).toBe(442);
    expect(midiToFreq(57)).toBeCloseTo(220, 6);
  });
});
