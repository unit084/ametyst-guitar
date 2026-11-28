import { describe, expect, it } from "vitest";
import type { DeviceDef } from "./catalog";
import { addPedal, defaultRig, type Rig } from "./rig";
import { adviseOrder, applyOrder, classifyText, classOf, nextGearQuestion } from "./pedalOrder";

const custom = (id: string, category: string, model = "Pedał"): DeviceDef => ({
  id,
  kind: "pedal",
  brand: "Własny",
  model,
  category,
  controls: [{ id: "level", label: "Level", kind: "knob", min: 0, max: 10, step: 0.5 }],
  verified: false,
  look: { color: "#888", style: "compact-pedal" },
});

const rigWith = (ids: string[], extra: DeviceDef[] = []): Rig => ({
  ...defaultRig(),
  pedals: ids.map((deviceId) => ({ deviceId, enabled: true })),
  custom: extra,
});

describe("classifyText", () => {
  it("maps Polish and English names to a class", () => {
    for (const s of ["Overdrive", "przester", "OD", "Tube Screamer", "Blues Driver", "boost"]) expect(classifyText(s), s).toBe("overdrive");
    for (const s of ["Distortion", "dist", "Metal Zone"]) expect(classifyText(s), s).toBe("distortion");
    for (const s of ["Fuzz", "Big Muff"]) expect(classifyText(s), s).toBe("fuzz");
    for (const s of ["Wah", "kaczka", "envelope filter", "filtr"]) expect(classifyText(s), s).toBe("filter");
    for (const s of ["Kompresor", "compressor", "comp"]) expect(classifyText(s), s).toBe("compressor");
    for (const s of ["Octave", "oktawer", "pitch shifter", "harmonizer"]) expect(classifyText(s), s).toBe("pitch");
    for (const s of ["Chorus", "Phaser", "flanger", "tremolo", "vibrato", "modulacja"]) expect(classifyText(s), s).toBe("modulation");
    for (const s of ["Delay", "echo", "opóźnienie"]) expect(classifyText(s), s).toBe("delay");
    for (const s of ["Reverb", "pogłos"]) expect(classifyText(s), s).toBe("reverb");
    for (const s of ["Volume pedal", "głośność"]) expect(classifyText(s), s).toBe("volume");
    expect(classifyText("Looper")).toBe("looper");
    expect(classifyText("tuner")).toBe("tuner");
    expect(classifyText("stroik")).toBe("tuner");
  });

  it("does not match parts of words and leaves the unknown alone", () => {
    expect(classifyText("Odyssey")).toBe("unknown");
    expect(classifyText("Multi-efekt XYZ")).toBe("unknown");
    expect(classifyText("")).toBe("unknown");
  });

  it("reads the catalogue category", () => {
    const rig = defaultRig();
    expect(classOf("boss-ds-2", rig)).toBe("distortion");
    expect(classOf("boss-ch-1", rig)).toBe("modulation");
    expect(classOf("dunlop-cry-baby", rig)).toBe("filter");
    expect(classOf("ehx-big-muff-pi", rig)).toBe("fuzz");
  });
});

