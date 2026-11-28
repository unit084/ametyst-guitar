import { load, save } from "../lib/storage";
import { findDef, type Control, type DeviceDef } from "./catalog";

export type ChainItem = { deviceId: string; enabled: boolean };
export type Rig = { guitarId: string; pedals: ChainItem[]; ampId: string; custom: DeviceDef[] };

export function defaultRig(): Rig {
  return {
    guitarId: "generic-electric",
    pedals: [
      { deviceId: "boss-ds-2", enabled: true },
      { deviceId: "boss-ch-1", enabled: true },
    ],
    ampId: "harley-benton-hb-20r",
    custom: [],
  };
}

const inChain = (r: Rig, i: number) => Number.isInteger(i) && i >= 0 && i < r.pedals.length;
const insert = (list: ChainItem[], i: number, item: ChainItem) => [...list.slice(0, i), item, ...list.slice(i)];
const without = (list: ChainItem[], i: number) => list.filter((_, n) => n !== i);

/** A model can sit in the chain once: tone settings are keyed by device id. */
export function addPedal(r: Rig, id: string, index = r.pedals.length): Rig {
  if (index < 0 || index > r.pedals.length || r.pedals.some((p) => p.deviceId === id)) return r;
  return { ...r, pedals: insert(r.pedals, index, { deviceId: id, enabled: true }) };
}

export function removePedal(r: Rig, index: number): Rig {
  if (!inChain(r, index)) return r;
  return { ...r, pedals: without(r.pedals, index) };
}

export function movePedal(r: Rig, from: number, to: number): Rig {
  if (!inChain(r, from) || !inChain(r, to) || from === to) return r;
  return { ...r, pedals: insert(without(r.pedals, from), to, r.pedals[from]) };
}

export function togglePedal(r: Rig, index: number): Rig {
  if (!inChain(r, index)) return r;
  return { ...r, pedals: r.pedals.map((p, n) => (n === index ? { ...p, enabled: !p.enabled } : p)) };
}

/** Forget a typed-in device; whatever it was used as falls back to the default. */
export function removeCustom(r: Rig, id: string): Rig {
  if (!r.custom.some((d) => d.id === id)) return r;
  return {
    guitarId: r.guitarId === id ? defaultRig().guitarId : r.guitarId,
    ampId: r.ampId === id ? defaultRig().ampId : r.ampId,
    pedals: r.pedals.filter((p) => p.deviceId !== id),
    custom: r.custom.filter((d) => d.id !== id),
  };
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;
const isStr = (v: unknown): v is string => typeof v === "string";
/** Ids key the drawn lists and the stored settings: a duplicate breaks both. */
const uniqueIds = (list: { id: string }[]) => new Set(list.map((x) => x.id)).size === list.length;

function isControl(v: unknown): v is Control {
  if (!isObj(v) || !isStr(v.id) || !isStr(v.label)) return false;
  if (v.kind === "knob") {
    const { min, max, step } = v;
    return typeof min === "number" && typeof max === "number" && typeof step === "number" && min < max && step > 0;
  }
  return v.kind === "switch" && Array.isArray(v.options) && v.options.every(isStr);
}

function isDef(v: unknown): v is DeviceDef {
  return (
    isObj(v) &&
    isStr(v.id) &&
    isStr(v.kind) &&
    isStr(v.brand) &&
    isStr(v.model) &&
    typeof v.verified === "boolean" &&
    isObj(v.look) &&
    isStr(v.look.color) &&
    isStr(v.look.style) &&
    Array.isArray(v.controls) &&
    v.controls.every(isControl) &&
    uniqueIds(v.controls as Control[])
  );
}

export function isRig(v: unknown): v is Rig {
  return (
    isObj(v) &&
    isStr(v.guitarId) &&
    isStr(v.ampId) &&
    Array.isArray(v.pedals) &&
    v.pedals.every((p) => isObj(p) && isStr(p.deviceId) && typeof p.enabled === "boolean") &&
    new Set(v.pedals.map((p) => p.deviceId)).size === v.pedals.length &&
    Array.isArray(v.custom) &&
    v.custom.every(isDef) &&
    uniqueIds(v.custom as DeviceDef[])
  );
}

export function loadRig(): Rig {
  return load("rig", defaultRig(), isRig);
}

export function saveRig(r: Rig): void {
  save("rig", r);
}

function describeControl(c: Control): string {
  return c.kind === "knob"
    ? `  - ${c.id} („${c.label}”): gałka ${c.min}–${c.max}, krok ${c.step}`
    : `  - ${c.id} („${c.label}”): przełącznik, opcje: ${c.options.map((o) => `"${o}"`).join(" | ")}`;
}

function describeDevice(def: DeviceDef, state = ""): string {
  const flags = [state, def.verified || def.kind === "guitar" ? "" : "kontrolki niezweryfikowane"].filter(Boolean);
  const head = `${def.brand} ${def.model} [id: ${def.id}]${flags.length ? ` (${flags.join(", ")})` : ""}`;
  return [head, ...def.controls.map(describeControl)].join("\n");
}

/** Plain-text description of the rig for prompts: devices, ids and controls. */
export function rigSummary(r: Rig): string {
  const one = (id: string) => {
    const def = findDef(id, r.custom);
    return def ? describeDevice(def) : "(brak)";
  };
  const pedals = r.pedals.flatMap((p) => {
    const def = findDef(p.deviceId, r.custom);
    return def ? [describeDevice(def, p.enabled ? "włączony" : "wyłączony")] : [];
  });
  return [
    `Gitara: ${one(r.guitarId)}`,
    `Pedały (kolejność od gitary do wzmacniacza):`,
    pedals.length ? pedals.join("\n") : "(brak)",
    `Wzmacniacz: ${one(r.ampId)}`,
  ].join("\n");
}
