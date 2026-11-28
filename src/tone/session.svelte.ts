import { classifyError, type ErrorKind } from "../claude/errors";
import { refineTone, requestTone } from "../claude/tone";
import type { ToneResult } from "../claude/toneSchema";
import { loadRig } from "../gear/rig";
import { setLastTone } from "./lastTone";
import { matchesRig, rigKey, saveTone, type SavedTone } from "./saved";
import { findToneDb, type ToneDbCandidate, type ToneDbEntry } from "./tonedb";

/**
 * State of the Brzmienie tab, kept outside the component: a request started
 * there finishes (and its usage is recorded) even if the user switches tabs,
 * and an unsaved result is still there on return. Only Cancel aborts.
 */
export type TonePhase = "idle" | "loading" | "refining" | "done" | "error";

export const toneSession = $state({
  query: "",
  part: null as string | null,
  refineText: "",
  phase: "idle" as TonePhase,
  errorKind: "other" as ErrorKind,
  result: null as ToneResult | null,
  /** Rig fingerprint the result was made for (undefined for old saved tones). */
  resultRigKey: undefined as string | undefined,
  savedId: null as string | null,
  canRetry: false,
  /** The request offers ToneDB pages to Claude ("Sprawdzam ToneDB…"). */
  checkingToneDb: false,
});

// ~75 kB, so loaded with the first tone request, not at startup.
let index: Promise<ToneDbEntry[]> | null = null;
function toneDbIndex(): Promise<ToneDbEntry[]> {
  index ??= import("./tonedb-index.json")
    .then((m) => m.default as ToneDbEntry[])
    .catch(() => {
      index = null; // try again next time (e.g. offline before the chunk was cached)
      return [];
    });
  return index;
}

async function toneDbCandidates(query: string, part: string | null): Promise<ToneDbCandidate[]> {
  return findToneDb(query, part, await toneDbIndex());
}

let ctrl: AbortController | null = null;
let retryAction: (() => Promise<void>) | null = null;

async function run(task: (signal: AbortSignal) => Promise<ToneResult>, kind: "loading" | "refining", key: string): Promise<void> {
  ctrl?.abort();
  const mine = new AbortController();
  ctrl = mine;
  toneSession.phase = kind;
  try {
    const r = await task(mine.signal);
    if (ctrl !== mine) return;
    toneSession.result = r;
    toneSession.resultRigKey = key;
    toneSession.savedId = null;
    toneSession.phase = "done";
    if (r.status === "ok") setLastTone(r);
  } catch (e) {
    if (mine.signal.aborted || ctrl !== mine) return;
    toneSession.errorKind = classifyError(e);
    toneSession.phase = "error";
  } finally {
    if (ctrl === mine) ctrl = null;
  }
}

export function ask(query = toneSession.query, part = toneSession.part): Promise<void> {
  const text = query.trim();
  if (!text) return Promise.resolve();
  toneSession.query = text;
  toneSession.part = part;
  const rig = loadRig();
  const action = () =>
    run(
      async (signal) => {
        const tonedb = await toneDbCandidates(text, part);
        toneSession.checkingToneDb = tonedb.length > 0;
        try {
          return await requestTone({ query: text, part: part ?? undefined, tonedb }, rig, signal);
        } finally {
          toneSession.checkingToneDb = false;
        }
      },
      "loading",
      rigKey(rig),
    );
  retryAction = action;
  toneSession.canRetry = true;
  return action();
}

export function refine(): Promise<void> {
  const prev = toneSession.result;
  const text = toneSession.refineText.trim();
  if (!prev || !text) return Promise.resolve();
  const rig = loadRig();
  const action = () =>
    run(
      async (signal) => {
        const r = await refineTone(prev, text, rig, signal);
        toneSession.refineText = "";
        return r;
      },
      "refining",
      rigKey(rig),
    );
  retryAction = action;
  toneSession.canRetry = true;
  return action();
}

export function retry(): void {
  if (retryAction) void retryAction();
}

export function cancel(): void {
  ctrl?.abort();
  ctrl = null;
  toneSession.phase = toneSession.result ? "done" : "idle";
}

export function closeError(): void {
  toneSession.phase = toneSession.result ? "done" : "idle";
}

export function saveCurrent(): void {
  const r = toneSession.result;
  if (!r || toneSession.savedId) return;
  const s = saveTone(r, loadRig());
  toneSession.savedId = s.id;
  toneSession.resultRigKey = s.rigKey;
}

export function openSaved(s: SavedTone): void {
  ctrl?.abort();
  ctrl = null;
  toneSession.result = s.result;
  toneSession.resultRigKey = s.rigKey;
  toneSession.savedId = s.id;
  toneSession.phase = "done";
  toneSession.query = `${s.result.song} — ${s.result.artist}`;
  toneSession.part = s.result.part || null;
  setLastTone(s.result);
}

/** The shown result was made for a different set of devices than the current rig. */
export function isRigChanged(): boolean {
  const r = toneSession.result;
  if (!r || r.status !== "ok") return false;
  return !matchesRig({ result: r, rigKey: toneSession.resultRigKey }, loadRig());
}

/** Back to an empty tab (keeps nothing running). */
export function resetTone(): void {
  ctrl?.abort();
  ctrl = null;
  retryAction = null;
  Object.assign(toneSession, {
    query: "",
    part: null,
    refineText: "",
    phase: "idle",
    errorKind: "other",
    result: null,
    resultRigKey: undefined,
    savedId: null,
    canRetry: false,
    checkingToneDb: false,
  });
}
