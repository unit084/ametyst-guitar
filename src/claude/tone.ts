import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { rigSummary, type Rig } from "../gear/rig";
import { FALLBACK, MODEL, requireClient } from "./client";
import type { ToneDbCandidate } from "../tone/tonedb";
import { AppError, classifyError } from "./errors";
import { REFINE_INSTRUCTION, SYSTEM_TONE } from "./prompts";
import { ToneResponseSchema, ToneValidationError, validateTone, type ToneResult } from "./toneSchema";
import { recordAbortedRequest, recordUsage } from "./usage";

type BetaMessageParam = Anthropic.Beta.Messages.BetaMessageParam;
type BetaTextBlockParam = Anthropic.Beta.Messages.BetaTextBlockParam;
type BetaContentBlock = Anthropic.Beta.Messages.BetaContentBlock;

const MAX_TOKENS = 16000;

/**
 * ToneDB pages are read by Claude (the site sends no CORS headers). Basic
 * web_fetch (20250910): no dynamic filtering, so no code-execution container
 * and a predictable cost — one page, capped at ~2k tokens. Fetching has no fee
 * of its own; the fetched text is billed as input tokens.
 */
const TONEDB_TOOL: Anthropic.Beta.Messages.BetaWebFetchTool20250910 = {
  type: "web_fetch_20250910",
  name: "web_fetch",
  allowed_domains: ["tonedb.co", "www.tonedb.co"],
  max_uses: 1,
  max_content_tokens: 2000, // a tone page is ~1k tokens of text; this caps a bloated one
};
const MAX_RESUMES = 2; // pause_turn from the server-side tool loop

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

function toneDbText(c: ToneDbCandidate[]): string {
  const lines = c.map((e) => `- ${e.artist} — ${e.song} (${e.part}${e.detail ? `, ${e.detail}` : ""}): ${e.url}`);
  return `ToneDB — strony, które mogą pasować do tego utworu (pobierz narzędziem web_fetch najwyżej jedną, najlepiej pasującą do części):\n${lines.join("\n")}`;
}

/** URLs of pages web_fetch really returned (not errors). */
function fetchedUrls(content: BetaContentBlock[]): string[] {
  return content.flatMap((b) => (b.type === "web_fetch_tool_result" && b.content.type === "web_fetch_result" ? [b.content.url] : []));
}

/** The JSON answer: the last text block (a short note may precede a tool call). */
function answerText(content: BetaContentBlock[]): string {
  const texts = content.flatMap((b) => (b.type === "text" ? [b.text] : []));
  for (let i = texts.length - 1; i >= 0; i--) {
    try {
      JSON.parse(texts[i]);
      return texts[i];
    } catch {
      // not this one
    }
  }
  return texts.join("");
}

type CallOpts = { tonedb?: ToneDbCandidate[]; sources?: string[] };

async function call(messages: BetaMessageParam[], rig: Rig, signal?: AbortSignal, opts: CallOpts = {}): Promise<ToneResult> {
  const client = requireClient();
  // create(), not parse(): parse() throws on an unparseable body before we can
  // read stop_reason (e.g. an empty refusal). validateTone does the checking.
  const blocks = system(rig);
  const tonedb = opts.tonedb ?? [];
  let convo = messages;
  const fetched: string[] = [];

  for (let resumes = 0; ; resumes++) {
    signal?.throwIfAborted(); // nothing sent, nothing to count
    const response = await client.beta.messages
      .create(
        {
          model: MODEL,
          max_tokens: MAX_TOKENS,
          betas: [...FALLBACK.betas],
          fallbacks: FALLBACK.fallbacks,
          system: blocks,
          messages: convo,
          ...(tonedb.length ? { tools: [TONEDB_TOOL] } : {}),
          output_config: { format: betaZodOutputFormat(ToneResponseSchema), effort: "medium" },
        },
        // Every retry is billed: the user decides whether to try again.
        { signal, maxRetries: 0 },
      )
      .catch((e: unknown) => {
        if (signal?.aborted) recordAbortedRequest([...blocks.map((b) => b.text), ...convo.map((m) => String(m.content))]);
        throw e;
      });
    // Always, whatever happens next: input tokens include any fetched page.
    recordUsage(response.usage);
    fetched.push(...fetchedUrls(response.content));

    if (response.stop_reason === "pause_turn" && resumes < MAX_RESUMES) {
      // The server-side tool loop paused: send its turn back as is to resume.
      convo = [...convo, { role: "assistant", content: response.content }];
      continue;
    }
    if (response.stop_reason === "refusal") throw new AppError("refusal");
    if (response.stop_reason === "max_tokens" || response.stop_reason === "pause_turn") {
      throw new ToneValidationError("Odpowiedź ucięta.");
    }

    let raw: unknown;
    try {
      raw = JSON.parse(answerText(response.content));
    } catch {
      throw new ToneValidationError("Odpowiedź nie jest poprawnym JSON.");
    }
    const key = (u: string) => u.replace("://www.", "://");
    const sources = [...(opts.sources ?? []), ...tonedb.filter((c) => fetched.some((f) => key(f) === key(c.url))).map((c) => c.url)];
    return validateTone(raw, rig, { sources });
  }
}

/**
 * Tone for a song on the user's rig. With ToneDB candidates Claude may read one
 * page for the original gear; if the API rejects the tool, the request is made
 * again without it (a 400 is not billed). Throws AppError (no_key/limit/refusal),
 * SDK errors or ToneValidationError.
 */
export async function requestTone(
  input: { query: string; part?: string; tonedb?: ToneDbCandidate[] },
  rig: Rig,
  signal?: AbortSignal,
): Promise<ToneResult> {
  const plain = () => call([{ role: "user", content: askText(input) }], rig, signal);
  if (!input.tonedb?.length) return plain();
  try {
    return await call([{ role: "user", content: `${askText(input)}\n\n${toneDbText(input.tonedb)}` }], rig, signal, { tonedb: input.tonedb });
  } catch (e) {
    if (e instanceof Anthropic.BadRequestError && classifyError(e) !== "limit" && !signal?.aborted) return plain();
    throw e;
  }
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
    // No new fetch: the earlier page stays the source.
    { sources: prev.source ? [prev.source.url] : [] },
  );
}
