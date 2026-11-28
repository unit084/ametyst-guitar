import { z } from "zod";
import { findDef, type Control, type DeviceDef } from "../gear/catalog";
import type { Rig } from "../gear/rig";
import { isToneDbUrl } from "../tone/tonedb";

/**
 * Wire schema for structured outputs (output_config.format). Structured outputs
 * need `additionalProperties: false` on every object, so device settings travel
 * as a list of { control, value } pairs; validateTone turns them into a record.
 */
const Setting = z.object({ control: z.string(), value: z.union([z.number(), z.string()]) });
const Area = z.enum(["wzmacniacz", "przester", "efekty", "gitara"]);

export const ToneResponseSchema = z.object({
  status: z.enum(["ok", "unknown", "ambiguous"]),
  candidates: z.array(z.object({ song: z.string(), artist: z.string() })),
  song: z.string(),
  artist: z.string(),
  part: z.string(),
  originalRig: z.string(),
  guitar: z.object({ pickup: z.string(), volume: z.number(), tone: z.number(), note: z.string() }),
  chain: z.array(z.object({ deviceId: z.string(), enabled: z.boolean(), settings: z.array(Setting), note: z.string() })),
  accuracy: z.object({
    overall: z.number(),
    breakdown: z.array(z.object({ area: Area, score: z.number(), why: z.string() })),
    upgrades: z.array(z.object({ gear: z.string(), newScore: z.number(), why: z.string() })),
  }),
  summary: z.string(),
  playingTips: z.array(z.string()),
  /** The ToneDB page used for the original gear, or null. */
  source: z.union([z.object({ name: z.string(), url: z.string(), aiGenerated: z.boolean() }), z.null()]),
});

export type ToneStatus = "ok" | "unknown" | "ambiguous";
export type ToneSource = { name: "ToneDB"; url: string; aiGenerated: boolean };
export type Settings = Record<string, number | string>;
export type ToneResult = {
  status: ToneStatus;
  candidates: { song: string; artist: string }[];
  song: string;
  artist: string;
  part: string;
  originalRig: string;
  guitar: { pickup: string; volume: number; tone: number; note: string };
  chain: { deviceId: string; enabled: boolean; settings: Settings; note: string }[];
  accuracy: {
    overall: number;
    breakdown: { area: z.infer<typeof Area>; score: number; why: string }[];
    upgrades: { gear: string; newScore: number; why: string }[];
  };
  summary: string;
  playingTips: string[];
  /** Absent on tones saved before ToneDB (Task 21). */
  source?: ToneSource | null;
};

export class ToneValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ToneValidationError";
  }
}

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
const str = (v: unknown) => (typeof v === "string" ? v : "");
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const num = (v: unknown): number | null => {
  const n = typeof v === "string" && v.trim() !== "" ? Number(v) : v;
  return typeof n === "number" && Number.isFinite(n) ? n : null;
};
const pct = (v: unknown) => Math.max(0, Math.min(100, Math.round(num(v) ?? 0)));

/** Clamp to [min, max] and snap to the control's step. */
function fitKnob(c: Extract<Control, { kind: "knob" }>, v: number): number {
  const clamped = Math.max(c.min, Math.min(c.max, v));
  const snapped = c.min + Math.round((clamped - c.min) / c.step) * c.step;
  return Math.min(c.max, Number(snapped.toFixed(4)));
}

function fitValue(c: Control, v: unknown): number | string | undefined {
  if (c.kind === "knob") {
    const n = num(v);
    return n == null ? undefined : fitKnob(c, n);
  }
  if (typeof v !== "string") return undefined;
  const want = v.trim().toLowerCase();
  return c.options.find((o) => o.toLowerCase() === want);
}

/** Accepts the wire list form [{control, value}] or a plain record. */
function settingsOf(raw: unknown, def: DeviceDef): Settings {
  const pairs: [string, unknown][] = Array.isArray(raw)
    ? raw.filter(isObj).map((s) => [str(s.control), s.value])
    : isObj(raw)
      ? Object.entries(raw)
      : [];
  const out: Settings = {};
  for (const [id, value] of pairs) {
    const c = def.controls.find((x) => x.id === id);
    if (!c || id in out) continue;
    const fitted = fitValue(c, value);
    if (fitted !== undefined) out[id] = fitted;
  }
  return out;
}

function guitarOf(raw: unknown, rig: Rig): ToneResult["guitar"] {
  const g = isObj(raw) ? raw : {};
  const def = findDef(rig.guitarId, rig.custom);
  const control = (id: string) => def?.controls.find((c) => c.id === id);
  const pickupCtl = control("pickup");
  const options = pickupCtl?.kind === "switch" ? pickupCtl.options : [];
  const pickup = (pickupCtl && fitValue(pickupCtl, g.pickup)) ?? options[0] ?? str(g.pickup);
  const knobVal = (id: string) => {
    const c = control(id);
    const n = num(g[id]) ?? 10;
    return c?.kind === "knob" ? fitKnob(c, n) : Math.max(0, Math.min(10, n));
  };
  return { pickup: String(pickup), volume: knobVal("volume"), tone: knobVal("tone"), note: str(g.note) };
}

