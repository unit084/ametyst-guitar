export type Note = { name: string; octave: number; midi: number; cents: number };

const NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];

export function midiToFreq(midi: number, a4 = 440): number {
  return a4 * Math.pow(2, (midi - 69) / 12);
}

export function midiToName(midi: number): string {
  const m = Math.round(midi);
  return NAMES[((m % 12) + 12) % 12] + (Math.floor(m / 12) - 1);
}

export function freqToNote(freq: number, a4 = 440): Note {
  const exact = 69 + 12 * Math.log2(freq / a4);
  const midi = Math.round(exact);
  const cents = Math.round((exact - midi) * 1000) / 10;
  return {
    name: NAMES[((midi % 12) + 12) % 12],
    octave: Math.floor(midi / 12) - 1,
    midi,
    cents: cents === 0 ? 0 : cents, // normalise -0
  };
}
