import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { defaultRig } from "../gear/rig";
import { saveSettings } from "../settings/settings";
import { memoryStorage } from "../test/memoryStorage";
import { buildChatMessages, chatContext, sendChat, type ChatMsg } from "./chat";
import { MODEL } from "./client";
import type { ToneResult } from "./toneSchema";
import { monthSpendUsd } from "./usage";

const alt = (n: number, first: ChatMsg["role"] = "user"): ChatMsg[] =>
  Array.from({ length: n }, (_, i) => ({
    role: (i % 2 === 0) === (first === "user") ? "user" : "assistant",
    text: `m${i}`,
  }));

describe("buildChatMessages", () => {
  it("keeps the last 6 exchanges plus the current question, starting with user", () => {
    const out = buildChatMessages(alt(21)); // u,a,…,u
    expect(out).toHaveLength(13);
    expect(out[0].role).toBe("user");
    expect(out.at(-1)).toEqual({ role: "user", text: "m20" });
  });

  it("drops a trailing assistant message", () => {
    const out = buildChatMessages(alt(20)); // ends with assistant
    expect(out.at(-1)).toEqual({ role: "user", text: "m18" });
    expect(out[0].role).toBe("user");
    expect(out.length).toBeLessThanOrEqual(13);
  });

  it("returns empty for empty history", () => {
    expect(buildChatMessages([])).toEqual([]);
  });

  it("respects maxTurns", () => {
    expect(buildChatMessages(alt(21), 2)).toHaveLength(5);
  });

  it("merges consecutive same-role messages and skips blanks", () => {
    const out = buildChatMessages([
      { role: "user", text: "a" },
      { role: "user", text: "  " },
      { role: "user", text: "b" },
    ]);
    expect(out).toEqual([{ role: "user", text: "a\n\nb" }]);
  });
});

describe("chatContext", () => {
  it("describes the rig and the last tone", () => {
    const tone = {
      status: "ok",
      song: "Smoke on the Water",
      artist: "Deep Purple",
      part: "Riff",
      guitar: { pickup: "Mostek", volume: 10, tone: 8, note: "" },
      chain: [{ deviceId: "boss-ds-2", enabled: true, settings: { dist: 3.5 }, note: "" }],
      accuracy: { overall: 71, breakdown: [], upgrades: [] },
      summary: "Crunch.",
    } as unknown as ToneResult;
    const ctx = chatContext(defaultRig(), tone);
    expect(ctx).toContain("boss-ds-2");
    expect(ctx).toContain("Smoke on the Water");
    expect(ctx).toContain("dist=3.5");
    expect(chatContext(defaultRig(), null)).toContain("brak");
  });
});

// --- streaming ---

function sse(events: object[]): Response {
  const body = events.map((e) => `event: ${(e as { type: string }).type}\ndata: ${JSON.stringify(e)}\n\n`).join("");
  return new Response(body, { status: 200, headers: { "content-type": "text/event-stream" } });
}

function streamOf(chunks: string[], stop = "end_turn", extraBlocks: object[] = []): object[] {
  const usage = { input_tokens: 1000, output_tokens: 0, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 };
  const ev: object[] = [
    { type: "message_start", message: { id: "m", type: "message", role: "assistant", model: MODEL, content: [], stop_reason: null, stop_sequence: null, usage } },
  ];
  let i = 0;
  for (const b of extraBlocks) {
    ev.push({ type: "content_block_start", index: i, content_block: b }, { type: "content_block_stop", index: i });
    i++;
  }
  ev.push({ type: "content_block_start", index: i, content_block: { type: "text", text: "" } });
  for (const c of chunks) ev.push({ type: "content_block_delta", index: i, delta: { type: "text_delta", text: c } });
  ev.push({ type: "content_block_stop", index: i });
  ev.push({ type: "message_delta", delta: { stop_reason: stop, stop_sequence: null }, usage: { output_tokens: 1000 } });
  ev.push({ type: "message_stop" });
  return ev;
}

// One mock for the file: the SDK client is cached per key and keeps its fetch.
const fetchMock = vi.fn();
const lastBody = () => JSON.parse(String((fetchMock.mock.calls.at(-1) as unknown as [string, RequestInit])[1].body));

beforeEach(() => {
  vi.stubGlobal("localStorage", memoryStorage());
  saveSettings({ apiKey: "sk-ant-test", chatEnabled: true });
  fetchMock.mockReset();
  fetchMock.mockImplementation(async () => sse(streamOf(["Zdejmij ", "trochę ", "basu."])));
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

describe("sendChat", () => {
  const ctx = { rig: defaultRig(), lastTone: null };

  it("streams text, returns the full answer and records usage", async () => {
    const seen: string[] = [];
    const text = await sendChat([{ role: "user", text: "Buczy, co zmienić?" }], ctx, (t) => seen.push(t));
    expect(text).toBe("Zdejmij trochę basu.");
    expect(seen.at(-1)).toBe("Zdejmij trochę basu.");
    expect(seen.length).toBeGreaterThan(1);
    expect(monthSpendUsd()).toBeCloseTo((1000 * 2 + 1000 * 10) / 1e6, 10);
  });

  it("sends a low-effort, fallback-enabled, cached streaming request", async () => {
    await sendChat([{ role: "user", text: "Hej" }], ctx, () => {});
    const body = lastBody();
    expect(body.stream).toBe(true);
    expect(body.model).toBe("claude-sonnet-5-5");
    expect(body.output_config).toEqual({ effort: "low" });
    expect(body.fallbacks).toBe("default");
    expect(body.system[0].cache_control).toBeUndefined();
    expect(body.system.at(-1).cache_control).toEqual({ type: "ephemeral" });
    expect(body.messages).toEqual([{ role: "user", content: "Hej" }]);
  });

  it("shows only the fallback model's text after a mid-stream switch", async () => {
    fetchMock.mockImplementation(async () =>
      sse(
        streamOf(["Odpowiedź modelu zapasowego."], "end_turn", [
          { type: "text", text: "Częściowa odp" },
          { type: "fallback", from: { model: MODEL }, to: { model: "claude-sonnet-5" } },
        ]),
      ),
    );
    const seen: string[] = [];
    const text = await sendChat([{ role: "user", text: "x" }], ctx, (t) => seen.push(t));
    expect(text).toBe("Odpowiedź modelu zapasowego.");
    expect(seen.at(-1)).toBe("Odpowiedź modelu zapasowego.");
  });

  it("turns a refusal into AppError('refusal') and still records usage", async () => {
    fetchMock.mockImplementation(async () => sse(streamOf([], "refusal")));
    await expect(sendChat([{ role: "user", text: "x" }], ctx, () => {})).rejects.toMatchObject({ kind: "refusal" });
    expect(monthSpendUsd()).toBeGreaterThan(0);
  });

  it("does not call the API without a user message", async () => {
    await expect(sendChat([], ctx, () => {})).rejects.toThrow();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
