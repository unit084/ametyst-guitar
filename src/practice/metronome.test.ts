import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { beatTimes, clampBpm, createMetronome, TapTempo } from "./metronome";

describe("clampBpm", () => {
  it("keeps tempo within 30–250 whole BPM", () => {
    expect(clampBpm(10)).toBe(30);
    expect(clampBpm(300)).toBe(250);
    expect(clampBpm(99.6)).toBe(100);
    expect(clampBpm(NaN)).toBe(30);
  });
});

describe("beatTimes", () => {
  it("lists beats before the horizon with an accent on one", () => {
    const beats = beatTimes(0, 120, 4, 0, 2.0);
    expect(beats.map((b) => b.t)).toEqual([0, 0.5, 1.0, 1.5]);
    expect(beats.map((b) => b.accent)).toEqual([true, false, false, false]);
  });

  it("continues from a given beat, accenting the next bar", () => {
    const beats = beatTimes(10, 60, 4, 3, 13);
    expect(beats).toEqual([
      { t: 10, beat: 3, accent: false },
      { t: 11, beat: 4, accent: true },
      { t: 12, beat: 5, accent: false },
    ]);
  });

  it("is empty when the first beat is past the horizon", () => {
    expect(beatTimes(1, 120, 4, 0, 1)).toEqual([]);
  });
});

describe("TapTempo", () => {
  it("needs two taps, then reads 500 ms as 120 BPM", () => {
    const t = new TapTempo();
    expect(t.tap(0)).toBeNull();
    expect(t.tap(500)).toBe(120);
    expect(t.tap(1000)).toBe(120);
  });

  it("averages only the last 4 intervals", () => {
    const t = new TapTempo();
    [0, 1000, 1500, 2000, 2500].forEach((ms) => t.tap(ms));
    expect(t.tap(3000)).toBe(120);
  });

  it("resets after a 2 s pause", () => {
    const t = new TapTempo();
    t.tap(0);
    t.tap(500);
    expect(t.tap(3000)).toBeNull();
    expect(t.tap(4000)).toBe(60);
  });
});

describe("createMetronome", () => {
  let now = 0;
  let clicks: { accent: boolean; t: number }[];
  let seen: [number, boolean][];

  function make() {
    const m = createMetronome({ now: () => now, click: (accent, t) => clicks.push({ accent, t }) });
    m.onBeat((beat, accent) => seen.push([beat, accent]));
    return m;
  }

  /** Advance the audio clock and the JS timers together. */
  function run(seconds: number) {
    for (let i = 0; i < Math.round(seconds * 1000); i += 5) {
      now += 0.005;
      vi.advanceTimersByTime(5);
    }
  }

  const gaps = () => clicks.slice(1).map((c, i) => Math.round((c.t - clicks[i].t) * 1000));

  beforeEach(() => {
    vi.useFakeTimers();
    now = 0;
    clicks = [];
    seen = [];
  });
  afterEach(() => vi.useRealTimers());

  it("schedules clicks no further than 100 ms ahead, evenly spaced", () => {
    const m = make();
    m.setBpm(120);
    m.start();
    expect(clicks.every((c) => c.t <= 0.1)).toBe(true);
    run(2.2);
    expect(clicks.length).toBe(5);
    expect(gaps()).toEqual([500, 500, 500, 500]);
    expect(clicks.map((c) => c.accent)).toEqual([true, false, false, false, true]);
    m.stop();
  });

  it("reports each beat of the bar when it sounds", () => {
    const m = make();
    m.setMeter(3);
    m.setBpm(120);
    m.start();
    run(1.8);
    expect(seen).toEqual([
      [0, true],
      [1, false],
      [2, false],
      [0, true],
    ]);
    m.stop();
  });

  it("applies a tempo change from the next beat", () => {
    const m = make();
    m.setBpm(120);
    m.start();
    run(0.6);
    m.setBpm(60);
    run(2);
    expect(gaps().at(-1)).toBe(1000);
    m.stop();
  });

  it("restarts the bar on a meter change", () => {
    const m = make();
    m.setBpm(120);
    m.start();
    run(0.6);
    m.setMeter(2);
    run(0.5);
    expect(clicks.at(-1)?.accent).toBe(true);
    m.stop();
  });

  it("stops clicking and cancels pending beat callbacks", () => {
    const m = make();
    m.setBpm(120);
    m.start();
    m.stop();
    const scheduled = clicks.length;
    run(2);
    expect(clicks.length).toBe(scheduled);
    expect(seen).toEqual([]);
  });

  it("does not fire a burst of missed beats after the app was frozen", () => {
    const m = make();
    m.setBpm(120);
    m.start();
    run(0.2);
    now += 30; // clock jumped while timers were throttled
    const before = clicks.length;
    run(0.1);
    expect(clicks.length - before).toBeLessThanOrEqual(1);
    expect(clicks.at(-1)!.t).toBeGreaterThanOrEqual(30);
    m.stop();
  });

  it("ignores a second start", () => {
    const m = make();
    m.start();
    m.start();
    expect(clicks.length).toBe(1);
    m.stop();
  });
});
