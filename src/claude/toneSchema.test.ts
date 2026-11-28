import { describe, expect, it } from "vitest";
import { defaultRig } from "../gear/rig";
import { ToneResponseSchema, ToneValidationError, validateTone } from "./toneSchema";

const rig = defaultRig();
const AMP = "harley-benton-hb-20r";
const DS2 = "boss-ds-2";
const CH1 = "boss-ch-1";

/** A plausible model reply, overridden per test. */
function reply(over: Record<string, unknown> = {}) {
  return {
    status: "ok",
    candidates: [],
    song: "Smoke on the Water",
    artist: "Deep Purple",
    part: "Riff",
    originalRig: "Fender Stratocaster, Marshall Major (lampowy)",
    guitar: { pickup: "Mostek", volume: 10, tone: 8, note: "" },
    chain: [
      { deviceId: DS2, enabled: true, settings: [{ control: "dist", value: 4 }, { control: "level", value: 6 }], note: "" },
      { deviceId: CH1, enabled: false, settings: [], note: "" },
      { deviceId: AMP, enabled: true, settings: [{ control: "channel", value: "Clean" }], note: "" },
    ],
    accuracy: {
      overall: 72,
      breakdown: [{ area: "wzmacniacz", score: 60, why: "tranzystor vs lampa" }],
      upgrades: [{ gear: "Overdrive typu TS9", newScore: 80, why: "bliżej crunchu Marshalla" }],
    },
    summary: "Crunch zamiast ciężkiego przesteru.",
    playingTips: ["Kostką blisko mostka."],
    ...over,
  };
}

const chainItem = (r: ReturnType<typeof validateTone>, id: string) => r.chain.find((c) => c.deviceId === id)!;

describe("validateTone", () => {
  it("drops devices the rig does not have", () => {
    const r = validateTone(reply({ chain: [...reply().chain, { deviceId: "boss-ds-1", enabled: true, settings: [], note: "" }] }), rig);
    expect(r.chain.map((c) => c.deviceId)).not.toContain("boss-ds-1");
  });

  it("clamps knobs and drops unknown controls (record form)", () => {
    const r = validateTone(reply({ chain: [{ deviceId: DS2, enabled: true, settings: { dist: 14, foo: 3 }, note: "" }] }), rig);
    expect(chainItem(r, DS2).settings).toEqual({ dist: 10 });
  });

  it("rounds knobs to the control step", () => {
    const r = validateTone(reply({ chain: [{ deviceId: DS2, enabled: true, settings: [{ control: "dist", value: 6.3 }], note: "" }] }), rig);
    expect(chainItem(r, DS2).settings.dist).toBe(6.5);
  });

  it("drops switch values outside the options and accepts case-insensitive matches", () => {
    const bad = validateTone(reply({ chain: [{ deviceId: DS2, enabled: true, settings: [{ control: "turbo", value: "III" }], note: "" }] }), rig);
    expect(chainItem(bad, DS2).settings).toEqual({});
    const ok = validateTone(reply({ chain: [{ deviceId: AMP, enabled: true, settings: [{ control: "channel", value: "overdrive" }], note: "" }] }), rig);
    expect(chainItem(ok, AMP).settings.channel).toBe("Overdrive");
  });

  it("rounds and clamps scores to whole percent", () => {
    expect(validateTone(reply({ accuracy: { ...reply().accuracy, overall: 87.6 } }), rig).accuracy.overall).toBe(88);
    expect(validateTone(reply({ accuracy: { ...reply().accuracy, overall: 140 } }), rig).accuracy.overall).toBe(100);
  });

  it("raises upgrade scores below the overall score", () => {
    const r = validateTone(reply({ accuracy: { ...reply().accuracy, overall: 75, upgrades: [{ gear: "x", newScore: 60, why: "" }] } }), rig);
    expect(r.accuracy.upgrades[0].newScore).toBe(75);
  });

  it("adds rig devices the reply left out, switched off", () => {
    const r = validateTone(reply({ chain: [reply().chain[0], reply().chain[2]] }), rig);
    expect(chainItem(r, CH1)).toEqual({ deviceId: CH1, enabled: false, settings: {}, note: "" });
    expect(r.chain.map((c) => c.deviceId)).toEqual([DS2, CH1, AMP]); // rig order
  });

  it("keeps the amp enabled", () => {
    const r = validateTone(reply({ chain: [{ deviceId: AMP, enabled: false, settings: [], note: "" }] }), rig);
    expect(chainItem(r, AMP).enabled).toBe(true);
  });

  it("falls back to the first pickup option for an unknown pickup", () => {
    const r = validateTone(reply({ guitar: { pickup: "Humbucker", volume: 12, tone: -1, note: "" } }), rig);
    expect(r.guitar).toMatchObject({ pickup: "Mostek", volume: 10, tone: 0 });
  });

  it("accepts ambiguous replies with candidates and empty fields", () => {
    const r = validateTone(
      {
        status: "ambiguous",
        candidates: [
          { song: "Smoke on the Water", artist: "Deep Purple" },
          { song: "Smoke", artist: "Ben Folds Five" },
        ],
        song: "",
        artist: "",
        part: "",
        originalRig: "",
        chain: [],
        summary: "",
        playingTips: [],
      },
      rig,
    );
    expect(r.status).toBe("ambiguous");
    expect(r.candidates).toHaveLength(2);
    expect(r.chain).toEqual([]);
  });

  it("drops duplicate areas and candidates (they key UI lists)", () => {
    const r = validateTone(
      reply({
        accuracy: {
          overall: 70,
          breakdown: [
            { area: "wzmacniacz", score: 60, why: "a" },
            { area: "wzmacniacz", score: 10, why: "b" },
            { area: "gitara", score: 80, why: "c" },
          ],
          upgrades: [],
        },
      }),
      rig,
    );
    expect(r.accuracy.breakdown.map((b) => [b.area, b.score])).toEqual([["wzmacniacz", 60], ["gitara", 80]]);
    const amb = validateTone(
      { status: "ambiguous", candidates: [{ song: "Smoke", artist: "X" }, { song: "smoke ", artist: "x" }, { song: "Smoke", artist: "Y" }] },
      rig,
    );
    expect(amb.candidates).toEqual([{ song: "Smoke", artist: "X" }, { song: "Smoke", artist: "Y" }]);
  });

  it("rejects garbage", () => {
    expect(() => validateTone("abc", rig)).toThrow(ToneValidationError);
    expect(() => validateTone({ status: "maybe" }, rig)).toThrow(ToneValidationError);
    expect(() => validateTone(null, rig)).toThrow(ToneValidationError);
  });

  it("validates a full reply that matches the wire schema", () => {
    expect(ToneResponseSchema.safeParse(reply()).success).toBe(true);
    const r = validateTone(reply(), rig);
    expect(r.status).toBe("ok");
    expect(chainItem(r, DS2).settings).toEqual({ dist: 4, level: 6 });
  });
});
