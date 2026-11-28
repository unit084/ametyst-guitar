import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { memoryStorage } from "../test/memoryStorage";
import {
  allTunings,
  deleteCustom,
  findTuning,
  isRisky,
  listCustom,
  loadHeadstock,
  newTuning,
  recentTunings,
  rememberTuning,
  saveCustom,
  saveHeadstock,
} from "./customTunings";
import { TUNINGS } from "./tunings";

let storage: Storage;
beforeEach(() => {
  storage = memoryStorage();
  vi.stubGlobal("localStorage", storage);
});
afterEach(() => vi.unstubAllGlobals());

const OPEN_D = [38, 45, 50, 54, 57, 62];

describe("newTuning", () => {
  it("makes a custom id from the name and trims it", () => {
    const t = newTuning("  Żółty Utwór!  ", OPEN_D);
    expect(t.id).toMatch(/^custom-zo-ty-utwor-[a-z0-9]{4}$/);
    expect(t.label).toBe("Żółty Utwór!");
    expect(t.strings).toEqual(OPEN_D);
    expect(t.strings).not.toBe(OPEN_D);
  });

  it("still gets an id when the name has no latin letters", () => {
    expect(newTuning("###", OPEN_D).id).toMatch(/^custom-stroj-[a-z0-9]{4}$/);
  });
});

describe("save, list, delete", () => {
  it("round-trips under gitara:v1:custom-tunings and updates in place", () => {
    const a = newTuning("A", OPEN_D);
    const b = newTuning("B", OPEN_D);
    expect(saveCustom(a)).toBe(true);
    expect(saveCustom(b)).toBe(true);
    expect(storage.getItem("gitara:v1:custom-tunings")).toBeTruthy();
    expect(saveCustom({ ...a, label: "A2" })).toBe(true);
    expect(listCustom().map((t) => t.label)).toEqual(["A2", "B"]);
    deleteCustom(a.id);
    expect(listCustom().map((t) => t.id)).toEqual([b.id]);
  });

  it.each([
    ["five notes", { strings: OPEN_D.slice(1) }],
    ["seven notes", { strings: [...OPEN_D, 64] }],
    ["a note below B1", { strings: [34, 45, 50, 54, 57, 62] }],
    ["a note above E5", { strings: [38, 45, 50, 54, 57, 77] }],
    ["a half step", { strings: [38.5, 45, 50, 54, 57, 62] }],
    ["an empty name", { label: "   " }],
    ["a name over 40 characters", { label: "x".repeat(41) }],
    ["a built-in id", { id: "standard" }],
  ])("refuses %s", (_name, patch) => {
    expect(saveCustom({ ...newTuning("ok", OPEN_D), ...patch })).toBe(false);
    expect(listCustom()).toEqual([]);
  });

  it("accepts the ends of the range", () => {
    expect(saveCustom(newTuning("skraj", [35, 45, 50, 55, 59, 76]))).toBe(true);
  });

  it("skips broken and duplicated entries instead of losing the rest", () => {
    const good = newTuning("dobry", OPEN_D);
    storage.setItem("gitara:v1:custom-tunings", JSON.stringify([null, good, { id: "custom-x", label: "x" }, good]));
    expect(listCustom()).toEqual([good]);
    storage.setItem("gitara:v1:custom-tunings", "{zepsute");
    expect(listCustom()).toEqual([]);
  });
});

describe("allTunings and findTuning", () => {
  it("lists built-in then own tunings", () => {
    const t = newTuning("moje", OPEN_D);
    saveCustom(t);
    expect(allTunings().map((x) => x.id)).toEqual([...TUNINGS.map((x) => x.id), t.id]);
    expect(findTuning(t.id)).toEqual(t);
    expect(findTuning("drop-d").label).toBe("Drop D");
  });

  it("falls back to standard for a deleted or unknown id", () => {
    const t = newTuning("moje", OPEN_D);
    saveCustom(t);
    deleteCustom(t.id);
    expect(findTuning(t.id).id).toBe("standard");
    expect(findTuning("nic").id).toBe("standard");
  });
});

describe("recent tunings", () => {
  it("keeps the last three used, newest first, without repeats", () => {
    expect(recentTunings()).toEqual([]);
    for (const id of ["standard", "drop-d", "eb", "drop-d", "open-g"]) rememberTuning(id);
    expect(recentTunings().map((t) => t.id)).toEqual(["open-g", "drop-d", "eb"]);
    expect(JSON.parse(storage.getItem("gitara:v1:tunings-recent")!)).toHaveLength(3);
  });

  it("drops deleted tunings", () => {
    const t = newTuning("moje", OPEN_D);
    saveCustom(t);
    rememberTuning("eb");
    rememberTuning(t.id);
    deleteCustom(t.id);
    expect(recentTunings().map((x) => x.id)).toEqual(["eb"]);
  });
});

describe("headstock choice", () => {
  it("defaults to six in line and remembers 3+3", () => {
    expect(loadHeadstock()).toBe("inline");
    saveHeadstock("split");
    expect(loadHeadstock()).toBe("split");
    expect(storage.getItem("gitara:v1:headstock")).toBe('"split"');
  });
});

describe("isRisky", () => {
  it("warns above standard + 3 semitones for that string", () => {
    expect(isRisky(0, 43)).toBe(false); // E2 + 3
    expect(isRisky(0, 44)).toBe(true);
    expect(isRisky(5, 67)).toBe(false);
    expect(isRisky(5, 68)).toBe(true);
    expect(isRisky(3, 40)).toBe(false); // slack is safe
  });
});
