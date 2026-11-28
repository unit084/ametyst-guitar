import type Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { rigSummary, type Rig } from "../gear/rig";
import { FALLBACK, MODEL, requireClient } from "./client";
import { AppError } from "./errors";
import { REFINE_INSTRUCTION, SYSTEM_TONE } from "./prompts";
import { ToneResponseSchema, ToneValidationError, validateTone, type ToneResult } from "./toneSchema";
import { recordAbortedRequest, recordUsage } from "./usage";

type BetaMessageParam = Anthropic.Beta.Messages.BetaMessageParam;
type BetaTextBlockParam = Anthropic.Beta.Messages.BetaTextBlockParam;

const MAX_TOKENS = 16000;

/** Stable prefix: rules, then the rig (changes rarely). One breakpoint caches both. */
function system(rig: Rig): BetaTextBlockParam[] {
  return [
    { type: "text", text: SYSTEM_TONE },
    { type: "text", text: `Sprzęt użytkownika:\n${rigSummary(rig)}`, cache_control: { type: "ephemeral" } },
  ];
}

function askText(input: { query: string; part?: string }): string {
  const part = input.part?.trim();
  return `Utwór: ${input.query.trim()}\nCzęść: ${part ? part : "główne brzmienie gitary w utworze"}`;
}

async function call(messages: BetaMessageParam[], rig: Rig, signal?: AbortSignal): Promise<ToneResult> {
  const client = requireClient();
  // create(), not parse(): parse() throws on an unparseable body before we can
  // read stop_reason (e.g. an empty refusal). validateTone does the checking.
  const blocks = system(rig);
  signal?.throwIfAborted(); // nothing sent, nothing to count
  const response = await client.beta.messages
    .create(
      {
        model: MODEL,
        max_tokens: MAX_TOKENS,
        betas: [...FALLBACK.betas],
        fallbacks: FALLBACK.fallbacks,
        system: blocks,
        messages,
        output_config: { format: betaZodOutputFormat(ToneResponseSchema), effort: "medium" },
      },
      // Every retry is billed: the user decides whether to try again.
      { signal, maxRetries: 0 },
    )
    .catch((e: unknown) => {
      if (signal?.aborted) recordAbortedRequest([...blocks.map((b) => b.text), ...messages.map((m) => String(m.content))]);
      throw e;
    });
  recordUsage(response.usage);

  if (response.stop_reason === "refusal") throw new AppError("refusal");
  if (response.stop_reason === "max_tokens") throw new ToneValidationError("Odpowiedź ucięta (max_tokens).");

  const text = response.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("");
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new ToneValidationError("Odpowiedź nie jest poprawnym JSON.");
  }
  return validateTone(raw, rig);
}

/** Tone for a song on the user's rig. Throws AppError (no_key/limit/refusal), SDK errors or ToneValidationError. */
export function requestTone(input: { query: string; part?: string }, rig: Rig, signal?: AbortSignal): Promise<ToneResult> {
  return call([{ role: "user", content: askText(input) }], rig, signal);
}

/** Adjust a previous result ("więcej przesteru", "za ciemno"). */
export function refineTone(prev: ToneResult, instruction: string, rig: Rig, signal?: AbortSignal): Promise<ToneResult> {
  return call(
    [
      { role: "user", content: askText({ query: `${prev.song} — ${prev.artist}`, part: prev.part }) },
      { role: "assistant", content: JSON.stringify(prev) },
      { role: "user", content: `Doprecyzowanie: ${instruction.trim()}\n${REFINE_INSTRUCTION}` },
    ],
    rig,
    signal,
  );
}
