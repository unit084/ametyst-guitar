import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { defaultRig } from "../gear/rig";
import { saveSettings } from "../settings/settings";
import { memoryStorage } from "../test/memoryStorage";
import { sendChat } from "./chat";
import { MODEL } from "./client";
import { defineDevice } from "./gearDefine";
import { requestTone } from "./tone";
import { monthSpendUsd } from "./usage";

/**
 * Costs: no hidden retries (each one is billed), and a request the user cancels
 * still shows on the meter (the server has already read the prompt).
 */
const fetchMock = vi.fn();
let n = 0;

beforeEach(() => {
  vi.stubGlobal("localStorage", memoryStorage());
  saveSettings({ apiKey: `sk-ant-abort-${n++}`, chatEnabled: true }); // new key = new client
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

const rig = defaultRig();
const calls: [string, (signal?: AbortSignal) => Promise<unknown>][] = [
  ["tone", (signal) => requestTone({ query: "Smoke on the Water" }, rig, signal)],
  ["device", (signal) => defineDevice("Joyo Vintage Overdrive", "pedal", signal)],
  ["chat", (signal) => sendChat([{ role: "user", text: "Buczy, co zmienić?" }], { rig, lastTone: null }, () => {}, signal)],
];

/** A request that only ends when it is aborted. */
const hang = (_url: unknown, init: RequestInit) =>
  new Promise<Response>((_, reject) => init.signal!.addEventListener("abort", () => reject(new DOMException("a", "AbortError"))));

function promptCost(): number {
  const body = JSON.parse(String(fetchMock.mock.calls[0][1].body));
  const system = typeof body.system === "string" ? body.system : body.system.map((b: { text: string }) => b.text).join("");
  const messages = body.messages.map((m: { content: string }) => m.content).join("");
  return (Math.ceil((system.length + messages.length) / 3.5) * 2) / 1e6;
}

describe.each(calls)("%s request", (_name, call) => {
  it("is not retried", async () => {
    fetchMock.mockImplementation(
      async () =>
        new Response(JSON.stringify({ type: "error", error: { type: "overloaded_error", message: "x" } }), {
          status: 529,
          headers: { "content-type": "application/json", "retry-after-ms": "1" },
        }),
    );
    await expect(call()).rejects.toThrow();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(monthSpendUsd()).toBe(0);
  });

  it("counts an estimate of the input when cancelled in flight", async () => {
    fetchMock.mockImplementation(hang);
    const ctrl = new AbortController();
    const pending = call(ctrl.signal);
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalled());
    ctrl.abort();
    await expect(pending).rejects.toThrow();
    expect(monthSpendUsd()).toBeCloseTo(promptCost(), 12);
    expect(monthSpendUsd()).toBeGreaterThan(0);
  });

  it("costs nothing when cancelled before it was sent", async () => {
    const ctrl = new AbortController();
    ctrl.abort();
    await expect(call(ctrl.signal)).rejects.toThrow();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(monthSpendUsd()).toBe(0);
  });
});

it("does not add the estimate on top of usage the stream already reported", async () => {
  const start = {
    type: "message_start",
    message: { id: "m", type: "message", role: "assistant", model: MODEL, content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 1000, output_tokens: 0 } },
  };
  fetchMock.mockImplementation(async (_url: unknown, init: RequestInit) => {
    const body = new ReadableStream({
      start(c) {
        c.enqueue(new TextEncoder().encode(`event: message_start\ndata: ${JSON.stringify(start)}\n\n`));
        init.signal!.addEventListener("abort", () => c.error(new DOMException("a", "AbortError")));
      },
    });
    return new Response(body, { headers: { "content-type": "text/event-stream" } });
  });
  const ctrl = new AbortController();
  const pending = sendChat([{ role: "user", text: "x" }], { rig, lastTone: null }, () => {}, ctrl.signal);
  await vi.waitFor(() => expect(fetchMock).toHaveBeenCalled());
  await new Promise((r) => setTimeout(r, 30)); // let message_start arrive
  ctrl.abort();
  await expect(pending).rejects.toThrow();
  expect(monthSpendUsd()).toBeCloseTo((1000 * 2) / 1e6, 12);
});