/**
 * Makes a model reply safe to show: only devices and controls the rig really
 * has, values inside their ranges, whole-percent scores. Throws
 * ToneValidationError when the reply cannot be salvaged.
 */
// Same page with or without "www.".
const pageKey = (url: string) => url.replace("://www.", "://").replace(/\/+$/, "");

/** A source is kept only for a ToneDB page this request really provided (fetched). */
function sourceOf(raw: unknown, allowed: string[]): ToneSource | null {
  if (!isObj(raw) || typeof raw.url !== "string") return null;
  const match = allowed.find((a) => isToneDbUrl(a) && pageKey(a) === pageKey(raw.url as string));
  return match ? { name: "ToneDB", url: match, aiGenerated: raw.aiGenerated === true } : null;
}

export function validateTone(raw: unknown, rig: Rig, opts: { sources?: string[] } = {}): ToneResult {
  if (!isObj(raw)) throw new ToneValidationError("Odpowiedź nie jest obiektem JSON.");
  const status = raw.status as ToneStatus;
  if (status !== "ok" && status !== "unknown" && status !== "ambiguous") {
    throw new ToneValidationError("Brak poprawnego pola status.");
  }

  // Lists below feed keyed UI lists: drop duplicates (first wins).
  const seenCand = new Set<string>();
  const candidates = arr(raw.candidates)
    .filter(isObj)
    .map((c) => ({ song: str(c.song).trim(), artist: str(c.artist).trim() }))
    .filter((c) => {
      const k = `${c.song}\u0000${c.artist}`.toLowerCase();
      if (!c.song || seenCand.has(k)) return false;
      seenCand.add(k);
      return true;
    });

  const base = {
    status,
    candidates,
    song: str(raw.song),
    artist: str(raw.artist),
    part: str(raw.part),
    originalRig: str(raw.originalRig),
    summary: str(raw.summary),
    playingTips: arr(raw.playingTips).filter((t): t is string => typeof t === "string" && t.trim() !== ""),
  };

  if (status !== "ok") {
    return {
      ...base,
      source: null,
      guitar: { pickup: "", volume: 0, tone: 0, note: "" },
      chain: [],
      accuracy: { overall: 0, breakdown: [], upgrades: [] },
    };
  }

  // Chain in rig order: pedals as wired, then the amp.
  const order = [...rig.pedals.map((p) => p.deviceId), rig.ampId];
  const given = new Map<string, Obj>();
  for (const item of arr(raw.chain).filter(isObj)) {
    const id = str(item.deviceId);
    if (order.includes(id) && !given.has(id)) given.set(id, item);
  }
  const chain = order.flatMap((id) => {
    const def = findDef(id, rig.custom);
    if (!def) return [];
    const item = given.get(id);
    const isAmp = id === rig.ampId;
    if (!item) return [{ deviceId: id, enabled: isAmp, settings: {}, note: "" }];
    return [
      {
        deviceId: id,
        // An amp cannot be bypassed.
        enabled: isAmp || item.enabled !== false,
        settings: settingsOf(item.settings, def),
        note: str(item.note),
      },
    ];
  });

  const acc = isObj(raw.accuracy) ? raw.accuracy : {};
  const overall = pct(acc.overall);
  const areas = new Set(Area.options as readonly string[]);
  const accuracy: ToneResult["accuracy"] = {
    overall,
    breakdown: arr(acc.breakdown)
      .filter(isObj)
      .filter((b) => areas.delete(str(b.area))) // each area once
      .map((b) => ({ area: str(b.area) as z.infer<typeof Area>, score: pct(b.score), why: str(b.why) })),
    upgrades: arr(acc.upgrades)
      .filter(isObj)
      .filter((u) => str(u.gear).trim() !== "")
      .map((u) => ({ gear: str(u.gear), newScore: Math.max(overall, pct(u.newScore)), why: str(u.why) })),
  };

  return { ...base, guitar: guitarOf(raw.guitar, rig), chain, accuracy, source: sourceOf(raw.source, opts.sources ?? []) };
}

/** Settings keyed by device id, as SignalChain expects (guitar included). */
export function chainSettings(r: ToneResult, rig: Rig): Map<string, Settings> {
  const m = new Map<string, Settings>(r.chain.map((c) => [c.deviceId, c.settings]));
  if (r.status === "ok") m.set(rig.guitarId, { pickup: r.guitar.pickup, volume: r.guitar.volume, tone: r.guitar.tone });
  return m;
}
