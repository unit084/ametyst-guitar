import { describe, expect, it } from "vitest";
import { afterSilence, analyserWindow, muteAt, overlay, pluck } from "../test/pluck";
import { PitchTracker, detectPitch, type PitchPhase } from "./pitch";

const SR = 48000;
const STRINGS = [82.41, 110, 146.83, 196, 246.94, 329.63];
const LEAD = 0.3; // silence before the pluck
const cents = (f: number, ref: number) => 1200 * Math.log2(f / ref);

type Frame = { t: number; phase: PitchPhase; freq: number | null; raw: number | null };

function run(signal: Float32Array, fps: number, tracker = new PitchTracker()): Frame[] {
  const out: Frame[] = [];
  for (let k = 1; k / fps < signal.length / SR; k++) {
    const t = k / fps;
    const w = analyserWindow(signal, SR, t);
    if (!w) continue;
    out.push({ t: t * 1000, ...tracker.update(w, SR, t * 1000) });
  }
  return out;
}

describe("PitchTracker: attack of a plucked string", () => {
  for (const fps of [60, 120]) {
    for (const f0 of STRINGS) {
      it(`hides the sharp attack and shows only ±3 ct (${f0} Hz, ${fps} fps)`, () => {
        // Starts 15 ct sharp and settles within ~200 ms, with a bit of inharmonicity and noise.
        const sig = afterSilence(pluck({ f0, glideCents: 15, glideTauS: 0.06, inharmonicity: 5e-5, noise: 0.004, seconds: 1.5, seed: 9 }), SR, LEAD);
        const frames = run(sig, fps);
        const onset = LEAD * 1000;
        const stable = frames.filter((f) => f.phase === "stable");
        expect(stable.length).toBeGreaterThan(0);
        for (const f of stable) expect(Math.abs(cents(f.freq!, f0))).toBeLessThanOrEqual(3);
        expect(stable[0].t - onset).toBeLessThanOrEqual(400);
        // The attack is reported, not hidden as silence.
        expect(frames.some((f) => f.phase === "attack" && f.t > onset)).toBe(true);
        expect(frames.filter((f) => f.t < onset).every((f) => f.phase === "idle")).toBe(true);
      });
    }
  }

  it("agrees within ±2 ct once the note has settled", () => {
    for (const f0 of STRINGS) {
      const sig = afterSilence(pluck({ f0, glideCents: 15, glideTauS: 0.06, noise: 0.004, seconds: 1.5, seed: 4 }), SR, LEAD);
      const late = run(sig, 60).filter((f) => f.t > LEAD * 1000 + 500 && f.phase === "stable");
      expect(late.length).toBeGreaterThan(20);
      for (const f of late) expect(Math.abs(cents(f.freq!, f0))).toBeLessThanOrEqual(2);
    }
  });

  it("goes back to attack when the ringing string is plucked again", () => {
    const first = pluck({ f0: 110, glideCents: 10, seconds: 2.2, noise: 0.003, decayS: 0.8, seed: 1 });
    const second = pluck({ f0: 110, glideCents: 15, glideTauS: 0.06, seconds: 1.2, seed: 2 });
    const sig = afterSilence(overlay(first, second, SR, 1.2), SR, LEAD);
    const frames = run(sig, 60);
    const replug = (LEAD + 1.2) * 1000;
    expect(frames.some((f) => f.t < replug && f.phase === "stable")).toBe(true);
    const next = frames.filter((f) => f.t >= replug && f.t < replug + 120);
    expect(next.some((f) => f.phase === "attack")).toBe(true);
    for (const f of frames.filter((f) => f.t >= replug && f.phase === "stable")) {
      expect(Math.abs(cents(f.freq!, 110))).toBeLessThanOrEqual(3);
    }
  });

  it("starts in attack right after reset() while a string rings (reference hold released by a pluck)", () => {
    const sig = afterSilence(pluck({ f0: 196, glideCents: 15, glideTauS: 0.06, seconds: 1.5, seed: 3 }), SR, LEAD);
    const tracker = new PitchTracker();
    run(sig.subarray(0, Math.round((LEAD + 0.6) * SR)), 60, tracker); // well into the note
    tracker.reset();
    const w = analyserWindow(sig, SR, LEAD + 0.62)!;
    expect(tracker.update(w, SR, (LEAD + 0.62) * 1000).phase).toBe("attack");
  });

  it("reports idle in silence, with no frequency", () => {
    const frames = run(new Float32Array(SR), 60);
    expect(frames.every((f) => f.phase === "idle" && f.freq == null && f.raw == null)).toBe(true);
  });

  it("returns to idle after the note dies away", () => {
    const sig = afterSilence(pluck({ f0: 146.83, seconds: 1.0, decayS: 0.15, seed: 8 }), SR, LEAD);
    const padded = new Float32Array(sig.length + SR);
    padded.set(sig);
    const frames = run(padded, 60);
    expect(frames.at(-1)!.phase).toBe("idle");
  });
});

