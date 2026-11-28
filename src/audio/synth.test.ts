import { afterEach, describe, expect, it, vi } from "vitest";
import { midiToFreq } from "./notes";
import { detectPitch } from "./pitch";
import { getAudio, renderPluck } from "./synth";

const SR = 48000;

describe("renderPluck (Karplus-Strong)", () => {
  // Open strings plus a high fretted note: an ear learner will tune to these.
  it.each([40, 45, 50, 55, 59, 64, 76])("sounds midi %i within 3 cents", (midi) => {
    const buf = renderPluck(midiToFreq(midi), SR, 1);
    const found = detectPitch(buf.slice(4800, 4800 + 4096), SR);
    expect(found).not.toBeNull();
    expect(Math.abs(1200 * Math.log2(found!.freq / midiToFreq(midi)))).toBeLessThan(3);
  });

  it("decays and never clips", () => {
    const buf = renderPluck(110, SR, 2);
    expect(buf.length).toBe(SR * 2);
    const rms = (from: number) => Math.hypot(...buf.slice(from, from + 4800)) / Math.sqrt(4800);
    expect(rms(SR * 2 - 4800)).toBeLessThan(rms(0) / 2);
    expect(buf.every((v) => Math.abs(v) <= 1)).toBe(true);
    expect(Math.abs(buf[buf.length - 1])).toBeLessThan(0.001);
  });
});

describe("getAudio", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("creates one shared context and resumes it when not running", () => {
    let made = 0;
    const resume = vi.fn(() => Promise.resolve());
    vi.stubGlobal(
      "AudioContext",
      class {
        state = "suspended";
        resume = resume;
        constructor() {
          made++;
        }
      },
    );
    expect(getAudio()).toBe(getAudio());
    expect(made).toBe(1);
    expect(resume).toHaveBeenCalledTimes(2);
  });
});

describe("pluck", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("returns a function that silences that note", async () => {
    vi.resetModules();
    const source = { buffer: null, connect: vi.fn((n: unknown) => n), start: vi.fn(), stop: vi.fn() };
    const gain = { gain: { value: 0, setTargetAtTime: vi.fn() }, connect: vi.fn() };
    vi.stubGlobal(
      "AudioContext",
      class {
        state = "running";
        sampleRate = 8000;
        currentTime = 5;
        destination = {};
        resume = async () => {};
        createBuffer = () => ({ copyToChannel: vi.fn() });
        createBufferSource = () => source;
        createGain = () => gain;
      },
    );
    const { pluck } = await import("./synth");
    const stop = pluck(45);
    expect(source.start).toHaveBeenCalled();
    expect(source.stop).not.toHaveBeenCalled();
    stop();
    expect(gain.gain.setTargetAtTime).toHaveBeenCalledWith(0, 5, expect.any(Number));
    expect(source.stop).toHaveBeenCalled();
    expect(() => stop()).not.toThrow();
  });
});
