import type { ToneResult } from "../claude/toneSchema";
import type { Rig } from "../gear/rig";
import { load, save } from "../lib/storage";

/** rigKey: fingerprint of the rig the tone was made for (absent on tones saved before it existed). */
export type SavedTone = { id: string; savedAt: string; result: ToneResult; rigKey?: string };

/** Which devices, in which order. On/off state is part of a tone, not of the rig. */
export function rigKey(r: Rig): string {
  return [r.guitarId, ...r.pedals.map((p) => p.deviceId), r.ampId].join(">");
}

/** Was this tone made for the current rig? Older saves compare the chain's devices (no guitar info). */
export function matchesRig(s: Pick<SavedTone, "result" | "rigKey">, r: Rig): boolean {
  if (s.rigKey) return s.rigKey === rigKey(r);
  const had = s.result.chain.map((c) => c.deviceId).join(">");
  return had === [...r.pedals.map((p) => p.deviceId), r.ampId].join(">");
}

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

export function saveTone(r: ToneResult, rig?: Rig, now = new Date()): SavedTone {
  const entry: SavedTone = {
    id: `${now.getTime().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
    savedAt: now.toISOString(),
    result: r,
    ...(rig ? { rigKey: rigKey(rig) } : {}),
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
