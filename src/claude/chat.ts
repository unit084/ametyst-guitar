import type Anthropic from "@anthropic-ai/sdk";
import { findDef } from "../gear/catalog";
import { rigSummary, type Rig } from "../gear/rig";
import { FALLBACK, MODEL, requireClient } from "./client";
import { AppError } from "./errors";
import { SYSTEM_CHAT } from "./prompts";
import type { ToneResult } from "./toneSchema";
import { recordAbortedRequest, recordUsage } from "./usage";

export type ChatMsg = { role: "user" | "assistant"; text: string };

type BetaMessage = Anthropic.Beta.Messages.BetaMessage;
type BetaTextBlockParam = Anthropic.Beta.Messages.BetaTextBlockParam;

const MAX_TOKENS = 8000;

/**
 * What goes to the API: the last `maxTurns` exchanges plus the current question.
 * Always starts and ends with a user message; trailing assistant text is dropped,
 * consecutive same-role messages are merged, blank ones skipped.
 */
export function buildChatMessages(history: ChatMsg[], maxTurns = 6): ChatMsg[] {
  const merged: ChatMsg[] = [];
  for (const m of history) {
    const text = m.text.trim();
    if (!text) continue;
    const prev = merged.at(-1);
    if (prev && prev.role === m.role) prev.text = `${prev.text}\n\n${text}`;
    else merged.push({ role: m.role, text });
  }
  while (merged.at(-1)?.role === "assistant") merged.pop();
  const out = merged.slice(-(2 * maxTurns + 1));
  while (out[0]?.role === "assistant") out.shift();
  return out;
}

function toneLine(r: ToneResult, rig: Rig): string {
  const devices = r.chain
    .filter((c) => c.enabled)
    .map((c) => {
      const d = findDef(c.deviceId, rig.custom);
      const vals = Object.entries(c.settings)
        .map(([k, v]) => `${k}=${v}`)
        .join(", ");
      return `- ${d ? `${d.brand} ${d.model}` : c.deviceId} [${c.deviceId}]: ${vals || "bez ustawień"}`;
    });
  return [
    `${r.song} — ${r.artist}${r.part ? ` (${r.part})` : ""}, dokładność ${r.accuracy.overall}% (szacunek)`,
    `Gitara: przetwornik ${r.guitar.pickup}, volume ${r.guitar.volume}, tone ${r.guitar.tone}`,
    ...devices,
    r.summary ? `Podsumowanie: ${r.summary}` : "",
  ]
    .filter(Boolean)
    .join("\n");
}

/** Per-user context appended after the fixed chat rules. */
export function chatContext(rig: Rig, lastTone: ToneResult | null): string {
  return [
    "Kontekst",
    "Sprzęt rozmówcy:",
    rigSummary(rig),
    "",
    "Ostatnio dobrane brzmienie:",
    lastTone && lastTone.status === "ok" ? toneLine(lastTone, rig) : "(brak)",
  ].join("\n");
}

/** Text the user should see: blocks after the last fallback switch (earlier text was declined). */
function visibleText(m: BetaMessage): string {
  let start = 0;
  m.content.forEach((b, i) => {
    if (b.type === "fallback") start = i + 1;
  });
  return m.content
    .slice(start)
    .flatMap((b) => (b.type === "text" ? [b.text] : []))
    .join("");
}

/**
 * Streams a chat answer. `onText` gets the full visible text so far.
 * Throws AppError (no_key / limit / refusal) or SDK errors; usage is recorded
 * whenever the API reported any, including after Stop.
 */
export async function sendChat(
  history: ChatMsg[],
  ctx: { rig: Rig; lastTone: ToneResult | null },
  onText: (full: string) => void,
  signal?: AbortSignal,
): Promise<string> {
  const messages = buildChatMessages(history);
  if (messages.length === 0) throw new Error("Brak pytania do wysłania.");
  const client = requireClient();

  const system: BetaTextBlockParam[] = [
    { type: "text", text: SYSTEM_CHAT },
    { type: "text", text: chatContext(ctx.rig, ctx.lastTone), cache_control: { type: "ephemeral" } },
  ];

  signal?.throwIfAborted(); // nothing sent, nothing to count
  const stream = client.beta.messages.stream(
    {
      model: MODEL,
      max_tokens: MAX_TOKENS,
      betas: [...FALLBACK.betas],
      fallbacks: FALLBACK.fallbacks,
      system,
      messages: messages.map((m) => ({ role: m.role, content: m.text })),
      output_config: { effort: "low" },
    },
    // Every retry is billed: the user decides whether to try again.
    { signal, maxRetries: 0 },
  );

  let shown = "";
  stream.on("streamEvent", (_e, snapshot) => {
    const t = visibleText(snapshot);
    if (t !== shown) {
      shown = t;
      onText(t);
    }
  });

  let final: BetaMessage | undefined;
  try {
    final = await stream.finalMessage();
  } finally {
    const usage = (final ?? stream.currentMessage)?.usage;
    if (usage) recordUsage(usage);
    else if (signal?.aborted) recordAbortedRequest([...system.map((b) => b.text), ...messages.map((m) => m.text)]);
  }

  if (final.stop_reason === "refusal") throw new AppError("refusal");
  const text = visibleText(final);
  if (text !== shown) onText(text);
  return text;
}
