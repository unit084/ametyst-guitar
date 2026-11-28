import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { defaultRig } from "../gear/rig";
import { saveSettings } from "../settings/settings";
import { memoryStorage } from "../test/memoryStorage";
import { MODEL } from "./client";
import { AppError } from "./errors";
import { refineTone, requestTone } from "./tone";
import { ToneValidationError, type ToneResult } from "./toneSchema";
import { monthSpendUsd, recordUsage } from "./usage";

const rig = defaultRig();

const okReply = {
  status: "ok",
  candidates: [],
  song: "Smoke on the Water",
  artist: "Deep Purple",
  part: "Riff",
  originalRig: "Strat, Marshall Major",
  guitar: { pickup: "Mostek", volume: 10, tone: 8, note: "" },
  chain: [
    { deviceId: "boss-ds-2", enabled: true, settings: [{ control: "dist", value: 3.2 }], note: "" },
    { deviceId: "harley-benton-hb-20r", enabled: true, settings: [{ control: "channel", value: "Overdrive" }], note: "" },
  ],
  accuracy: { overall: 70, breakdown: [], upgrades: [] },
  summary: "Crunch.",
  playingTips: [],
};

function message(text: string, stop_reason = "end_turn") {
  return {
    id: "msg_1",
    type: "message",
    role: "assistant",
    model: MODEL,
    content: [{ type: "text", text }],
    stop_reason,
    stop_sequence: null,
    usage: { input_tokens: 1000, output_tokens: 1000, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 },
  };
}

const respond = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

// One mock for the file: the SDK client is cached per key and keeps the fetch it was built with.
const fetchMock = vi.fn();
const lastBody = () => JSON.parse(String((fetchMock.mock.calls.at(-1) as unknown as [string, RequestInit])[1].body));
const lastHeaders = () => new Headers((fetchMock.mock.calls.at(-1) as unknown as [string, RequestInit])[1].headers);

beforeEach(() => {
  vi.stubGlobal("localStorage", memoryStorage());
  saveSettings({ apiKey: "sk-ant-test", chatEnabled: true });
  fetchMock.mockReset();
  fetchMock.mockImplementation(async () => respond(message(JSON.stringify(okReply))));
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

describe("requestTone", () => {
  it("sends a cached, structured, fallback-enabled request and validates the reply", async () => {
    const r = await requestTone({ query: "Smoke on the Water", part: "Riff" }, rig);
    expect(r.status).toBe("ok");
    expect(r.chain.find((c) => c.deviceId === "boss-ds-2")!.settings).toEqual({ dist: 3 });

    const body = lastBody();
    expect(body.model).toBe("claude-sonnet-5-5");
    expect(body.fallbacks).toBe("default");
    expect(lastHeaders().get("anthropic-beta")).toContain("server-side-fallback-2026-07-01");
    expect(body.output_config.effort).toBe("medium");
    expect(body.output_config.format.type).toBe("json_schema");
    expect(JSON.stringify(body.output_config.format.schema)).not.toMatch(/"additionalProperties":(true|\{)/);
    expect(body.system.at(-1).cache_control).toEqual({ type: "ephemeral" });
    expect(body.system.at(-1).text).toContain("boss-ds-2");
    expect(body.messages).toEqual([{ role: "user", content: "Utwór: Smoke on the Water\nCzęść: Riff" }]);
  });

  it("records usage", async () => {
    await requestTone({ query: "x" }, rig);
    expect(monthSpendUsd()).toBeCloseTo((1000 * 2 + 1000 * 10) / 1e6, 10);
  });

  it("records usage even when the reply cannot be used", async () => {
    fetchMock.mockImplementation(async () => respond(message("nie-json")));
    await expect(requestTone({ query: "x" }, rig)).rejects.toBeInstanceOf(ToneValidationError);
    fetchMock.mockImplementation(async () => respond(message("", "refusal")));
    await expect(requestTone({ query: "x" }, rig)).rejects.toMatchObject({ kind: "refusal" });
    expect(monthSpendUsd()).toBeCloseTo((2 * (1000 * 2 + 1000 * 10)) / 1e6, 10);
  });

  it("turns a refusal into AppError('refusal')", async () => {
    fetchMock.mockImplementation(async () => respond(message("", "refusal")));
    await expect(requestTone({ query: "x" }, rig)).rejects.toMatchObject({ kind: "refusal" });
  });

  it("does not call the API without a key or with the budget spent", async () => {
    saveSettings({ apiKey: null, chatEnabled: true });
    await expect(requestTone({ query: "x" }, rig)).rejects.toMatchObject({ kind: "no_key" });
    saveSettings({ apiKey: "sk-ant-test", chatEnabled: true });
    recordUsage({ input_tokens: 0, output_tokens: 500_000 });
    await expect(requestTone({ query: "x" }, rig)).rejects.toBeInstanceOf(AppError);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("passes ambiguous results through", async () => {
    fetchMock.mockImplementation(async () =>
      respond(
        message(
          JSON.stringify({
            ...okReply,
            status: "ambiguous",
            candidates: [{ song: "Smoke on the Water", artist: "Deep Purple" }, { song: "Smoke", artist: "Ben Folds Five" }],
            chain: [],
          }),
        ),
      ),
    );
    const r = await requestTone({ query: "Smoke" }, rig);
    expect(r.status).toBe("ambiguous");
    expect(r.candidates).toHaveLength(2);
  });
});

describe("refineTone", () => {
  it("sends the previous result and the instruction, ending on a user turn", async () => {
    const prev = await requestTone({ query: "Smoke on the Water" }, rig);
    await refineTone(prev as ToneResult, "więcej przesteru", rig);
    const msgs = lastBody().messages;
    expect(msgs.map((m: { role: string }) => m.role)).toEqual(["user", "assistant", "user"]);
    expect(msgs[2].content).toContain("Doprecyzowanie: więcej przesteru");
  });
});
