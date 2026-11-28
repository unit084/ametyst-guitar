/** "Trafiaj nuty": targets, judging and scoring. Standard tuning only. */
import { TUNINGS } from "../audio/tunings";

export type Level = 1 | 2 | 3 | 4;
/** string: 6 (low E) … 1 (high e). */
export type Target = { string: number; fret: number; midi: number };
export type GameState = { score: number; streak: number; best: number };

const OPEN = TUNINGS.find((t) => t.id === "standard")!.strings; // string 6 → 1

const LEVELS: Record<Level, { strings: number[]; maxFret: number }> = {
  1: { strings: [6, 5, 4, 3, 2, 1], maxFret: 0 },
  2: { strings: [6, 5, 4], maxFret: 3 },
  3: { strings: [6, 5, 4, 3, 2, 1], maxFret: 5 },
  4: { strings: [6, 5, 4, 3, 2, 1], maxFret: 12 },
};

/** Never the same pitch twice in a row: the ringing string would score it. */
export function createRound(level: Level, rng: () => number, prev?: Target): Target {
  const { strings, maxFret } = LEVELS[level];
  const pool = strings.flatMap((string) =>
    Array.from({ length: maxFret + 1 }, (_, fret) => ({ string, fret, midi: OPEN[6 - string] + fret })).filter(
      (t) => t.midi !== prev?.midi,
    ),
  );
  return pool[Math.min(pool.length - 1, Math.floor(rng() * pool.length))];
}

export function judge(target: Target, detectedMidi: number): boolean {
  return target.midi === detectedMidi;
}

export function applyResult(s: GameState, hit: boolean): GameState {
  if (!hit) return { ...s, streak: 0 };
  const score = s.score + 10 * Math.min(1 + Math.floor(s.streak / 5), 4);
  return { score, streak: s.streak + 1, best: Math.max(s.best, score) };
}

const STABLE_MS = 200;
const RING_MS = 2000;

/**
 * Turns the stream of detected notes into verdicts: a note counts once it has
 * held for 200 ms, and only once. The note just judged keeps ringing (and may
 * read an octave off), so its pitch class is not punished until it has gone
 * quiet and has not been heard for a while.
 */
export class NoteListener {
  private note: number | null = null;
  private since = 0;
  private done = false;
  private ringing = false;
  private last: { midi: number; heard: number; quiet: boolean } | null = null;

  push(midi: number | null, tMs: number, target: number): "hit" | "miss" | null {
    const last = this.last;
    if (midi === null) {
      this.note = null;
      if (last) last.quiet = true;
      return null;
    }
    if (midi !== this.note) {
      this.note = midi;
      this.since = tMs;
      this.done = false;
      this.ringing = last !== null && (midi - last.midi) % 12 === 0 && (!last.quiet || tMs - last.heard < RING_MS);
    }
    const hit = midi === target;
    if (last && (this.done || (this.ringing && !hit))) last.heard = tMs;
    if (this.done || (this.ringing && !hit) || tMs - this.since < STABLE_MS) return null;

    this.done = true;
    this.last = { midi, heard: tMs, quiet: false };
    return hit ? "hit" : "miss";
  }

  reset(): void {
    this.note = null;
    this.done = false;
    this.last = null;
  }
}