describe("PitchTracker: end of a note", () => {
  for (const fps of [60, 120]) {
    for (const f0 of [82.41, 110, 196, 329.63]) {
      it(`drops to idle right after a palm mute, without a distorted last reading (${f0} Hz, ${fps} fps)`, () => {
        const muteS = LEAD + 1.0;
        const sig = muteAt(afterSilence(pluck({ f0, seconds: 2.5, decayS: 2, noise: 0.003, seed: 6 }), SR, LEAD), SR, muteS);
        const frames = run(sig, fps);
        const mute = muteS * 1000;
        expect(frames.some((f) => f.t < mute && f.phase === "stable")).toBe(true);
        // Before the old 300 ms hold would even begin, the readout is gone…
        for (const f of frames.filter((f) => f.t >= mute + 60)) expect(f.phase).toBe("idle");
        // …and nothing distorted by the cut is shown on the way.
        for (const f of frames.filter((f) => f.t >= mute && f.phase === "stable")) {
          expect(Math.abs(cents(f.freq!, f0))).toBeLessThanOrEqual(1);
        }
      });
    }
  }

  it("does not go idle during a natural decay while the pitch can still be measured", () => {
    for (const f0 of [82.41, 196, 329.63]) {
      for (const decayS of [0.3, 0.8]) {
        const sig = afterSilence(pluck({ f0, seconds: 3, decayS, noise: 0.003, seed: 12 }), SR, LEAD);
        const tracker = new PitchTracker();
        let measuring = true;
        for (let k = 1; k / 60 < sig.length / SR; k++) {
          const t = k / 60;
          const w = analyserWindow(sig, SR, t);
          if (!w) continue;
          const u = tracker.update(w, SR, t * 1000);
          if (t < LEAD + 0.5) continue; // past the attack
          if (!detectPitch(w, SR)) measuring = false; // the detector has lost it
          if (measuring) expect(u.phase, `${f0} Hz, decay ${decayS}s at ${Math.round(t * 1000)} ms`).toBe("stable");
        }
      }
    }
  });

  it("reads the next pluck normally after a mute", () => {
    const first = muteAt(pluck({ f0: 110, seconds: 2.6, decayS: 2, seed: 1 }), SR, 0.8); // long enough to carry the second pluck
    const second = pluck({ f0: 146.83, glideCents: 12, glideTauS: 0.06, seconds: 1.2, seed: 2 });
    const sig = afterSilence(overlay(first, second, SR, 1.1), SR, LEAD);
    const frames = run(sig, 60);
    const next = (LEAD + 1.1) * 1000;
    expect(frames.some((f) => f.t >= next && f.t < next + 100 && f.phase === "attack")).toBe(true);
    const stable = frames.filter((f) => f.t >= next && f.phase === "stable");
    expect(stable.length).toBeGreaterThan(10);
    for (const f of stable) expect(Math.abs(cents(f.freq!, 146.83))).toBeLessThanOrEqual(3);
  });
});
