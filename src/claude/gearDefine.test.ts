import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { saveSettings } from "../settings/settings";
import { memoryStorage } from "../test/memoryStorage";
import { defineDevice, normalizeDef, UnknownDeviceError } from "./gearDefine";
import { AppError } from "./errors";
import { monthSpendUsd } from "./usage";

const knob = (id: string, extra: object = {}) => ({ id, label: id.toUpperCase(), kind: "knob", min: 0, max: 10, step: 0.5, options: [], ...extra });
const raw = (controls: unknown[], extra: object = {}) => ({
  brand: "Zoom",
  model: "G1 Four",
  category: "Multiefekt",
  controls,
  look: { color: "#223344" },
  ...extra,
});

describe("normalizeDef", () => {
  it("builds an unverified custom device with a drawable look", () => {
    const def = normalizeDef(raw([knob("gain")]), "pedal");
    expect(def.id).toMatch(/^custom-zoom-g1-four-[a-z0-9]{4}$/);
    expect(def).toMatchObject({
      kind: "pedal",
      brand: "Zoom",
      model: "G1 Four",
      category: "Multiefekt",
      verified: false,
      look: { color: "#223344", style: "compact-pedal" },
      controls: [{ id: "gain", label: "GAIN", kind: "knob", min: 0, max: 10, step: 0.5 }],
    });
    expect(normalizeDef(raw([knob("gain")]), "amp").look.style).toBe("amp");
    expect(normalizeDef(raw([knob("tone")]), "guitar").look.style).toBe("guitar");
  });

  it("never trusts a verified flag or a broken colour", () => {
    const def = normalizeDef(raw([knob("a")], { verified: true, look: { color: "red; }" } }), "pedal");
    expect(def.verified).toBe(false);
    expect(def.look.color).toMatch(/^#[0-9a-f]{6}$/i);
  });

  it("drops controls without id or label, unknown kinds and duplicates", () => {
    const def = normalizeDef(
      raw([
        knob("gain"),
        { ...knob("x"), label: "  " },
        { ...knob("y"), id: "" },
        { ...knob("z"), kind: "slider" },
        knob("gain"),
        null,
      ]),
      "pedal",
    );
    expect(def.controls.map((c) => c.id)).toEqual(["gain"]);
  });

  it.each([
    ["empty range", { min: 5, max: 5 }],
    ["reversed range", { min: 10, max: 0 }],
    ["missing numbers", { min: undefined, max: "10" }],
    ["zero step", { step: 0 }],
    ["step wider than the range", { step: 50 }],
  ])("replaces a knob with %s by 0–10 step 0.5", (_name, extra) => {
    expect(normalizeDef(raw([knob("a", extra)]), "pedal").controls[0]).toMatchObject({ min: 0, max: 10, step: 0.5 });
  });

  it("keeps switches with at least two distinct options", () => {
    const sw = (id: string, options: unknown[]) => ({ id, label: id, kind: "switch", options });
    const def = normalizeDef(raw([sw("mode", ["A", "B", "A", ""]), sw("one", ["A"]), sw("none", [])]), "pedal");
    expect(def.controls).toEqual([{ id: "mode", label: "mode", kind: "switch", options: ["A", "B"] }]);
  });

  it("keeps at most 12 controls", () => {
    const many = Array.from({ length: 20 }, (_, i) => knob(`k${i}`));
    expect(normalizeDef(raw(many), "amp").controls).toHaveLength(12);
  });

  it.each([
    ["junk", "abc"],
    ["no usable controls", raw([])],
    ["no name", raw([knob("a")], { brand: "", model: " " })],
  ])("rejects %s as an unknown device", (_name, value) => {
    expect(() => normalizeDef(value, "pedal")).toThrow(UnknownDeviceError);
  });
});

describe("defineDevice", () => {
  let sent: Record<string, any>[];
  let n = 0;

  function reply(text: string, stop_reason = "end_turn") {
    vi.stubGlobal("fetch", async (_url: unknown, init: RequestInit) => {
      sent.push(JSON.parse(init.body as string));
      return new Response(
        JSON.stringify({
          id: "msg_1",
          type: "message",
          role: "assistant",
          model: "claude-sonnet-5-5",
          content: [{ type: "text", text }],
          stop_reason,
          usage: { input_tokens: 1000, output_tokens: 100 },
        }),
        { headers: { "content-type": "application/json" } },
      );
    });
  }

  beforeEach(() => {
    sent = [];
    vi.stubGlobal("localStorage", memoryStorage());
    saveSettings({ apiKey: `sk-test-${n++}`, chatEnabled: true }); // new key = new SDK client
  });
  afterEach(() => vi.unstubAllGlobals());

  it("asks for structured controls and records the spend", async () => {
    reply(JSON.stringify({ known: true, ...raw([knob("gain")]) }));
    const def = await defineDevice("Zoom G1 Four", "pedal");
    expect(def.brand).toBe("Zoom");
    expect(sent[0]).toMatchObject({ model: "claude-sonnet-5-5", fallbacks: "default", output_config: { effort: "medium" } });
    expect(sent[0].output_config.format.type).toBe("json_schema");
    expect(sent[0].messages[0].content).toContain("Zoom G1 Four");
    expect(monthSpendUsd()).toBeGreaterThan(0);
  });

  it("sends names up to 100 characters, the field's limit", async () => {
    reply(JSON.stringify({ known: true, ...raw([knob("gain")]) }));
    await defineDevice("x".repeat(120), "pedal");
    expect(sent[0].messages[0].content).toContain(`Nazwa: ${"x".repeat(100)}`);
    expect(sent[0].messages[0].content).not.toContain("x".repeat(101));
  });

  it("reports an unknown model", async () => {
    reply(JSON.stringify({ known: false, ...raw([]) }));
    await expect(defineDevice("asdfgh", "pedal")).rejects.toThrow(UnknownDeviceError);
  });

  it("reports a refusal, still counting the tokens", async () => {
    reply("Nie mogę", "refusal");
    await expect(defineDevice("x", "amp")).rejects.toMatchObject({ kind: "refusal" });
    expect(monthSpendUsd()).toBeGreaterThan(0);
  });

  it("turns a truncated answer into an ordinary error", async () => {
    reply('{"known": true, "bra', "max_tokens");
    await expect(defineDevice("x", "amp")).rejects.toThrow(AppError);
  });

  it("does not call the API without a key", async () => {
    saveSettings({ apiKey: null, chatEnabled: true });
    reply("{}");
    await expect(defineDevice("x", "amp")).rejects.toMatchObject({ kind: "no_key" });
    expect(sent).toEqual([]);
  });
});
