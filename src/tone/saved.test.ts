import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ToneResult } from "../claude/toneSchema";
import { memoryStorage } from "../test/memoryStorage";
import { deleteSaved, listSaved, saveTone } from "./saved";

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
