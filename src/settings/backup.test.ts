import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { validateTone, type ToneResult } from "../claude/toneSchema";
import { listCustom, loadHeadstock, newTuning, saveCustom, saveHeadstock } from "../audio/customTunings";
import { addPedal, defaultRig, loadRig, saveRig } from "../gear/rig";
import { memoryStorage } from "../test/memoryStorage";
import { listSaved, saveTone } from "../tone/saved";
import { exportBackup, importBackup, readBackup } from "./backup";
import { loadSettings, saveSettings } from "./settings";

const tone = (song: string): ToneResult =>
  validateTone(
    {
      status: "ok",
      candidates: [],
      song,
      artist: "A",
      part: "riff",
      originalRig: "x",
      guitar: { pickup: "Mostek", volume: 10, tone: 7, note: "" },
      chain: [{ deviceId: "boss-ds-2", enabled: true, settings: [{ control: "dist", value: 7 }], note: "" }],
      accuracy: { overall: 70, breakdown: [{ area: "przester", score: 60, why: "y" }], upgrades: [] },
      summary: "s",
      playingTips: ["t"],
    },
    defaultRig(),
  );

let storage: Storage;
beforeEach(() => {
  storage = memoryStorage();
  vi.stubGlobal("localStorage", storage);
});
afterEach(() => vi.unstubAllGlobals());

function seed() {
  saveRig(addPedal(defaultRig(), "boss-sd-1"));
  saveTone(tone("Pierwsza"));
  saveTone(tone("Druga"));
  saveSettings({ apiKey: "sk-ant-secret-123", chatEnabled: false });
}

const snapshot = () => JSON.stringify([loadRig(), listSaved(), loadSettings()]);

describe("exportBackup", () => {
  it("carries rig, tones, own tunings and headstock — never settings", () => {
    seed();
    expect(Object.keys(JSON.parse(exportBackup())).sort()).toEqual(["headstock", "rig", "tones", "tunings", "version"]);
  });

  it("never contains the API key", () => {
    seed();
    const text = exportBackup();
    expect(text).not.toContain("sk-ant-secret-123");
    expect(text).not.toContain("apiKey");
    expect(text).not.toContain("chatEnabled");
  });
});

describe("importBackup", () => {
  it("restores rig and tones, leaving this phone's key and chat switch alone", () => {
    seed();
    const text = exportBackup();
    const before = [loadRig(), listSaved()];
    storage.clear();
    saveSettings({ apiKey: "sk-ant-other", chatEnabled: true });

    expect(importBackup(text)).toEqual({ ok: true });
    expect([loadRig(), listSaved()]).toEqual(before);
    expect(loadSettings()).toEqual({ apiKey: "sk-ant-other", chatEnabled: true });
  });

  // Older files carry `settings`; a hand-edited one could carry a key too.
  it.each([true, false])("ignores settings in the file (chatEnabled %s)", (chatEnabled) => {
    seed();
    const data = JSON.parse(exportBackup());
    data.settings = { chatEnabled, apiKey: "sk-evil" };
    saveSettings({ apiKey: "sk-ant-secret-123", chatEnabled: !chatEnabled });

    expect(importBackup(JSON.stringify(data))).toEqual({ ok: true });
    expect(loadSettings()).toEqual({ apiKey: "sk-ant-secret-123", chatEnabled: !chatEnabled });
  });

  const good = () => {
    seed();
    return JSON.parse(exportBackup());
  };

  it.each([
    ["broken JSON", () => "{nie"],
    ["not an object", () => "[1]"],
    ["wrong version", () => JSON.stringify({ ...good(), version: 2 })],
    ["bad rig", () => JSON.stringify({ ...good(), rig: { pedals: 1 } })],
    ["tones not a list", () => JSON.stringify({ ...good(), tones: {} })],
    ["half a tone", () => JSON.stringify({ ...good(), tones: [{ id: "a", savedAt: "b", result: { song: "x" } }] })],
  ])("rejects %s and leaves the data alone", (_name, make) => {
    seed();
    const text = make();
    const before = snapshot();
    const result = importBackup(text);
    expect(result.ok).toBe(false);
    expect(result.ok === false && result.reason).toBeTruthy();
    expect(snapshot()).toBe(before);
  });

  const custom = (controls: object[]) => ({
    id: "custom-a-1111",
    kind: "pedal",
    brand: "A",
    model: "B",
    controls,
    verified: false,
    look: { color: "#444444", style: "compact-pedal" },
  });
  const level = { id: "level", label: "Level", kind: "knob", min: 0, max: 10, step: 0.5 };
  const withCustom = (devices: object[]) => {
    const data = good();
    data.rig.custom = devices;
    return JSON.stringify(data);
  };

  it("accepts a well-formed custom device", () => {
    expect(importBackup(withCustom([custom([level])]))).toEqual({ ok: true });
  });

  it.each([
    ["two tones with one id", () => { const d = good(); d.tones[1].id = d.tones[0].id; return JSON.stringify(d); }],
    ["two custom devices with one id", () => withCustom([custom([level]), custom([level])])],
    ["two controls with one id", () => withCustom([custom([level, level])])],
    ["a zero step", () => withCustom([custom([{ ...level, step: 0 }])])],
    ["a negative step", () => withCustom([custom([{ ...level, step: -1 }])])],
    ["an empty knob range", () => withCustom([custom([{ ...level, max: 0 }])])],
  ])("rejects %s and leaves the data alone", (_name, make) => {
    seed();
    const text = make();
    const before = snapshot();
    const result = importBackup(text);
    expect(result.ok === false && result.reason).toMatch(/uszkodzony/);
    expect(snapshot()).toBe(before);
  });

  it("puts the old data back when the phone refuses a write", () => {
    seed();
    const text = exportBackup();
    storage.clear();
    saveTone(tone("Stara"));
    const before = snapshot();
    const real = storage.setItem;
    storage.setItem = (k, v) => {
      if (k.endsWith("tones") && v.includes("Druga")) throw new DOMException("full", "QuotaExceededError");
      real(k, v);
    };
    expect(importBackup(text).ok).toBe(false);
    expect(snapshot()).toBe(before);
  });
});

