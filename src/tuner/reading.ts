import { freqToNote, midiToFreq, midiToName } from "../audio/notes";
import { IN_TUNE_CENTS, nearestString, type Tuning } from "../audio/tunings";

export type TunerMode = "auto" | "manual" | "chromatic";

export type Reading = {
  label: string; // note letter, e.g. "C#"
  octave: number;
  cents: number; // deviation from the target
  stringIndex: number | null; // 0 = string 6
};

function split(midi: number) {
  const name = midiToName(midi);
  const m = /^([A-G]#?)(-?\d+)$/.exec(name)!;
  return { label: m[1], octave: Number(m[2]) };
}

export function computeReading(freq: number, mode: TunerMode, tuning: Tuning, manualIndex: number): Reading {
  if (mode === "chromatic") {
    const n = freqToNote(freq);
    return { label: n.name, octave: n.octave, cents: n.cents, stringIndex: null };
  }
  const index = mode === "manual" ? manualIndex : nearestString(freq, tuning).index;
  const midi = tuning.strings[index];
  const cents = Math.round(1200 * Math.log2(freq / midiToFreq(midi)) * 10) / 10;
  return { ...split(midi), cents, stringIndex: index };
}

const HOLD_MS = 500;

/**
 * Fires once when the reading stays within ±IN_TUNE_CENTS for 500 ms.
 * `key` names the target (string or note): a new target starts a new hold, even
 * if the previous one never stopped ringing.
 */
export class InTuneTracker {
  private since: number | null = null;
  private fired = false;
  private key: string | undefined;

  update(cents: number | null, tMs: number, key?: string): boolean {
    if (key !== this.key) {
      this.key = key;
      this.since = null;
      this.fired = false;
    }
    if (cents == null || Math.abs(cents) >= IN_TUNE_CENTS) {
      this.since = null;
      this.fired = false;
      return false;
    }
    this.since ??= tMs;
    if (!this.fired && tMs - this.since >= HOLD_MS) {
      this.fired = true;
      return true;
    }
    return false;
  }

  get holding(): boolean {
    return this.since != null;
  }
}

/** Offset for the readout: cents up to ±100, whole semitones beyond (e.g. wrong string in manual mode). */
export function formatOffset(cents: number): string {
  const sign = (v: number) => (v > 0 ? "+" : v < 0 ? "−" : "");
  if (Math.abs(cents) >= 100) {
    const st = Math.round(cents / 100);
    const n = Math.abs(st);
    const word = n === 1 ? "półton" : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? "półtony" : "półtonów";
    return `${sign(st)}${n} ${word}`;
  }
  const v = Math.abs(cents) < 0.05 ? 0 : cents;
  return `${sign(v)}${Math.abs(v).toFixed(1).replace(".", ",")} ct`;
}
