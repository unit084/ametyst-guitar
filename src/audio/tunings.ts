import { midiToFreq } from "./notes";

/** strings: MIDI numbers from string 6 (low) to string 1 (high). */
export type Tuning = { id: string; label: string; strings: number[] };

export const IN_TUNE_CENTS = 5;

export const TUNINGS: Tuning[] = [
  { id: "standard", label: "Standard E", strings: [40, 45, 50, 55, 59, 64] },
  { id: "drop-d", label: "Drop D", strings: [38, 45, 50, 55, 59, 64] },
  { id: "eb", label: "E♭ standard", strings: [39, 44, 49, 54, 58, 63] },
  { id: "d-standard", label: "D standard", strings: [38, 43, 48, 53, 57, 62] },
  { id: "open-g", label: "Open G", strings: [38, 43, 50, 55, 59, 62] },
];

export function nearestString(freq: number, t: Tuning): { index: number; cents: number } {
  let index = 0;
  let cents = Infinity;
  t.strings.forEach((midi, i) => {
    const c = 1200 * Math.log2(freq / midiToFreq(midi));
    if (Math.abs(c) < Math.abs(cents)) {
      cents = c;
      index = i;
    }
  });
  return { index, cents: Math.round(cents * 10) / 10 };
}
