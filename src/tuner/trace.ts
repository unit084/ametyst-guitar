/** Pure logic of the tuner display: what to tell the player, and the pitch history. */
import { IN_TUNE_CENTS } from "../audio/tunings";

export type Tone = "far" | "near" | "ok";

const NEAR_CENTS = 15;

export function instruction(cents: number | null): { label: "Podkręć" | "Popuść" | "Czysto" | null; tone: Tone | null } {
  if (cents === null) return { label: null, tone: null };
  const off = Math.abs(cents);
  if (off <= IN_TUNE_CENTS) return { label: "Czysto", tone: "ok" };
  return { label: cents < 0 ? "Podkręć" : "Popuść", tone: off <= NEAR_CENTS ? "near" : "far" };
}

export function displayCents(c: number): string {
  const n = Math.round(Math.abs(c));
  return n === 0 ? "0" : `${c < 0 ? "−" : "+"}${n}`;
}

/** The last few seconds of readings; null marks silence (a gap in the line). */
export class TraceBuffer {
  private samples: { t: number; cents: number | null }[] = [];

  constructor(private readonly windowMs = 3000) {}

  push(cents: number | null, tMs: number): void {
    this.samples.push({ t: tMs, cents });
    this.trim(tMs);
  }

  /** Oldest first. */
  points(nowMs: number): { ageMs: number; cents: number | null }[] {
    this.trim(nowMs);
    return this.samples.map((s) => ({ ageMs: nowMs - s.t, cents: s.cents }));
  }

  clear(): void {
    this.samples = [];
  }

  private trim(nowMs: number): void {
    const keep = this.samples.findIndex((s) => nowMs - s.t <= this.windowMs);
    if (keep !== 0) this.samples.splice(0, keep < 0 ? this.samples.length : keep);
  }
}
