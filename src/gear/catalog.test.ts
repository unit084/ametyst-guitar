import { describe, expect, it } from "vitest";
import { CATALOG, findDef, searchDefs, type DeviceDef } from "./catalog";

const custom: DeviceDef = {
  id: "custom-test-abcd",
  kind: "pedal",
  brand: "Zoom",
  model: "Testowy",
  controls: [{ id: "level", label: "Level", kind: "knob", min: 0, max: 10, step: 0.5 }],
  verified: false,
  look: { color: "#444444", style: "generic" },
};

describe("CATALOG", () => {
  it("has unique ids", () => {
    const ids = CATALOG.map((d) => d.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it.each(CATALOG.map((d) => [d.id, d] as const))("%s has well-formed controls", (_id, def) => {
    expect(def.controls.length).toBeGreaterThanOrEqual(1);
    const ids = def.controls.map((c) => c.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const c of def.controls) {
      expect(c.label).not.toBe("");
      if (c.kind === "knob") {
        expect(c.min).toBeLessThan(c.max);
        expect(c.step).toBeGreaterThan(0);
      } else {
        expect(c.options.length).toBeGreaterThanOrEqual(2);
      }
    }
  });

  it("contains the son's gear as verified", () => {
    for (const id of ["harley-benton-hb-20r", "boss-ds-2", "boss-ch-1"]) {
      expect(CATALOG.find((d) => d.id === id)?.verified).toBe(true);
    }
  });

  it("gives every guitar a pickup switch plus volume and tone knobs", () => {
    const guitars = CATALOG.filter((d) => d.kind === "guitar");
    expect(guitars.map((g) => g.id)).toContain("generic-electric");
    for (const g of guitars) {
      expect(g.controls.find((c) => c.id === "pickup")?.kind).toBe("switch");
      expect(g.controls.find((c) => c.id === "volume")?.kind).toBe("knob");
      expect(g.controls.find((c) => c.id === "tone")?.kind).toBe("knob");
    }
  });
});

describe("findDef", () => {
  it("finds catalog and custom devices, undefined otherwise", () => {
    expect(findDef("boss-ds-2", [])?.model).toBe("DS-2 Turbo Distortion");
    expect(findDef(custom.id, [custom])).toBe(custom);
    expect(findDef("nope", [custom])).toBeUndefined();
  });
});

describe("searchDefs", () => {
  it("filters by kind and matches brand, model and category without case or dashes", () => {
    expect(searchDefs("ds2", "pedal", []).map((d) => d.id)).toEqual(["boss-ds-2"]);
    expect(searchDefs("CHORUS", "pedal", []).map((d) => d.id)).toContain("boss-ch-1");
    expect(searchDefs("orange crush", "amp", []).map((d) => d.id)).toEqual(["orange-crush-20rt"]);
    expect(searchDefs("boss", "amp", []).every((d) => d.kind === "amp")).toBe(true);
  });

  it("returns everything of a kind for an empty query, custom included", () => {
    const all = searchDefs("  ", "pedal", [custom]);
    expect(all).toContain(custom);
    expect(all.every((d) => d.kind === "pedal")).toBe(true);
    expect(all.length).toBe(CATALOG.filter((d) => d.kind === "pedal").length + 1);
  });
});
