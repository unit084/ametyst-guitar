import { describe, expect, it } from "vitest";
import type { DeviceDef, DeviceKind } from "./catalog";
import { addPedal, defaultRig, removeCustom, type Rig } from "./rig";

const custom = (id: string, kind: DeviceKind): DeviceDef => ({
  id,
  kind,
  brand: "X",
  model: id,
  controls: [{ id: "level", label: "Level", kind: "knob", min: 0, max: 10, step: 0.5 }],
  verified: false,
  look: { color: "#444444", style: "generic" },
});

const base = (): Rig =>
  addPedal(
    {
      ...defaultRig(),
      ampId: "custom-amp",
      guitarId: "custom-git",
      custom: [custom("custom-od", "pedal"), custom("custom-amp", "amp"), custom("custom-git", "guitar")],
    },
    "custom-od",
  );

describe("removeCustom", () => {
  it("drops the definition and takes the pedal out of the chain", () => {
    const r = removeCustom(base(), "custom-od");
    expect(r.custom.map((d) => d.id)).toEqual(["custom-amp", "custom-git"]);
    expect(r.pedals.map((p) => p.deviceId)).toEqual(["boss-ds-2", "boss-ch-1"]);
    expect(r.ampId).toBe("custom-amp");
  });

  it("falls back to the default amp or guitar when the removed one was in use", () => {
    expect(removeCustom(base(), "custom-amp").ampId).toBe("harley-benton-hb-20r");
    expect(removeCustom(base(), "custom-git").guitarId).toBe("generic-electric");
  });

  it("ignores catalog and unknown ids", () => {
    const r = base();
    expect(removeCustom(r, "boss-ds-2")).toBe(r);
    expect(removeCustom(r, "nope")).toBe(r);
  });
});
