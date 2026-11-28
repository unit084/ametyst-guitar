import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ToneResult } from "../claude/toneSchema";
import { memoryStorage } from "../test/memoryStorage";
import { addPedal, defaultRig, removePedal, togglePedal } from "../gear/rig";
import { deleteSaved, listSaved, matchesRig, rigKey, saveTone } from "./saved";

beforeEach(() => vi.stubGlobal("localStorage", memoryStorage()));
afterEach(() => vi.unstubAllGlobals());

const tone = (song: string): ToneResult => ({
  status: "ok",
  candidates: [],
  song,
  artist: "A",
  part: "",
  originalRig: "",
  guitar: { pickup: "Mostek", volume: 10, tone: 10, note: "" },
  chain: [],
  accuracy: { overall: 70, breakdown: [], upgrades: [] },
  summary: "",
  playingTips: [],
});

describe("saved tones", () => {
  it("saves, lists newest first and deletes", () => {
    const a = saveTone(tone("A"));
    const b = saveTone(tone("B"));
    expect(listSaved().map((s) => s.result.song)).toEqual(["B", "A"]);
    expect(a.id).not.toBe(b.id);
    deleteSaved(a.id);
    expect(listSaved().map((s) => s.id)).toEqual([b.id]);
  });

  it("keeps at most 100, dropping the oldest", () => {
    for (let i = 0; i < 101; i++) saveTone(tone(`S${i}`));
    const all = listSaved();
    expect(all).toHaveLength(100);
    expect(all.some((s) => s.result.song === "S0")).toBe(false);
    expect(all[0].result.song).toBe("S100");
  });

  it("ignores corrupted storage", () => {
    localStorage.setItem("gitara:v1:tones", "{nie-json");
    expect(listSaved()).toEqual([]);
    localStorage.setItem("gitara:v1:tones", JSON.stringify([{ id: 1 }, "x"]));
    expect(listSaved()).toEqual([]);
  });
});

describe("rig fingerprint", () => {
  const rig = defaultRig();
  const withChain = (ids: string[]): ToneResult => ({
    ...tone("X"),
    chain: ids.map((deviceId) => ({ deviceId, enabled: true, settings: {}, note: "" })),
  });

  it("changes with the devices or their order, not with on/off", () => {
    expect(rigKey(togglePedal(rig, 0))).toBe(rigKey(rig));
    expect(rigKey(removePedal(rig, 1))).not.toBe(rigKey(rig));
    expect(rigKey(addPedal(rig, "boss-sd-1"))).not.toBe(rigKey(rig));
    expect(rigKey({ ...rig, guitarId: "generic-hh" })).not.toBe(rigKey(rig));
  });

  it("stores the fingerprint with a saved tone and compares it", () => {
    const s = saveTone(tone("A"), rig);
    expect(matchesRig(s, rig)).toBe(true);
    expect(matchesRig(s, addPedal(rig, "boss-sd-1"))).toBe(false);
  });

  it("falls back to the chain for tones saved before fingerprints", () => {
    const old = { id: "x", savedAt: "2026-11-28T10:00:00.000Z", result: withChain(["boss-ds-2", "boss-ch-1", "harley-benton-hb-20r"]) };
    expect(matchesRig(old, rig)).toBe(true);
    expect(matchesRig(old, removePedal(rig, 1))).toBe(false);
  });
});
