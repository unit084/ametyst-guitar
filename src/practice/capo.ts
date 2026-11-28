/** Capo maths: reading chord names, transposing them and finding easy shapes. */
import { TUNINGS } from "../audio/tunings";
import { CHORDS } from "./chords";

export type Quality = "" | "m" | "7" | "maj7" | "m7" | "sus2" | "sus4" | "add9" | "5" | "dim" | "aug";
/** root and bass are pitch classes (0 = C). */
export type ParsedChord = { root: number; quality: Quality; bass?: number };

export const NOTE_NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
export const MAX_CAPO = 7;

const LETTERS: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11, H: 11 };
const QUALITIES: Quality[] = ["", "m", "7", "maj7", "m7", "sus2", "sus4", "add9", "5", "dim", "aug"];
const mod = (n: number) => ((n % 12) + 12) % 12;

/** "F#", "Bb", "e" … → pitch class, with whatever follows the note name. */
function readNote(text: string): { pc: number; rest: string } | null {
  const m = /^([A-Ha-h])([#♯b♭]?)(.*)$/.exec(text);
  const base = m ? LETTERS[m[1].toUpperCase()] : undefined;
  if (!m || base === undefined) return null;
  const shift = m[2] === "" ? 0 : m[2] === "#" || m[2] === "♯" ? 1 : -1;
  return { pc: mod(base + shift), rest: m[3] };
}

export function parseChord(text: string): ParsedChord | null {
  const [head, bassText, extra] = text.trim().split("/");
  if (extra !== undefined) return null;
  const root = readNote(head ?? "");
  if (!root || !QUALITIES.includes(root.rest as Quality)) return null;
  const chord: ParsedChord = { root: root.pc, quality: root.rest as Quality };
  if (bassText !== undefined) {
    const bass = readNote(bassText);
    if (!bass || bass.rest) return null;
    chord.bass = bass.pc;
  }
  return chord;
}

export function parseProgression(text: string): { text: string; chord: ParsedChord | null }[] {
  return text
    .split(/[\s,;|]+/)
    .filter((t) => t && !/^[-–—]+$/.test(t))
    .map((t) => ({ text: t, chord: parseChord(t) }));
}

export function chordName(c: ParsedChord): string {
  return NOTE_NAMES[c.root] + c.quality + (c.bass === undefined ? "" : `/${NOTE_NAMES[c.bass]}`);
}

export function transpose(c: ParsedChord, semitones: number): ParsedChord {
  return {
    root: mod(c.root + semitones),
    quality: c.quality,
    ...(c.bass === undefined ? {} : { bass: mod(c.bass + semitones) }),
  };
}

/** Fret for the capo so that shapes from `shapeKey` sound in `soundKey`. */
export function capoFret(soundKey: number, shapeKey: number): number {
  return mod(soundKey - shapeKey);
}

const EASY = new Set(["C", "A", "G", "E", "D", "Am", "Em", "Dm"]);
/** Open shapes that take a little more than the eight above. */
const MEDIUM = new Set([
  "A7", "B7", "C7", "D7", "E7", "G7", "Am7", "Dm7", "Em7",
  "Cmaj7", "Dmaj7", "Fmaj7", "Gmaj7", "Amaj7",
  "Asus2", "Dsus2", "Asus4", "Dsus4", "Esus4", "Cadd9",
]);

/** 0 = open chord everybody knows; bigger = harder. */
export function difficulty(c: ParsedChord): number {
  const name = NOTE_NAMES[c.root] + c.quality;
  const slash = c.bass === undefined ? 0 : 1;
  if (EASY.has(name)) return slash;
  if (MEDIUM.has(name) || c.quality === "5") return 1 + slash;
  // Everything else needs a barre; diminished and augmented are awkward on top.
  return (c.quality === "dim" || c.quality === "aug" ? 6 : 4) + slash;
}

export type CapoOption = { capo: number; shapes: ParsedChord[]; score: number };

/** Every capo position 0–7, easiest shapes first; ties go to the lower fret. */
export function rankCapo(chords: ParsedChord[]): CapoOption[] {
  return Array.from({ length: MAX_CAPO + 1 }, (_, capo) => {
    const shapes = chords.map((c) => transpose(c, -capo));
    return { capo, shapes, score: shapes.reduce((sum, s) => sum + difficulty(s), 0) };
  }).sort((a, b) => a.score - b.score || a.capo - b.capo);
}

export type Voicing = { frets: number[]; fingers?: number[]; barre?: number };

const OPEN = TUNINGS[0].strings;

/** Open shapes beyond the chord library (the library comes first). */
const EXTRA: Record<string, number[]> = {
  Am7: [-1, 0, 2, 0, 1, 0],
  Dm7: [-1, -1, 0, 2, 1, 1],
  Em7: [0, 2, 0, 0, 0, 0],
  C7: [-1, 3, 2, 3, 1, 0],
  G7: [3, 2, 0, 0, 0, 1],
  Cmaj7: [-1, 3, 2, 0, 0, 0],
  Dmaj7: [-1, -1, 0, 2, 2, 2],
  Fmaj7: [-1, -1, 3, 2, 1, 0],
  Gmaj7: [3, 2, 0, 0, 0, 2],
  Asus2: [-1, 0, 2, 2, 0, 0],
  Asus4: [-1, 0, 2, 2, 3, 0],
  Dsus2: [-1, -1, 0, 2, 3, 0],
  Dsus4: [-1, -1, 0, 2, 3, 3],
  Esus4: [0, 2, 2, 2, 0, 0],
  "D/F#": [2, -1, 0, 2, 3, 2],
  "G/B": [-1, 2, 0, 0, 0, 3],
  "C/G": [3, 3, 2, 0, 1, 0],
};

/** Movable shapes: written at fret 0 on the string that carries the root. */
type Movable = { rootString: 0 | 1 | 2; frets: Partial<Record<Quality, number[]>> };
const MOVABLE: Movable[] = [
  {
    rootString: 0, // E shape
    frets: {
      "": [0, 2, 2, 1, 0, 0],
      m: [0, 2, 2, 0, 0, 0],
      "7": [0, 2, 0, 1, 0, 0],
      m7: [0, 2, 0, 0, 0, 0],
      maj7: [0, -1, 1, 1, 0, -1],
      sus2: [0, 2, 4, 4, 0, 0],
      sus4: [0, 2, 2, 2, 0, 0],
      add9: [0, 2, 4, 1, 0, 0],
      "5": [0, 2, 2, -1, -1, -1],
    },
  },
  {
    rootString: 1, // A shape
    frets: {
      "": [-1, 0, 2, 2, 2, 0],
      m: [-1, 0, 2, 2, 1, 0],
      "7": [-1, 0, 2, 0, 2, 0],
      m7: [-1, 0, 2, 0, 1, 0],
      maj7: [-1, 0, 2, 1, 2, 0],
      sus2: [-1, 0, 2, 2, 0, 0],
      sus4: [-1, 0, 2, 2, 3, 0],
      add9: [-1, 0, 2, 4, 2, 0],
      "5": [-1, 0, 2, 2, -1, -1],
      dim: [-1, 0, 1, 2, 1, -1],
      aug: [-1, 0, 3, 2, 2, -1],
    },
  },
  {
    rootString: 2, // D shape
    frets: { dim: [-1, -1, 0, 1, 3, 1], aug: [-1, -1, 0, 3, 3, 2] },
  },
];

/** A fingering to draw: a known open shape, else the lowest movable one. */
export function voicing(c: ParsedChord): Voicing {
  const name = chordName(c);
  const known = CHORDS.find((x) => x.name === name);
  if (known) return { frets: known.frets, fingers: known.fingers, barre: known.barre };
  if (EXTRA[name]) return { frets: EXTRA[name] };

  const options = MOVABLE.flatMap((shape) => {
    const frets = shape.frets[c.quality];
    if (!frets) return [];
    const offset = mod(c.root - OPEN[shape.rootString]);
    return [{ offset, frets }];
  }).sort((a, b) => a.offset - b.offset);
  const { offset, frets } = options[0];
  return {
    frets: frets.map((f) => (f < 0 ? -1 : f + offset)),
    ...(offset > 0 && frets.filter((f) => f === 0).length > 1 ? { barre: offset } : {}),
  };
}

/** What the strings play, lowest first, with the capo on `capo`. */
export function soundingMidis(shape: ParsedChord, capo: number): number[] {
  const midis = voicing(shape).frets.flatMap((f, i) => (f < 0 ? [] : [OPEN[i] + f + capo]));
  if (shape.bass === undefined) return midis;
  const bass = mod(shape.bass + capo);
  if (mod(midis[0]) === bass) return midis;
  // No stored fingering for this slash chord: add the bass note underneath.
  const below = midis[0] - mod(midis[0] - bass || 12);
  return [below, ...midis];
}
