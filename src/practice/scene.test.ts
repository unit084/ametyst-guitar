import { describe, expect, it } from "vitest";
import { axisToFreq, createFft, findTrigger, freqToAxis, makeBands, readBands, SCENE_MAX_HZ, SCENE_MIN_HZ } from "./scene";

const SR = 48000;
const N = 4096;

const wave = (fn: (t: number) => number) => Float32Array.from({ length: N }, (_, i) => fn(i / SR));
const sine = (f: number, amp = 0.5, phase = 0) => wave((t) => amp * Math.sin(2 * Math.PI * f * t + phase));

describe("log frequency axis", () => {
  it("runs from 60 Hz to 5 kHz with equal room per octave", () => {
    expect([SCENE_MIN_HZ, SCENE_MAX_HZ]).toEqual([60, 5000]);
    expect(freqToAxis(60)).toBe(0);
    expect(freqToAxis(5000)).toBeCloseTo(1, 12);
    expect(freqToAxis(Math.sqrt(60 * 5000))).toBeCloseTo(0.5, 12);
    expect(freqToAxis(220) - freqToAxis(110)).toBeCloseTo(freqToAxis(880) - freqToAxis(440), 12);
  });

  it("clamps outside the range and inverts", () => {
    expect(freqToAxis(20)).toBe(0);
    expect(freqToAxis(9000)).toBe(1);
    expect(axisToFreq(freqToAxis(330))).toBeCloseTo(330, 9);
  });
});

describe("createFft", () => {
  const fft = createFft(N);
  const peak = (m: Float32Array) => m.indexOf(Math.max(...m));

  it("puts a sine into its bin at about its amplitude", () => {
    const bin = 64;
    const mags = fft(sine((bin * SR) / N));
    expect(peak(mags)).toBe(bin);
    expect(mags[bin]).toBeCloseTo(0.5, 2);
    expect(mags[bin + 10]).toBeLessThan(0.001);
  });

  it("reuses its output buffer (nothing allocated per frame)", () => {
    expect(fft(sine(440))).toBe(fft(sine(220)));
  });
});

describe("bands", () => {
  const bands = makeBands(64, N, SR);
  const out = new Float32Array(64);
  const bandOf = (f: number) => Math.min(63, Math.floor(freqToAxis(f) * 64));
  const loudest = () => out.indexOf(Math.max(...out));

  it("shows a tone in the band of its frequency", () => {
    for (const f of [110, 440, 1760, 3520]) {
      const bin = Math.round((f * N) / SR);
      // quiet enough not to saturate the top of the scale
      readBands(createFft(N)(sine((bin * SR) / N, 0.05)), bands, out);
      expect(Math.abs(loudest() - bandOf((bin * SR) / N))).toBeLessThanOrEqual(1);
    }
  });

  it("fills the narrow low bands between FFT bins instead of leaving holes", () => {
    const mags = new Float32Array(N / 2).fill(0.25);
    readBands(mags, bands, out);
    expect(out.every((v) => Math.abs(v - out[0]) < 1e-6 && v > 0)).toBe(true);
  });

  it("maps level to 0…1 on a decibel scale", () => {
    readBands(new Float32Array(N / 2), bands, out);
    expect(Math.max(...out)).toBe(0);
    readBands(new Float32Array(N / 2).fill(1), bands, out);
    expect(Math.min(...out)).toBe(1);
  });
});

describe("findTrigger", () => {
  const f = 110;
  const period = SR / f;
  const span = Math.round(period * 2);
  const at = (b: Float32Array, x: number) => {
    const i = Math.floor(x);
    return b[i] + (b[i + 1] - b[i]) * (x - i);
  };

  it("starts on a rising zero crossing, with room for the whole window", () => {
    const b = sine(f, 0.4, 1.3);
    const start = findTrigger(b, period, span)!;
    expect(at(b, start)).toBeCloseTo(0, 3);
    expect(at(b, start + 5)).toBeGreaterThan(0);
    expect(start + span).toBeLessThanOrEqual(N - 1);
  });

  it("shows the same picture whatever the phase, even with strong harmonics", () => {
    const guitar = (phase: number) =>
      wave((t) => {
        const x = 2 * Math.PI * f * t + phase;
        return 0.3 * Math.sin(x) + 0.35 * Math.sin(2 * x + 0.7) + 0.2 * Math.sin(3 * x + 2.1);
      });
    const picture = (phase: number) => {
      const b = guitar(phase);
      const start = findTrigger(b, period, span)!;
      return Array.from({ length: 20 }, (_, i) => at(b, start + (i * span) / 20));
    };
    const reference = picture(0);
    for (const phase of [0.4, 1.9, 3.3, 5.5]) {
      picture(phase).forEach((v, i) => expect(Math.abs(v - reference[i])).toBeLessThan(0.03));
    }
  });

  it("without a known period ignores ripple around zero", () => {
    const b = wave((t) => (t < 0.01 ? 0.005 * Math.sin(2 * Math.PI * 3000 * t) : 0.5 * Math.sin(2 * Math.PI * 200 * (t - 0.01))));
    const start = findTrigger(b, null, 1000)!;
    expect(start / SR).toBeGreaterThanOrEqual(0.0099);
    expect(at(b, start + 10)).toBeGreaterThan(0.05);
  });

  it("gives up on silence and flat signals", () => {
    expect(findTrigger(new Float32Array(N), null, 1000)).toBeNull();
    expect(findTrigger(new Float32Array(N).fill(0.3), period, span)).toBeNull();
  });
});
