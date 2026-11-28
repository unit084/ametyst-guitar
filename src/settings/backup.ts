/** Backup of the rig, saved tones and the chat switch. Never the API key. */
import type { ToneResult } from "../claude/toneSchema";
import { isRig, loadRig, type Rig } from "../gear/rig";
import { save } from "../lib/storage";
import { listSaved, type SavedTone } from "../tone/saved";
import { loadSettings, saveSettings } from "./settings";

export type Backup = { version: 1; rig: Rig; tones: SavedTone[]; settings: { chatEnabled: boolean } };

export function exportBackup(): string {
  const backup: Backup = {
    version: 1,
    rig: loadRig(),
    tones: listSaved(),
    settings: { chatEnabled: loadSettings().chatEnabled },
  };
  return JSON.stringify(backup, null, 2);
}

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
const objects = (v: unknown): v is Obj[] => Array.isArray(v) && v.every(isObj);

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
  const { rig, tones, settings } = raw;
  if (!isRig(rig) || !Array.isArray(tones) || !tones.every(isTone) || !isObj(settings) || typeof settings.chatEnabled !== "boolean") {
    return fail("Plik kopii jest uszkodzony. Nic nie zostało zmienione.");
  }
  return { ok: true, data: { version: 1, rig, tones: tones.slice(0, 100), settings: { chatEnabled: settings.chatEnabled } } };
}

export function importBackup(json: string): { ok: true } | Failure {
  const read = readBackup(json);
  if (!read.ok) return read;

  const before = { rig: loadRig(), tones: listSaved() };
  if (!save("rig", read.data.rig) || !save("tones", read.data.tones)) {
    save("rig", before.rig);
    save("tones", before.tones);
    return { ok: false, reason: "Telefon nie pozwolił zapisać danych. Nic nie zostało zmienione." };
  }
  // Spread keeps the key that is already on this phone.
  saveSettings({ ...loadSettings(), chatEnabled: read.data.settings.chatEnabled });
  return { ok: true };
}
