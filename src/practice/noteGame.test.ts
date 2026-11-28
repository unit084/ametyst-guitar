import { describe, expect, it } from "vitest";
import { applyResult, createRound, judge, NoteListener, type GameState, type Level, type Target } from "./noteGame";

/** Small seeded generator (mulberry32) so failures reproduce. */
function seeded(seed: number): () => number {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const OPEN: Record<number, number> = { 6: 40, 5: 45, 4: 50, 3: 55, 2: 59, 1: 64 };

function rounds(level: Level, n = 500): Target[] {
  const rng = seeded(level);
  const out: Target[] = [];
  for (let i = 0; i < n; i++) out.push(createRound(level, rng, out.at(-1)));
  return out;
}

const uniq = (xs: number[]) => [...new Set(xs)].sort((a, b) => a - b);

describe("createRound", () => {
  it.each([
    [1, [1, 2, 3, 4, 5, 6], 0],
    [2, [4, 5, 6], 3],
    [3, [1, 2, 3, 4, 5, 6], 5],
    [4, [1, 2, 3, 4, 5, 6], 12],
  ] as const)("level %i uses its strings and frets", (level, strings, maxFret) => {
    const got = rounds(level);
    expect(uniq(got.map((t) => t.string))).toEqual(strings);
    expect(uniq(got.map((t) => t.fret))).toEqual(Array.from({ length: maxFret + 1 }, (_, i) => i));
  });

  it.each([1, 2, 3, 4] as const)("level %i: midi matches the position and never repeats", (level) => {
    const got = rounds(level);
    got.forEach((t, i) => {
      expect(t.midi).toBe(OPEN[t.string] + t.fret);
      if (i) expect(t.midi).not.toBe(got[i - 1].midi);
    });
  });

  it("survives an rng that returns the top of the range", () => {
    expect(createRound(1, () => 0.9999999).fret).toBe(0);
    expect(createRound(1, () => 1).midi).toBeGreaterThan(0);
  });
});

describe("judge", () => {
  const e2: Target = { string: 6, fret: 0, midi: 40 };
  it("wants the exact pitch, not just the note name", () => {
    expect(judge(e2, 40)).toBe(true);
    expect(judge(e2, 52)).toBe(false);
    expect(judge(e2, 41)).toBe(false);
  });
});

describe("applyResult", () => {
  const start: GameState = { score: 0, streak: 0, best: 0 };
  const hits = (n: number) => Array.from({ length: n }).reduce<GameState>((s) => applyResult(s, true), start);

  it("scores 10 per hit and doubles from the sixth in a row", () => {
    expect(hits(5)).toEqual({ score: 50, streak: 5, best: 50 });
    expect(hits(6).score).toBe(70);
  });

  it("caps the multiplier at 4", () => {
    expect(hits(30).score - hits(29).score).toBe(40);
  });

  it("a miss ends the streak and keeps score and best", () => {
    expect(applyResult(hits(6), false)).toEqual({ score: 70, streak: 0, best: 70 });
    expect(applyResult({ score: 0, streak: 0, best: 300 }, true).best).toBe(300);
  });
});

describe("NoteListener", () => {
  const E2 = 40;
  const A2 = 45;

  /** Feed one reading every 20 ms; return the verdicts. */
  function feed(l: NoteListener, midi: number | null, from: number, ms: number, target: number) {
    const out: string[] = [];
    for (let t = from; t <= from + ms; t += 20) {
      const v = l.push(midi, t, target);
      if (v) out.push(v);
    }
    return out;
  }

  it("needs a note to hold for 200 ms and judges it once", () => {
    const l = new NoteListener();
    expect(feed(l, E2, 0, 180, E2)).toEqual([]);
    expect(l.push(E2, 200, E2)).toBe("hit");
    expect(feed(l, E2, 220, 800, E2)).toEqual([]);
  });

  it("restarts the clock when the note changes", () => {
    const l = new NoteListener();
    feed(l, A2, 0, 160, E2);
    expect(feed(l, E2, 180, 180, E2)).toEqual([]);
    expect(l.push(E2, 380, E2)).toBe("hit");
  });

  it("reports a wrong note once, then accepts the right one", () => {
    const l = new NoteListener();
    expect(feed(l, A2, 0, 1000, E2)).toEqual(["miss"]);
    expect(feed(l, E2, 1020, 300, E2)).toEqual(["hit"]);
  });

  it("does not punish the previous string for still ringing", () => {
    const l = new NoteListener();
    feed(l, E2, 0, 300, E2); // hit, next target is A2
    expect(feed(l, E2, 320, 1500, A2)).toEqual([]);
    expect(feed(l, E2 + 12, 1840, 400, A2)).toEqual([]); // decay read an octave up
    feed(l, null, 2260, 100, A2);
    expect(feed(l, E2, 2380, 300, A2)).toEqual([]); // faded in again
  });

  it("counts the previous note as wrong once it has gone quiet and time has passed", () => {
    const l = new NoteListener();
    feed(l, E2, 0, 300, E2);
    feed(l, null, 320, 200, A2);
    expect(feed(l, E2, 3000, 300, A2)).toEqual(["miss"]);
  });

  it("still takes a hit an octave away from the previous note", () => {
    const l = new NoteListener();
    feed(l, E2, 0, 300, E2);
    expect(feed(l, E2 + 24, 320, 300, E2 + 24)).toEqual(["hit"]);
  });

  it("forgets everything on reset", () => {
    const l = new NoteListener();
    feed(l, E2, 0, 300, E2);
    l.reset();
    expect(feed(l, E2, 320, 300, A2)).toEqual(["miss"]);
  });
});
