/**
 * Backup of the rig, saved tones, own tunings and the headstock choice. Settings stay on the phone: never the API
 * key, and not the chat switch either — it is the parent's, a file must not
 * flip it. Older files with `settings` are accepted and that part ignored.
 */
import { isCustomTuning, isHeadstock, listCustom, loadHeadstock, type HeadstockStyle } from "../audio/customTunings";
import type { Tuning } from "../audio/tunings";
import type { ToneResult } from "../claude/toneSchema";
import { isRig, loadRig, type Rig } from "../gear/rig";
import { save } from "../lib/storage";
import { listSaved, type SavedTone } from "../tone/saved";

/** tunings and headstock are absent in files made before they existed. */
export type Backup = { version: 1; rig: Rig; tones: SavedTone[]; tunings?: Tuning[]; headstock?: HeadstockStyle };

export function exportBackup(): string {
  const backup: Backup = { version: 1, rig: loadRig(), tones: listSaved(), tunings: listCustom(), headstock: loadHeadstock() };
  return JSON.stringify(backup, null, 2);
}

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
const objects = (v: unknown): v is Obj[] => Array.isArray(v) && v.every(isObj);
const uniqueIds = (list: { id: string }[]) => new Set(list.map((x) => x.id)).size === list.length;

/** Everything the Brzmienie tab reads while drawing a saved tone. */
function isTone(v: unknown): v is SavedTone {
  if (!isObj(v) || typeof v.id !== "string" || typeof v.savedAt !== "string" || !isObj(v.result)) return false;
  const r = v.result as Partial<Record<keyof ToneResult, unknown>>;
  return (
    [r.song, r.artist, r.part, r.originalRig, r.summary].every((s) => typeof s === "string") &&
    r.status === "ok" &&
    isObj(r.guitar) &&
    objects(r.candidates) &&
    objects(r.chain) &&
    r.chain.every((c) => typeof c.deviceId === "string" && isObj(c.settings)) &&
    Array.isArray(r.playingTips) &&
    isObj(r.accuracy) &&
    typeof r.accuracy.overall === "number" &&
    objects(r.accuracy.breakdown) &&
    objects(r.accuracy.upgrades)
  );
}

type Failure = { ok: false; reason: string };

/** Check a file without writing anything. */
export function readBackup(json: string): { ok: true; data: Backup } | Failure {
  const fail = (reason: string): Failure => ({ ok: false, reason });
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch {
    return fail("To nie jest plik kopii (nie da się go odczytać).");
  }
  if (!isObj(raw)) return fail("To nie jest plik kopii z Ametyst.");
  if (raw.version !== 1) return fail("Ta kopia pochodzi z innej wersji aplikacji.");
  const { rig, tones, tunings, headstock } = raw;
  const tuningsOk = tunings === undefined || (Array.isArray(tunings) && tunings.every(isCustomTuning) && uniqueIds(tunings));
  const headstockOk = headstock === undefined || isHeadstock(headstock);
  if (!isRig(rig) || !Array.isArray(tones) || !tones.every(isTone) || !uniqueIds(tones) || !tuningsOk || !headstockOk) {
    return fail("Plik kopii jest uszkodzony. Nic nie zostało zmienione.");
  }
  const data: Backup = { version: 1, rig, tones: tones.slice(0, 100) };
  if (tunings !== undefined) data.tunings = tunings as Tuning[];
  if (headstock !== undefined) data.headstock = headstock as HeadstockStyle;
  return { ok: true, data };
}

export function importBackup(json: string): { ok: true } | Failure {
  const read = readBackup(json);
  if (!read.ok) return read;

  // [storage key, new value, current value]; fields the file lacks stay as they are.
  const { rig, tones, tunings, headstock } = read.data;
  const writes: [string, unknown, unknown][] = [
    ["rig", rig, loadRig()],
    ["tones", tones, listSaved()],
  ];
  if (tunings) writes.push(["custom-tunings", tunings, listCustom()]);
  if (headstock) writes.push(["headstock", headstock, loadHeadstock()]);

  if (!writes.every(([key, next]) => save(key, next))) {
    for (const [key, , previous] of writes) save(key, previous);
    return { ok: false, reason: "Telefon nie pozwolił zapisać danych. Nic nie zostało zmienione." };
  }
  return { ok: true };
}
