import { load, save } from "../lib/storage";

/**
 * USD per million tokens for MODEL (claude-sonnet-5-5).
 * Source: Anthropic model pricing table (claude-api skill, cached 2026-11-03):
 * input $2, output $10, cache read $0.10; 5-minute cache write = 1.25 × input.
 * A server-side fallback may bill at the fallback model's rates — this meter is an estimate.
 */
export const PRICING = { input: 2, output: 10, cacheRead: 0.1, cacheWrite: 2.5 } as const;
export const BUDGET_USD = 5;

export type UsageLike = {
  input_tokens: number;
  output_tokens: number;
  cache_read_input_tokens?: number | null;
  cache_creation_input_tokens?: number | null;
};

type MonthTotals = { usd: number; requests: number };

const isTotals = (v: unknown): v is MonthTotals =>
  typeof v === "object" && v !== null && Number.isFinite((v as MonthTotals).usd) && Number.isFinite((v as MonthTotals).requests);

const monthKey = (d: Date) => `usage:${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;

const listeners = new Set<() => void>();

export function costUsd(u: UsageLike): number {
  return (
    (u.input_tokens * PRICING.input +
      u.output_tokens * PRICING.output +
      (u.cache_read_input_tokens ?? 0) * PRICING.cacheRead +
      (u.cache_creation_input_tokens ?? 0) * PRICING.cacheWrite) /
    1_000_000
  );
}

export function recordUsage(u: UsageLike, now = new Date()): void {
  const key = monthKey(now);
  const t = load<MonthTotals>(key, { usd: 0, requests: 0 }, isTotals);
  save(key, { usd: t.usd + costUsd(u), requests: t.requests + 1 });
  listeners.forEach((fn) => fn());
}

/**
 * A cancelled request was still read (and billed) by the server, but no usage
 * comes back: count its input, estimated from the text that was sent.
 */
export function recordAbortedRequest(texts: string[], now = new Date()): void {
  const chars = texts.reduce((sum, t) => sum + t.length, 0);
  recordUsage({ input_tokens: Math.ceil(chars / 3.5), output_tokens: 0 }, now);
}

export function monthSpendUsd(now = new Date()): number {
  return load<MonthTotals>(monthKey(now), { usd: 0, requests: 0 }, isTotals).usd;
}

export function budgetState(now = new Date()): "ok" | "warn" | "exhausted" {
  const spent = monthSpendUsd(now);
  if (spent >= BUDGET_USD) return "exhausted";
  if (spent >= BUDGET_USD * 0.8) return "warn";
  return "ok";
}

/** Notified after every recordUsage (for the settings meter and the limit bar). */
export function onUsageChange(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
