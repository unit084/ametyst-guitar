import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MODEL } from "../claude/client";
import { monthSpendUsd } from "../claude/usage";
import { saveSettings } from "../settings/settings";
import { memoryStorage } from "../test/memoryStorage";
import { chatSession, clearChat, retry, send, stop } from "./session.svelte";

const sse = (e: { type: string }) => new TextEncoder().encode(`event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`);

/** A streamed answer the test drives by hand. */
function liveAnswer() {
  let c!: ReadableStreamDefaultController<Uint8Array>;
  let signal: AbortSignal | undefined;
  fetchMock.mockImplementation(async (_url: unknown, init: RequestInit) => {
    signal = init.signal ?? undefined;
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        c = controller;
        signal!.addEventListener("abort", () => c.error(new DOMException("a", "AbortError")));
      },
    });
    return new Response(body, { headers: { "content-type": "text/event-stream" } });
  });
  return {
    get aborted() {
      return signal?.aborted ?? false;
    },
    async say(text: string) {
      await vi.waitFor(() => expect(c).toBeDefined());
      c.enqueue(sse({ type: "message_start", message: { id: "m", type: "message", role: "assistant", model: MODEL, content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 1000, output_tokens: 0 } } } as never));
      c.enqueue(sse({ type: "content_block_start", index: 0, content_block: { type: "text", text: "" } } as never));
      c.enqueue(sse({ type: "content_block_delta", index: 0, delta: { type: "text_delta", text } } as never));
    },
    finish() {
      c.enqueue(sse({ type: "content_block_stop", index: 0 } as never));
      c.enqueue(sse({ type: "message_delta", delta: { stop_reason: "end_turn", stop_sequence: null }, usage: { output_tokens: 100 } } as never));
      c.enqueue(sse({ type: "message_stop" }));
      c.close();
    },
  };
}

const fetchMock = vi.fn();
let n = 0;

beforeEach(() => {
  vi.stubGlobal("localStorage", memoryStorage());
  saveSettings({ apiKey: `sk-ant-chat-${n++}`, chatEnabled: true });
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
  clearChat();
});
afterEach(() => vi.unstubAllGlobals());

const texts = () => chatSession.messages.map((m) => `${m.role}:${m.text}`);
const shows = (t: string) => vi.waitFor(() => expect(texts().at(-1)).toBe(`assistant:${t}`));

describe("chat session", () => {
  it("streams and finishes without any component, recording usage", async () => {
    const a = liveAnswer();
    const done = send("Buczy");
    expect(chatSession.streaming).toBe(true);
    await a.say("Zdejmij basu.");
    await shows("Zdejmij basu.");
    a.finish();
    await done;
    expect(chatSession.streaming).toBe(false);
    expect(texts()).toEqual(["user:Buczy", "assistant:Zdejmij basu."]);
    expect(monthSpendUsd()).toBeGreaterThan(0);
  });

  it("ignores blank text and a second question while one is streaming", async () => {
    const a = liveAnswer();
    await send("   ");
    expect(chatSession.messages).toEqual([]);
    const done = send("raz");
    await send("dwa");
    expect(texts()).toEqual(["user:raz"]);
    await a.say("ok");
    a.finish();
    await done;
  });

  it("Stop aborts and keeps what had arrived", async () => {
    const a = liveAnswer();
    const done = send("x");
    await a.say("Częściowo");
    await shows("Częściowo");
    stop();
    await done;
    expect(a.aborted).toBe(true);
    expect(chatSession.streaming).toBe(false);
    expect(chatSession.errorKind).toBeNull();
    expect(texts()).toEqual(["user:x", "assistant:Częściowo"]);
  });

  it("drops a half answer on error and can retry the question", async () => {
    fetchMock.mockImplementation(async () => new Response("{}", { status: 500, headers: { "content-type": "application/json" } }));
    await send("x");
    expect(chatSession.errorKind).toBe("other");
    expect(texts()).toEqual(["user:x"]);
    const a = liveAnswer();
    const done = retry();
    expect(chatSession.errorKind).toBeNull();
    await a.say("Teraz tak.");
    a.finish();
    await done;
    expect(texts()).toEqual(["user:x", "assistant:Teraz tak."]);
  });

  it("a new conversation stops the running answer", async () => {
    const a = liveAnswer();
    const done = send("x");
    await a.say("pół");
    clearChat();
    await done;
    expect(a.aborted).toBe(true);
    expect(chatSession.messages).toEqual([]);
    expect(chatSession.streaming).toBe(false);
  });

  it("the parent switching the chat off stops the answer", async () => {
    const a = liveAnswer();
    const done = send("x");
    await a.say("pół");
    saveSettings({ apiKey: "sk-ant-x", chatEnabled: false });
    await done;
    expect(a.aborted).toBe(true);
    expect(chatSession.streaming).toBe(false);
  });
});
