import Anthropic from "@anthropic-ai/sdk";
import { loadSettings } from "../settings/settings";
import { AppError, classifyError, type ErrorKind } from "./errors";
import { budgetState } from "./usage";

/** One constant to switch models (e.g. to "claude-opus-5-5"). Pricing in usage.ts follows it. */
export const MODEL = "claude-sonnet-5-5";

/**
 * Server-side refusal fallback, spread into every `client.beta.messages.*` call.
 * Callers must still check `stop_reason === "refusal"` (the fallback can refuse too).
 */
export const FALLBACK = {
  betas: ["server-side-fallback-2026-07-01"],
  fallbacks: "default",
} as const satisfies Pick<Anthropic.Beta.Messages.MessageCreateParams, "betas" | "fallbacks">;

let cached: { key: string; client: Anthropic } | null = null;

function make(apiKey: string, maxRetries = 2): Anthropic {
  // The key lives only in this device's localStorage (spec §5); the SDK sends
  // the anthropic-dangerous-direct-browser-access header for us.
  return new Anthropic({ apiKey, dangerouslyAllowBrowser: true, maxRetries });
}

/** Client for the saved key, or null when no key is set. */
export function getClient(): Anthropic | null {
  const key = loadSettings().apiKey;
  if (!key) return null;
  if (cached?.key !== key) cached = { key, client: make(key) };
  return cached.client;
}

/** For feature code: a client ready to spend, or an AppError (no_key / limit) without calling the API. */
export function requireClient(now = new Date()): Anthropic {
  const client = getClient();
  if (!client) throw new AppError("no_key");
  if (budgetState(now) === "exhausted") throw new AppError("limit");
  return client;
}

/**
 * Checks a key without spending tokens: the Models API is free and still
 * rejects a bad or revoked key. (A spent workspace limit only shows on a real call.)
 */
export async function testKey(key: string, signal?: AbortSignal): Promise<"ok" | ErrorKind> {
  const trimmed = key.trim();
  if (!trimmed) return "no_key";
  try {
    await make(trimmed, 0).models.retrieve(MODEL, {}, { signal });
    return "ok";
  } catch (e) {
    return classifyError(e);
  }
}
