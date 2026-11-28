import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { findDef, type DeviceDef } from "./catalog";
import {
  addPedal,
  defaultRig,
  loadRig,
  movePedal,
  removePedal,
  rigSummary,
  saveRig,
  togglePedal,
  type Rig,
} from "./rig";

const ids = (r: Rig) => r.pedals.map((p) => p.deviceId);

function frozen(): Rig {
  const r = defaultRig();
  r.pedals.forEach(Object.freeze);
  Object.freeze(r.pedals);
  return Object.freeze(r);
}

describe("defaultRig", () => {
  it("is the son's setup: HB-20R, DS-2 then CH-1, generic electric", () => {
    const r = defaultRig();
    expect(r.ampId).toBe("harley-benton-hb-20r");
    expect(r.guitarId).toBe("generic-electric");
    expect(ids(r)).toEqual(["boss-ds-2", "boss-ch-1"]);
    expect(r.pedals.every((p) => p.enabled)).toBe(true);
    expect(r.custom).toEqual([]);
  });
});

describe("pedal operations", () => {
  it("addPedal appends or inserts without mutating", () => {
    const r = frozen();
    expect(ids(addPedal(r, "boss-sd-1"))).toEqual(["boss-ds-2", "boss-ch-1", "boss-sd-1"]);
    expect(ids(addPedal(r, "boss-sd-1", 0))).toEqual(["boss-sd-1", "boss-ds-2", "boss-ch-1"]);
    expect(ids(addPedal(r, "boss-sd-1", 2))).toEqual(["boss-ds-2", "boss-ch-1", "boss-sd-1"]);
    expect(ids(r)).toEqual(["boss-ds-2", "boss-ch-1"]);
  });

  it("addPedal ignores an out-of-range index and a pedal already in the chain", () => {
    const r = frozen();
    expect(addPedal(r, "boss-sd-1", -1)).toBe(r);
    expect(addPedal(r, "boss-sd-1", 3)).toBe(r);
    expect(addPedal(r, "boss-ds-2")).toBe(r);
  });

  it("removePedal removes by index; out of range changes nothing", () => {
    const r = frozen();
    expect(ids(removePedal(r, 0))).toEqual(["boss-ch-1"]);
    expect(removePedal(r, -1)).toBe(r);
    expect(removePedal(r, 2)).toBe(r);
  });

  it("movePedal reorders; out of range changes nothing", () => {
    const r = frozen();
    expect(ids(movePedal(r, 0, 1))).toEqual(["boss-ch-1", "boss-ds-2"]);
    expect(ids(movePedal(r, 1, 0))).toEqual(["boss-ch-1", "boss-ds-2"]);
    expect(movePedal(r, 0, 2)).toBe(r);
    expect(movePedal(r, -1, 0)).toBe(r);
    expect(movePedal(r, 1, 1)).toBe(r);
  });

  it("togglePedal flips enabled; out of range changes nothing", () => {
    const r = frozen();
    expect(togglePedal(r, 1).pedals.map((p) => p.enabled)).toEqual([true, false]);
    expect(togglePedal(togglePedal(r, 1), 1).pedals[1].enabled).toBe(true);
    expect(togglePedal(r, 5)).toBe(r);
  });
});

describe("persistence", () => {
  let data: Map<string, string>;

  beforeEach(() => {
    data = new Map();
    vi.stubGlobal("localStorage", {
      getItem: (k: string) => data.get(k) ?? null,
      setItem: (k: string, v: string) => void data.set(k, v),
      removeItem: (k: string) => void data.delete(k),
    });
  });

  afterEach(() => vi.unstubAllGlobals());

  it("returns the default rig when nothing is stored", () => {
    expect(loadRig()).toEqual(defaultRig());
  });

  it("round-trips under gitara:v1:rig", () => {
    const r = togglePedal(addPedal(defaultRig(), "boss-sd-1"), 0);
    saveRig(r);
    expect(data.has("gitara:v1:rig")).toBe(true);
    expect(loadRig()).toEqual(r);
  });

  it.each([
    ["broken JSON", "{nie-json"],
    ["wrong shape", JSON.stringify({ pedals: "x" })],
    ["bad chain item", JSON.stringify({ ...defaultRig(), pedals: [null] })],
    ["same pedal twice", JSON.stringify({ ...defaultRig(), pedals: [defaultRig().pedals[0], defaultRig().pedals[0]] })],
    ["bad custom device", JSON.stringify({ ...defaultRig(), custom: [{ id: "x" }] })],
    [
      "bad custom control",
      JSON.stringify({
        ...defaultRig(),
        custom: [{ ...findDef("boss-ds-2", [])!, controls: [{ id: "a", label: "A", kind: "switch" }] }],
      }),
    ],
  ])("falls back to the default rig on %s", (_name, raw) => {
    data.set("gitara:v1:rig", raw);
    expect(loadRig()).toEqual(defaultRig());
  });
});

describe("rigSummary", () => {
  it("lists devices with ids, control ids, control names and ranges", () => {
    const text = rigSummary(defaultRig());
    for (const id of ["generic-electric", "boss-ds-2", "boss-ch-1", "harley-benton-hb-20r"]) {
      expect(text).toContain(id);
    }
    for (const c of findDef("boss-ds-2", [])!.controls) {
      expect(text).toContain(c.label);
      expect(text).toContain(c.id);
    }
    expect(text).toContain("0–10");
    expect(text).toContain('"I" | "II"');
  });

  it("keeps chain order and marks disabled and unverified devices", () => {
    const custom: DeviceDef = {
      id: "custom-x-1234",
      kind: "pedal",
      brand: "Zoom",
      model: "X",
      controls: [{ id: "level", label: "Level", kind: "knob", min: 0, max: 10, step: 0.5 }],
      verified: false,
      look: { color: "#444444", style: "generic" },
    };
    const r = togglePedal(addPedal({ ...defaultRig(), custom: [custom] }, custom.id, 0), 1);
    const text = rigSummary(r);
    expect(text.indexOf(custom.id)).toBeLessThan(text.indexOf("boss-ds-2"));
    expect(text).toMatch(/custom-x-1234.*niezweryfikowane/);
    expect(text).toMatch(/boss-ds-2.*wyłączony/);
  });

  it("skips ids that no longer resolve to a device", () => {
    const text = rigSummary({ ...defaultRig(), pedals: [{ deviceId: "gone", enabled: true }] });
    expect(text).not.toContain("gone");
  });
});