describe("adviseOrder", () => {
  it("says the son's DS-2 → CH-1 is fine", () => {
    const a = adviseOrder(defaultRig());
    expect(a.ok).toBe(true);
    expect(a.recommended.map((p) => p.deviceId)).toEqual(["boss-ds-2", "boss-ch-1"]);
    expect(a.okReason).toMatch(/chorus|modulac/i);
  });

  it("sorts by the classic chain", () => {
    const a = adviseOrder(rigWith(["boss-rv-6", "boss-ch-1", "boss-dd-8", "boss-ds-2", "ibanez-ts9", "dunlop-cry-baby"]));
    expect(a.ok).toBe(false);
    expect(a.recommended.map((p) => p.deviceId)).toEqual(["dunlop-cry-baby", "ibanez-ts9", "boss-ds-2", "boss-ch-1", "boss-dd-8", "boss-rv-6"]);
    for (const p of a.recommended) expect(p.reason.length).toBeGreaterThan(10);
  });

  it("keeps unknown devices in their slots and the order among equals", () => {
    const x = custom("custom-x", "Multi-efekt");
    const a = adviseOrder(rigWith(["boss-rv-6", "custom-x", "boss-ds-2", "boss-sd-1"], [x]));
    expect(a.recommended.map((p) => p.deviceId)).toEqual(["boss-sd-1", "custom-x", "boss-ds-2", "boss-rv-6"]);
    expect(a.recommended.find((p) => p.deviceId === "custom-x")!.cls).toBe("unknown");
    const twoOd = adviseOrder(rigWith(["ibanez-ts9", "boss-sd-1"]));
    expect(twoOd.recommended.map((p) => p.deviceId)).toEqual(["ibanez-ts9", "boss-sd-1"]);
    expect(twoOd.ok).toBe(true);
  });

  it("classifies own devices from their free-text category", () => {
    const od = custom("custom-od", "przester", "Klon");
    const a = adviseOrder(rigWith(["boss-ch-1", "custom-od"], [od]));
    expect(a.recommended.map((p) => p.deviceId)).toEqual(["custom-od", "boss-ch-1"]);
  });

  it("notes the known exceptions instead of forcing them", () => {
    const a = adviseOrder(rigWith(["dunlop-cry-baby", "ehx-big-muff-pi"]));
    expect(a.recommended.map((p) => p.deviceId)).toEqual(["dunlop-cry-baby", "ehx-big-muff-pi"]);
    expect(a.notes.join(" ")).toMatch(/fuzz.*przed.*wah|fuzz.*przed.*kaczk/i);
    const v = adviseOrder(rigWith(["boss-ds-2", "custom-vol"], [custom("custom-vol", "Volume pedal")]));
    expect(v.notes.join(" ")).toMatch(/głośno/i);
  });

  it("explains that the HB-20R has no effects loop when there is delay or reverb", () => {
    expect(adviseOrder(rigWith(["boss-ds-2", "boss-dd-8"])).notes.join(" ")).toMatch(/HB-20R nie ma pętli efektów/);
    expect(adviseOrder(defaultRig()).notes.join(" ")).not.toMatch(/pętli/);
  });
});

describe("applyOrder", () => {
  it("moves pedals into the given order, keeping on/off", () => {
    let rig = rigWith(["boss-rv-6", "boss-ds-2", "boss-ch-1"]);
    rig = { ...rig, pedals: rig.pedals.map((p) => (p.deviceId === "boss-ch-1" ? { ...p, enabled: false } : p)) };
    const next = applyOrder(rig, ["boss-ds-2", "boss-ch-1", "boss-rv-6"]);
    expect(next.pedals).toEqual([
      { deviceId: "boss-ds-2", enabled: true },
      { deviceId: "boss-ch-1", enabled: false },
      { deviceId: "boss-rv-6", enabled: true },
    ]);
    expect(rig.pedals[0].deviceId).toBe("boss-rv-6"); // not mutated
  });

  it("ignores an order that does not match the rig", () => {
    const rig = addPedal(defaultRig(), "boss-rv-6");
    expect(applyOrder(rig, ["boss-ds-2"])).toBe(rig);
  });
});

describe("nextGearQuestion", () => {
  it("spells out the whole chain for the Claude tab", () => {
    const q = nextGearQuestion(defaultRig());
    expect(q).toMatch(/^Mój łańcuch: .+ → Boss DS-2 Turbo Distortion → Boss CH-1 Super Chorus → Harley Benton HB-20R\. Co warto dokupić dalej/);
  });
});

describe("reasons fit the chain", () => {
  it("does not mention pedals that are not there", () => {
    const solo = adviseOrder(rigWith(["boss-ch-1", "boss-ds-2"]));
    expect(solo.recommended.find((p) => p.deviceId === "boss-ds-2")!.reason).not.toMatch(/overdriv/i);
    const both = adviseOrder(rigWith(["ibanez-ts9", "boss-ds-2"]));
    expect(both.recommended.find((p) => p.deviceId === "boss-ds-2")!.reason).toMatch(/overdriv/i);
    const lone = adviseOrder(rigWith(["boss-ch-1", "boss-dd-8"]));
    expect(lone.recommended.find((p) => p.deviceId === "boss-ch-1")!.reason).not.toMatch(/przester/i);
  });
});
