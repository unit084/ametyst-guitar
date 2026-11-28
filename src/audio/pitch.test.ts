import { describe, expect, it } from "vitest";
import { PitchSmoother, detectPitch } from "./pitch";

const SR = 48000;
const N = 4096;

const cents = (a: number, b: number) => 1200 * Math.log2(a / b);

/** Fundamental plus harmonics 2–6 with given amplitudes. */
function guitar(f: number, amps = [1, 0.6, 0.4, 0.25, 0.15, 0.1], gain = 0.3, decayS = Infinity) {
  const buf = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const t = i / SR;
    let v = 0;
    for (let k = 0; k < amps.length; k++) v += amps[k] * Math.sin(2 * Math.PI * f * (k + 1) * t + k * 0.7);
    buf[i] = gain * v * Math.exp(-t / decayS);
  }
  return buf;
}

function seededNoise(seed = 12345, gain = 0.3) {
  let s = seed >>> 0;
  const rnd = () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0x100000000;
  };
  const buf = new Float32Array(N);
  for (let i = 0; i < N; i++) buf[i] = gain * (rnd() * 2 - 1);
  return buf;
}

describe("detectPitch", () => {
  it.each([82.41, 110, 146.83, 196, 246.94, 329.63])("detects %f Hz within 2 cents", (f) => {
    const r = detectPitch(guitar(f), SR);
    expect(r).not.toBeNull();
    expect(Math.abs(cents(r!.freq, f))).toBeLessThan(2);
    expect(r!.clarity).toBeGreaterThanOrEqual(0.85);
  });

  it("does not jump an octave up when the 2nd harmonic dominates", () => {
    const r = detectPitch(guitar(82.41, [1, 2, 0.5, 0.3, 0.2, 0.1], 0.2), SR);
    expect(r).not.toBeNull();
    expect(Math.abs(cents(r!.freq, 82.41))).toBeLessThan(2);
  });

  it("returns null for silence", () => {
    expect(detectPitch(new Float32Array(N), SR)).toBeNull();
  });

  it("returns null for very quiet signal (RMS < 0.01)", () => {
    expect(detectPitch(guitar(110, undefined, 0.005), SR)).toBeNull();
  });

  it("returns null for white noise", () => {
    expect(detectPitch(seededNoise(), SR)).toBeNull();
    expect(detectPitch(seededNoise(987), SR)).toBeNull();
  });

  it("tracks a decaying note while RMS > 0.01", () => {
    const r = detectPitch(guitar(110, undefined, 0.3, 0.15), SR);
    expect(r).not.toBeNull();
    expect(Math.abs(cents(r!.freq, 110))).toBeLessThan(2);
  });

  it("still detects a note over moderate room noise", () => {
    const sig = guitar(110);
    const noise = seededNoise(42, 0.04);
    for (let i = 0; i < N; i++) sig[i] += noise[i];
    const r = detectPitch(sig, SR);
    expect(r).not.toBeNull();
    expect(Math.abs(cents(r!.freq, 110))).toBeLessThan(2);
  });

  it("is fast enough for a 60 fps loop", () => {
    // A 60 fps frame is 16.7 ms. Warm up first (JIT, scratch buffer), then take
    // the median of several batches, so one slow moment on a busy machine
    // (GC, another process) does not fail the test.
    const buf = guitar(82.41); // low E: the largest search range
    for (let i = 0; i < 5; i++) detectPitch(buf, SR);
    const perCall: number[] = [];
    for (let batch = 0; batch < 7; batch++) {
      const t0 = performance.now();
      for (let i = 0; i < 5; i++) detectPitch(buf, SR);
      perCall.push((performance.now() - t0) / 5);
    }
    perCall.sort((a, b) => a - b);
    expect(perCall[perCall.length >> 1]).toBeLessThan(12);
  });

  it("works at 44.1 kHz too", () => {
    const sr = 44100;
    const buf = new Float32Array(N);
    for (let i = 0; i < N; i++) buf[i] = 0.3 * Math.sin((2 * Math.PI * 196 * i) / sr);
    const r = detectPitch(buf, sr);
    expect(Math.abs(cents(r!.freq, 196))).toBeLessThan(2);
  });
});

describe("PitchSmoother", () => {
  it("rejects a single octave jump", () => {
    const s = new PitchSmoother();
    const out = [110, 110, 220, 110, 110].map((f, i) => s.push(f, i * 20));
    for (const o of out) expect(o).toBeCloseTo(110, 0);
  });

  it("returns null after 300 ms of silence", () => {
    const s = new PitchSmoother();
    s.push(110, 0);
    expect(s.push(null, 100)).toBeCloseTo(110, 0);
    expect(s.push(null, 200)).toBeCloseTo(110, 0);
    expect(s.push(null, 320)).toBeNull();
  });

  it("follows a sustained real octave change", () => {
    const s = new PitchSmoother();
    for (let i = 0; i < 5; i++) s.push(110, i * 20);
    let last: number | null = null;
    for (let i = 5; i < 12; i++) last = s.push(220, i * 20);
    expect(last).toBeCloseTo(220, 0);
  });

  it("follows a normal note change via the median", () => {
    const s = new PitchSmoother();
    for (let i = 0; i < 5; i++) s.push(110, i * 20);
    let last: number | null = null;
    for (let i = 5; i < 10; i++) last = s.push(146.83, i * 20);
    expect(last).toBeCloseTo(146.83, 1);
  });
});
