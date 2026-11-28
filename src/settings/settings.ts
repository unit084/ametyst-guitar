import { load, save } from "../lib/storage";

export type Settings = { apiKey: string | null; chatEnabled: boolean };

const KEY = "settings";
const DEFAULTS: Settings = { apiKey: null, chatEnabled: true };
const listeners = new Set<(s: Settings) => void>();

function normalize(raw: unknown): Settings {
  const r = (typeof raw === "object" && raw !== null ? raw : {}) as Partial<Record<keyof Settings, unknown>>;
  const key = typeof r.apiKey === "string" ? r.apiKey.trim() : "";
  return {
    apiKey: key ? key : null,
    chatEnabled: typeof r.chatEnabled === "boolean" ? r.chatEnabled : DEFAULTS.chatEnabled,
  };
}

export function loadSettings(): Settings {
  return normalize(load<unknown>(KEY, DEFAULTS));
}

export function saveSettings(s: Settings): boolean {
  const clean = normalize(s);
  const ok = save(KEY, clean);
  listeners.forEach((fn) => fn(clean));
  return ok;
}

export function onSettingsChange(fn: (s: Settings) => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
