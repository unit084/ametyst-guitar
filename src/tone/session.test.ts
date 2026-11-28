import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MODEL } from "../claude/client";
import { monthSpendUsd } from "../claude/usage";
import { defaultRig, saveRig, addPedal } from "../gear/rig";
import { saveSettings } from "../settings/settings";
import { memoryStorage } from "../test/memoryStorage";
import { listSaved } from "./saved";
import { ask, cancel, isRigChanged, resetTone, saveCurrent, toneSession } from "./session.svelte";

const okReply = {
  status: "ok",
  candidates: [],
  song: "Smoke on the Water",
  artist: "Deep Purple",
  part: "",
  originalRig: "",
  guitar: { pickup: "Mostek", volume: 10, tone: 8, note: "" },
  chain: [],
  accuracy: { overall: 70, breakdown: [], upgrades: [] },
  summary: "",
  playingTips: [],
};

const respond = () =>
  new Response(
    JSON.stringify({
      id: "m",
      type: "message",
      role: "assistant",
      model: MODEL,
      content: [{ type: "text", text: JSON.stringify(okReply) }],
      stop_reason: "end_turn",
      stop_sequence: null,
      usage: { input_tokens: 1000, output_tokens: 1000 },
    }),
    { status: 200, headers: { "content-type": "application/json" } },
  );

const fetchMock = vi.fn();

beforeEach(() => {
  vi.stubGlobal("localStorage", memoryStorage());
  saveSettings({ apiKey: "sk-ant-test", chatEnabled: true });
  fetchMock.mockReset();
  fetchMock.mockImplementation(async () => respond());
  vi.stubGlobal("fetch", fetchMock);
  resetTone();
});
afterEach(() => vi.unstubAllGlobals());

describe("tone session", () => {
  it("finishes the request without any component and records usage", async () => {
    const done = ask("Smoke on the Water", null);
    expect(toneSession.phase).toBe("loading");
    await done;
    expect(toneSession.phase).toBe("done");
    expect(toneSession.result?.song).toBe("Smoke on the Water");
    expect(monthSpendUsd()).toBeGreaterThan(0);
  });

  it("only Cancel aborts", async () => {
    let seenSignal: AbortSignal | undefined;
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    fetchMock.mockImplementation(async (_u: string, init: RequestInit) => {
      seenSignal = init.signal ?? undefined;
      await gate;
      return respond();
    });
    const done = ask("x", null);
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalled());
    cancel();
    expect(seenSignal?.aborted).toBe(true);
    release();
    await done;
    expect(toneSession.phase).toBe("idle");
    expect(toneSession.result).toBeNull();
  });

  it("saves with the rig fingerprint and flags a changed rig", async () => {
    saveRig(defaultRig());
    await ask("Smoke on the Water", null);
    expect(isRigChanged()).toBe(false);
    saveCurrent();
    expect(listSaved()[0].rigKey).toBeTruthy();
    saveRig(addPedal(defaultRig(), "boss-sd-1"));
    expect(isRigChanged()).toBe(true);
  });

  it("offers matching ToneDB pages from the lazy index and says it is checking them", async () => {
    let seen: { checking: boolean; body: { tools?: unknown[]; messages: { content: string }[] } } | null = null;
    fetchMock.mockImplementation(async (_u: string, init: RequestInit) => {
      seen = { checking: toneSession.checkingToneDb, body: JSON.parse(String(init.body)) };
      return respond();
    });
    await ask("Smoke on the Water", "Riff");
    expect(seen!.checking).toBe(true);
    expect(seen!.body.tools).toHaveLength(1);
    expect(seen!.body.messages[0].content).toMatch(/tonedb\.co\/tones\/deep-purple\/smoke-on-the-water\/rhythm-guitar-/);
    expect(toneSession.checkingToneDb).toBe(false);
  });

  it("asks without ToneDB when nothing matches", async () => {
    let tools: unknown;
    fetchMock.mockImplementation(async (_u: string, init: RequestInit) => {
      tools = JSON.parse(String(init.body)).tools;
      return respond();
    });
    await ask("Utwór, którego na pewno nie ma w bazie", null);
    expect(tools).toBeUndefined();
  });
});
