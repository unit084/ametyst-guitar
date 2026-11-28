/** The player's own tunings, the recently used ones and the headstock drawing. */
import { load, save } from "../lib/storage";
import { TUNINGS, type Tuning } from "./tunings";

export const MIDI_MIN = 35; // B1
export const MIDI_MAX = 76; // E5
export const NAME_MAX = 40;
const RECENT_MAX = 3;
/** Semitones above standard from which a string is in danger of snapping. */
const SAFE_RAISE = 3;

export type HeadstockStyle = "inline" | "split";

const STANDARD = TUNINGS[0];

export function isCustomTuning(v: unknown): v is Tuning {
  const t = v as Tuning;
  return (
    typeof v === "object" &&
    v !== null &&
    typeof t.id === "string" &&
    t.id.startsWith("custom-") &&
    typeof t.label === "string" &&
    t.label.trim() !== "" &&
    t.label.length <= NAME_MAX &&
    Array.isArray(t.strings) &&
    t.strings.length === 6 &&
    t.strings.every((m) => Number.isInteger(m) && m >= MIDI_MIN && m <= MIDI_MAX)
  );
}

export function newTuning(label: string, strings: number[]): Tuning {
  const name = label.trim();
  const slug = name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 30);
  const random = Math.random().toString(36).slice(2, 6).padEnd(4, "0");
  return { id: `custom-${slug || "stroj"}-${random}`, label: name, strings: [...strings] };
}

const isList = (v: unknown): v is unknown[] => Array.isArray(v);

/** Broken or repeated entries are skipped, the rest survives. */
export function listCustom(): Tuning[] {
  const seen = new Set<string>();
  return load<unknown[]>("custom-tunings", [], isList)
    .filter(isCustomTuning)
    .filter((t) => !seen.has(t.id) && seen.add(t.id));
}

/** Adds or replaces (same id). False when invalid or the phone refuses the write. */
export function saveCustom(t: Tuning): boolean {
  if (!isCustomTuning(t)) return false;
  const list = listCustom();
  const at = list.findIndex((x) => x.id === t.id);
  if (at < 0) list.push(t);
  else list[at] = t;
  return save("custom-tunings", list);
}

export function deleteCustom(id: string): void {
  save(
    "custom-tunings",
    listCustom().filter((t) => t.id !== id),
  );
}

export function allTunings(): Tuning[] {
  return [...TUNINGS, ...listCustom()];
}

/** A deleted or unknown id means standard tuning. */
export function findTuning(id: string): Tuning {
  return allTunings().find((t) => t.id === id) ?? STANDARD;
}

const recentIds = () => load<unknown[]>("tunings-recent", [], isList).filter((x): x is string => typeof x === "string");

export function recentTunings(): Tuning[] {
  const all = allTunings();
  return recentIds().flatMap((id) => all.find((t) => t.id === id) ?? []);
}

export function rememberTuning(id: string): void {
  save("tunings-recent", [id, ...recentIds().filter((x) => x !== id)].slice(0, RECENT_MAX));
}

export const isHeadstock = (v: unknown): v is HeadstockStyle => v === "inline" || v === "split";

export function loadHeadstock(): HeadstockStyle {
  return load("headstock", "inline", isHeadstock);
}

export function saveHeadstock(style: HeadstockStyle): void {
  save("headstock", style);
}

/** index: 0 = string 6. */
export function isRisky(index: number, midi: number): boolean {
  return midi > STANDARD.strings[index] + SAFE_RAISE;
}
