import { describe, expect, it } from "vitest";
import { TUNINGS } from "../audio/tunings";
import {
  capoFret,
  chordName,
  difficulty,
  parseChord,
  parseProgression,
  rankCapo,
  soundingMidis,
  transpose,
  voicing,
  type ParsedChord,
  type Quality,
} from "./capo";

const p = (text: string): ParsedChord => {
  const c = parseChord(text);
  if (!c) throw new Error(`not a chord: ${text}`);
  return c;
};

describe("capoFret", () => {
  it("sounds in G while playing E shapes with the capo on 3", () => {
    expect(capoFret(7, 4)).toBe(3);
  });

  it("wraps around the octave", () => {
    expect(capoFret(0, 9)).toBe(3); // C from A shapes
    expect(capoFret(4, 4)).toBe(0);
    expect(capoFret(2, 4)).toBe(10);
  });
});

describe("parseChord", () => {
  it.each<[string, number, Quality, number?]>([
    ["C", 0, ""],
    ["Am", 9, "m"],
    ["G7", 7, "7"],
    ["Cmaj7", 0, "maj7"],
    ["Dm7", 2, "m7"],
    ["Asus2", 9, "sus2"],
    ["Dsus4", 2, "sus4"],
    ["Cadd9", 0, "add9"],
    ["E5", 4, "5"],
    ["Bdim", 11, "dim"],
    ["Caug", 0, "aug"],
    ["D/F#", 2, "", 6],
    ["Am/G", 9, "m", 7],
    ["F#m", 6, "m"],
    ["Bb", 10, ""],
    ["Ebmaj7", 3, "maj7"],
    ["F♯m", 6, "m"],
    ["B♭", 10, ""],
    ["Hm", 11, "m"], // Polish songbooks write H for B
    ["em", 4, "m"], // phone keyboards
    ["bb", 10, ""],
  ])("%s", (text, root, quality, bass) => {
    expect(parseChord(text)).toEqual({ root, quality, ...(bass === undefined ? {} : { bass }) });
  });

  it("reads sharps and flats as the same notes", () => {
    for (const [sharp, flat] of [["C#", "Db"], ["D#", "Eb"], ["F#", "Gb"], ["G#", "Ab"], ["A#", "Bb"]]) {
      expect(parseChord(sharp)).toEqual(parseChord(flat));
    }
  });

  it.each(["", "X", "Cmaj9", "G13", "A/", "C/X", "Dsus3", "tekst", "Am7b5"])("rejects %j", (text) => {
    expect(parseChord(text)).toBeNull();
  });
});

describe("parseProgression", () => {
  it("splits on spaces, commas, bars and dashes and keeps unknown words", () => {
    expect(parseProgression(" G  D, Em | C - xyz ").map((t) => [t.text, !!t.chord])).toEqual([
      ["G", true],
      ["D", true],
      ["Em", true],
      ["C", true],
      ["xyz", false],
    ]);
  });
});

describe("names and transposition", () => {
  it("prints with sharps, suffix and bass", () => {
    expect(chordName(p("Gbm7/Db"))).toBe("F#m7/C#");
  });

  it("moves root and bass together, both ways", () => {
    expect(chordName(transpose(p("D/F#"), 3))).toBe("F/A");
    expect(chordName(transpose(p("C"), -1))).toBe("B");
  });
});

describe("difficulty", () => {
  it("rewards the open chords and punishes barre and rare ones", () => {
    for (const open of ["C", "A", "G", "E", "D", "Am", "Em", "Dm"]) expect(difficulty(p(open))).toBe(0);
    expect(difficulty(p("E7"))).toBeGreaterThan(0);
    expect(difficulty(p("F"))).toBeGreaterThan(difficulty(p("E7")));
    expect(difficulty(p("C#dim"))).toBeGreaterThan(difficulty(p("F")));
    expect(difficulty(p("D/F#"))).toBeGreaterThan(difficulty(p("D")));
  });
});

describe("rankCapo", () => {
  const chords = ["F#m", "D", "A", "E"].map(p);

  it("finds capo 2 with Em C G D for F#m D A E", () => {
    const best = rankCapo(chords)[0];
    expect(best.capo).toBe(2);
    expect(best.shapes.map(chordName)).toEqual(["Em", "C", "G", "D"]);
  });

  it("offers every position 0–7 once, easiest first", () => {
    const all = rankCapo(chords);
    expect(all.map((x) => x.capo).sort()).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
    expect(all.map((x) => x.score)).toEqual([...all.map((x) => x.score)].sort((a, b) => a - b));
  });

  it("prefers the lower capo on a tie", () => {
    const [first] = rankCapo([p("G"), p("C"), p("D")]);
    expect(first.capo).toBe(0);
  });
});

const INTERVALS: Record<Quality, number[]> = {
  "": [0, 4, 7],
  m: [0, 3, 7],
  "7": [0, 4, 7, 10],
  maj7: [0, 4, 7, 11],
  m7: [0, 3, 7, 10],
  sus2: [0, 2, 7],
  sus4: [0, 5, 7],
  add9: [0, 2, 4, 7],
  "5": [0, 7],
  dim: [0, 3, 6],
  aug: [0, 4, 8],
};
const OPEN = TUNINGS[0].strings;
const classes = (midis: number[]) => [...new Set(midis.map((m) => m % 12))].sort((a, b) => a - b);

describe("voicing", () => {
  const every = Object.keys(INTERVALS).flatMap((q) =>
    Array.from({ length: 12 }, (_, root) => ({ root, quality: q as Quality })),
  );

  it.each(every.map((c) => [chordName(c), c] as const))("%s has exactly its notes, within the diagram", (_n, c) => {
    const v = voicing(c);
    const midis = v.frets.flatMap((f, i) => (f < 0 ? [] : [OPEN[i] + f]));
    expect(v.frets).toHaveLength(6);
    expect(Math.max(...v.frets)).toBeLessThanOrEqual(12);
    const tones = INTERVALS[c.quality].map((i) => (c.root + i) % 12);
    // The open C7 everyone plays (x32310) leaves out the fifth.
    const required = chordName(c) === "C7" ? tones.filter((t) => t !== 7) : tones;
    expect(classes(midis)).toEqual([...required].sort((a, b) => a - b));
    expect(midis[0] % 12).toBe(c.root); // root in the bass
  });

  it("uses the familiar open shapes", () => {
    expect(voicing(p("Em")).frets).toEqual([0, 2, 2, 0, 0, 0]);
    expect(voicing(p("F")).barre).toBe(1);
    expect(voicing(p("D/F#")).frets).toEqual([2, -1, 0, 2, 3, 2]);
  });
});

describe("soundingMidis", () => {
  it("raises the shape by the capo", () => {
    // Em shape, capo 2 = F#m
    const midis = soundingMidis(p("Em"), 2);
    expect(classes(midis)).toEqual([1, 6, 9]);
    expect(midis[0] % 12).toBe(6);
  });

  it("puts a slash bass underneath even without a stored shape", () => {
    const midis = soundingMidis(p("E/G#"), 0);
    expect(Math.min(...midis) % 12).toBe(8);
  });
});
