import { TUNINGS } from "../audio/tunings";

/** frets and fingers run from string 6 to string 1; fret −1 = don't play. */
export type Chord = { id: string; name: string; frets: number[]; fingers?: number[]; barre?: number };

const chord = (id: string, name: string, frets: number[], fingers: number[], barre?: number): Chord => ({
  id,
  name,
  frets,
  fingers,
  ...(barre ? { barre } : {}),
});

export const CHORDS: Chord[] = [
  chord("c", "C", [-1, 3, 2, 0, 1, 0], [0, 3, 2, 0, 1, 0]),
  chord("d", "D", [-1, -1, 0, 2, 3, 2], [0, 0, 0, 1, 3, 2]),
  chord("e", "E", [0, 2, 2, 1, 0, 0], [0, 2, 3, 1, 0, 0]),
  chord("g", "G", [3, 2, 0, 0, 0, 3], [2, 1, 0, 0, 0, 3]),
  chord("a", "A", [-1, 0, 2, 2, 2, 0], [0, 0, 1, 2, 3, 0]),
  chord("am", "Am", [-1, 0, 2, 2, 1, 0], [0, 0, 2, 3, 1, 0]),
  chord("em", "Em", [0, 2, 2, 0, 0, 0], [0, 2, 3, 0, 0, 0]),
  chord("dm", "Dm", [-1, -1, 0, 2, 3, 1], [0, 0, 0, 2, 3, 1]),
  chord("f", "F", [1, 3, 3, 2, 1, 1], [1, 3, 4, 2, 1, 1], 1),
  chord("b7", "B7", [-1, 2, 1, 2, 0, 2], [0, 2, 1, 3, 0, 4]),
  chord("e7", "E7", [0, 2, 0, 1, 0, 0], [0, 2, 0, 1, 0, 0]),
  chord("a7", "A7", [-1, 0, 2, 0, 2, 0], [0, 0, 2, 0, 3, 0]),
  chord("d7", "D7", [-1, -1, 0, 2, 1, 2], [0, 0, 0, 2, 1, 3]),
  chord("cadd9", "Cadd9", [-1, 3, 2, 0, 3, 3], [0, 2, 1, 0, 3, 4]),
  chord("e5", "E5", [0, 2, 2, -1, -1, -1], [0, 1, 2, 0, 0, 0]),
  chord("a5", "A5", [-1, 0, 2, 2, -1, -1], [0, 0, 1, 2, 0, 0]),
  chord("d5", "D5", [-1, -1, 0, 2, 3, -1], [0, 0, 0, 1, 3, 0]),
  chord("g5", "G5", [3, 5, 5, -1, -1, -1], [1, 3, 4, 0, 0, 0]),
];

const OPEN = TUNINGS.find((t) => t.id === "standard")!.strings;

/** Sounding notes in standard tuning, from the lowest string. */
export function chordMidis(c: Chord): number[] {
  return c.frets.flatMap((f, i) => (f < 0 ? [] : [OPEN[i] + f]));
}

export function chordPitchClasses(c: Chord): Set<number> {
  return new Set(chordMidis(c).map((m) => m % 12));
}

/** The stretch of neck a diagram has to show. */
export function fretWindow(frets: number[]): { first: number; count: number } {
  const fretted = frets.filter((f) => f > 0);
  const count = 5;
  if (!fretted.length || Math.max(...fretted) <= count) return { first: 1, count };
  // Don't run past fret 12, where the diagram ends.
  return { first: Math.min(Math.min(...fretted), 13 - count), count };
}
