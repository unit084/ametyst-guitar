import type { ToneResult } from "../claude/toneSchema";
import { load, save } from "../lib/storage";

export type SavedTone = { id: string; savedAt: string; result: ToneResult };

const KEY = "tones";
const MAX = 100;

const isSaved = (v: unknown): v is SavedTone => {
  const s = v as SavedTone;
  return typeof v === "object" && v !== null && typeof s.id === "string" && typeof s.savedAt === "string" && typeof s.result === "object" && s.result !== null && typeof s.result.song === "string";
};
const isList = (v: unknown): v is SavedTone[] => Array.isArray(v) && v.every(isSaved);

/** Newest first. */
export function listSaved(): SavedTone[] {
  return load<SavedTone[]>(KEY, [], isList);
}

export function saveTone(r: ToneResult, now = new Date()): SavedTone {
  const entry: SavedTone = {
    id: `${now.getTime().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
    savedAt: now.toISOString(),
    result: r,
  };
  save(KEY, [entry, ...listSaved()].slice(0, MAX));
  return entry;
}

export function deleteSaved(id: string): void {
  save(
    KEY,
    listSaved().filter((s) => s.id !== id),
  );
}