describe("own tunings in backups", () => {
  const strings = [38, 45, 50, 54, 57, 62];

  function seedTunings() {
    seed();
    saveCustom(newTuning("Utwór", strings));
    saveHeadstock("split");
  }

  it("restores them", () => {
    seedTunings();
    const text = exportBackup();
    const mine = listCustom();
    storage.clear();
    expect(importBackup(text)).toEqual({ ok: true });
    expect(listCustom()).toEqual(mine);
    expect(loadHeadstock()).toBe("split");
  });

  it("leaves them alone when an older file has no such fields", () => {
    seedTunings();
    const data = JSON.parse(exportBackup());
    delete data.tunings;
    delete data.headstock;
    const mine = listCustom();
    expect(importBackup(JSON.stringify(data))).toEqual({ ok: true });
    expect(listCustom()).toEqual(mine);
    expect(loadHeadstock()).toBe("split");
  });

  it.each([
    ["a repeated id", (d: any) => d.tunings.push(d.tunings[0])],
    ["a note out of range", (d: any) => (d.tunings[0].strings[0] = 20)],
    ["tunings that are not a list", (d: any) => (d.tunings = {})],
    ["an unknown headstock", (d: any) => (d.headstock = "12")],
  ])("rejects %s and leaves the data alone", (_name, break_) => {
    seedTunings();
    const data = JSON.parse(exportBackup());
    break_(data);
    const before = JSON.stringify([listCustom(), loadHeadstock(), loadRig(), listSaved()]);
    expect(importBackup(JSON.stringify(data)).ok).toBe(false);
    expect(JSON.stringify([listCustom(), loadHeadstock(), loadRig(), listSaved()])).toBe(before);
  });
});

describe("readBackup", () => {
  it("describes a file without writing anything", () => {
    seed();
    const text = exportBackup();
    storage.clear();
    const read = readBackup(text);
    expect(read.ok && read.data.tones.length).toBe(2);
    expect(listSaved()).toEqual([]);
  });
});

describe("ToneDB source in backups", () => {
  beforeEach(() => vi.stubGlobal("localStorage", memoryStorage()));
  afterEach(() => vi.unstubAllGlobals());

  it("keeps a tone's ToneDB source through export and import, and old tones without one", () => {
    const url = "https://tonedb.co/tones/deep-purple/smoke-on-the-water/rhythm-guitar-5065";
    saveTone({ ...tone("With source"), source: { name: "ToneDB", url, aiGenerated: true } });
    const { source: _none, ...legacy } = tone("Old, no source"); // saved before Task 21
    saveTone(legacy);
    const file = exportBackup();
    localStorage.clear();
    expect(importBackup(file)).toEqual({ ok: true });
    const byName = Object.fromEntries(listSaved().map((s) => [s.result.song, s.result]));
    expect(byName["With source"].source).toEqual({ name: "ToneDB", url, aiGenerated: true });
    expect(byName["Old, no source"].source).toBeUndefined();
  });
});
