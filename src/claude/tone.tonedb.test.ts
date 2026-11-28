import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { defaultRig } from "../gear/rig";
import { saveSettings } from "../settings/settings";
import { memoryStorage } from "../test/memoryStorage";
import type { ToneDbCandidate } from "../tone/tonedb";
import { MODEL } from "./client";
import { refineTone, requestTone } from "./tone";
import { monthSpendUsd } from "./usage";

const rig = defaultRig();
const URL_R = "https://tonedb.co/tones/deep-purple/smoke-on-the-water/rhythm-guitar-5065";
const URL_L = "https://tonedb.co/tones/deep-purple/smoke-on-the-water/lead-guitar-965a";
const candidates: ToneDbCandidate[] = [
  { artist: "Deep Purple", song: "Smoke on the Water", part: "rhythm", url: URL_R, score: 1 },
  { artist: "Deep Purple", song: "Smoke on the Water", part: "lead", url: URL_L, score: 1 },
];

const tone = (source: unknown) => ({
  status: "ok",
  candidates: [],
  song: "Smoke on the Water",
  artist: "Deep Purple",
  part: "Riff",
  originalRig: "Strat, Marshall Major (wg ToneDB)",
  guitar: { pickup: "Mostek", volume: 10, tone: 8, note: "" },
  chain: [],
  accuracy: { overall: 70, breakdown: [], upgrades: [] },
  summary: "Crunch.",
  playingTips: [],
  source,
});

const usage = { input_tokens: 2000, output_tokens: 1000, cache_read_input_tokens: 0, cache_creation_input_tokens: 0, server_tool_use: { web_fetch_requests: 1, web_search_requests: 0 } };
const fetchUse = (url: string) => ({ type: "server_tool_use", id: "srvtoolu_1", name: "web_fetch", input: { url } });
const fetchOk = (url: string) => ({
  type: "web_fetch_tool_result",
  tool_use_id: "srvtoolu_1",
  content: { type: "web_fetch_result", url, content: { type: "document", source: { type: "text", media_type: "text/plain", data: "Tone Profile… AI generated" }, title: "Smoke on the Water" }, retrieved_at: "2026-11-28T10:00:00Z" },
});
const fetchErr = { type: "web_fetch_tool_result", tool_use_id: "srvtoolu_1", content: { type: "web_fetch_tool_result_error", error_code: "url_not_accessible" } };
const text = (t: string) => ({ type: "text", text: t });

function message(content: object[], stop_reason = "end_turn") {
  return { id: "m", type: "message", role: "assistant", model: MODEL, content, stop_reason, stop_sequence: null, usage };
}
const respond = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

const fetchMock = vi.fn();
const bodies = () => fetchMock.mock.calls.map((c) => JSON.parse(String((c as unknown as [string, RequestInit])[1].body)));

beforeEach(() => {
  vi.stubGlobal("localStorage", memoryStorage());
  saveSettings({ apiKey: "sk-ant-test", chatEnabled: true });
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

const src = (url: string) => ({ name: "ToneDB", url, aiGenerated: true });

describe("requestTone with ToneDB candidates", () => {
  it("offers the pages to a fetch-only web_fetch tool and keeps the source of the fetched page", async () => {
    fetchMock.mockImplementation(async () => respond(message([text("Sprawdzam ToneDB."), fetchUse(URL_R), fetchOk(URL_R), text(JSON.stringify(tone(src(URL_R))))])));
    const r = await requestTone({ query: "Smoke on the Water", part: "Riff", tonedb: candidates }, rig);
    expect(r.source).toEqual({ name: "ToneDB", url: URL_R, aiGenerated: true });

    const body = bodies()[0];
    expect(body.tools).toEqual([
      { type: "web_fetch_20250910", name: "web_fetch", allowed_domains: ["tonedb.co", "www.tonedb.co"], max_uses: 1, max_content_tokens: 2000 },
    ]);
    // web_fetch only fetches URLs that appear in a user message.
    const user = body.messages[0].content as string;
    expect(user).toContain(URL_R);
    expect(user).toContain(URL_L);
    expect(body.output_config.format.type).toBe("json_schema");
    expect(body.fallbacks).toBe("default");
  });

  it("drops a source the model did not actually fetch, or whose fetch failed", async () => {
    fetchMock.mockImplementation(async () => respond(message([text(JSON.stringify(tone(src(URL_L))))])));
    expect((await requestTone({ query: "x", tonedb: candidates }, rig)).source).toBeNull();
    fetchMock.mockImplementation(async () => respond(message([fetchUse(URL_R), fetchErr, text(JSON.stringify(tone(src(URL_R))))])));
    expect((await requestTone({ query: "x", tonedb: candidates }, rig)).source).toBeNull();
  });

  it("records usage of every response, also across pause_turn", async () => {
    fetchMock
      .mockImplementationOnce(async () => respond(message([fetchUse(URL_R)], "pause_turn")))
      .mockImplementationOnce(async () => respond(message([fetchOk(URL_R), text(JSON.stringify(tone(src(URL_R))))])));
    const r = await requestTone({ query: "x", tonedb: candidates }, rig);
    expect(r.source?.url).toBe(URL_R); // the fetch from the first response counts
    const second = bodies()[1];
    expect(second.messages.at(-1).role).toBe("assistant"); // resumed, no extra "continue"
    expect(monthSpendUsd()).toBeCloseTo((2 * (2000 * 2 + 1000 * 10)) / 1e6, 10);
  });

  it("falls back to a plain request when the API rejects the tool", async () => {
    fetchMock
      .mockImplementationOnce(async () => respond({ type: "error", error: { type: "invalid_request_error", message: "tools: web_fetch is not supported with output_config.format" } }, 400))
      .mockImplementationOnce(async () => respond(message([text(JSON.stringify(tone(null)))])));
    const r = await requestTone({ query: "x", tonedb: candidates }, rig);
    expect(r.status).toBe("ok");
    expect(r.source).toBeNull();
    expect(bodies()[1].tools).toBeUndefined();
    expect(bodies()[1].messages[0].content).not.toContain("tonedb.co");
  });

  it("does not hide a spend limit behind the fallback", async () => {
    fetchMock.mockImplementation(async () => respond({ type: "error", error: { type: "invalid_request_error", message: "Your credit balance is too low" } }, 400));
    await expect(requestTone({ query: "x", tonedb: candidates }, rig)).rejects.toMatchObject({ status: 400 });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("works as before without candidates", async () => {
    fetchMock.mockImplementation(async () => respond(message([text(JSON.stringify(tone(null)))])));
    await requestTone({ query: "Nieznany utwór" }, rig);
    expect(bodies()[0].tools).toBeUndefined();
    expect(bodies()[0].messages[0].content).not.toContain("ToneDB");
  });
});

describe("refineTone with a ToneDB source", () => {
  it("keeps the earlier source without fetching again", async () => {
    fetchMock.mockImplementation(async () => respond(message([fetchUse(URL_R), fetchOk(URL_R), text(JSON.stringify(tone(src(URL_R))))])));
    const first = await requestTone({ query: "x", tonedb: candidates }, rig);
    fetchMock.mockImplementation(async () => respond(message([text(JSON.stringify(tone(src(URL_R))))])));
    const refined = await refineTone(first, "więcej przesteru", rig);
    expect(refined.source?.url).toBe(URL_R);
    expect(bodies().at(-1).tools).toBeUndefined();
  });
});
