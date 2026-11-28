import { describe, expect, it } from "vitest";
import { InTuneTracker } from "./reading";
import { ReferenceHold } from "./reference";

/** Feed a level every 20 ms; return the moments at which readings were let through. */
function passed(hold: ReferenceHold, from: number, to: number, level: (t: number) => number): number[] {
  const out: number[] = [];
  for (let t = from; t <= to; t += 20) if (!hold.holding(t, level(t))) out.push(t);
  return out;
}

/** The speaker's own pluck as the mic hears it: loud, then dying away. */
const decaying = (t: number) => 0.2 * Math.exp(-t / 900);

describe("ReferenceHold", () => {
  it("lets everything through until a reference tone is played", () => {
    expect(new ReferenceHold().holding(100, 0.1)).toBe(false);
  });

  it("blocks readings while the reference rings, about 2 seconds", () => {
    const hold = new ReferenceHold();
    hold.start(0);
    expect(passed(hold, 0, 2180, decaying)).toEqual([]);
    expect(hold.holding(2220, 0.01)).toBe(false);
  });

  it("keeps the tracker from confirming a string off the reference tone", () => {
    const hold = new ReferenceHold();
    const tracker = new InTuneTracker();
    let confirmed = false;
    hold.start(0);
    for (let t = 0; t <= 2100; t += 20) {
      if (!hold.holding(t, decaying(t))) confirmed ||= tracker.update(0, t, "A");
    }
    expect(confirmed).toBe(false);
  });

  it("gives way as soon as the player plucks a string", () => {
    const hold = new ReferenceHold();
    hold.start(0);
    const withPluck = (t: number) => decaying(t) + (t >= 1000 ? 0.25 : 0);
    expect(passed(hold, 0, 1100, withPluck)[0]).toBe(1000);
    expect(hold.holding(1120, 0.01)).toBe(false); // stays released
  });

  it("is not fooled by the reference's own attack or by faint noise", () => {
    const hold = new ReferenceHold();
    hold.start(0);
    const late = (t: number) => (t < 120 ? 0.001 : decaying(t)); // speaker latency
    expect(passed(hold, 0, 600, late)).toEqual([]);
    expect(passed(hold, 620, 900, (t) => (t % 40 ? 0.012 : 0.004))).toEqual([]);
  });

  it("starts over on the next tap and ends on stop()", () => {
    const hold = new ReferenceHold();
    hold.start(0);
    hold.start(1500);
    expect(hold.holding(3000, 0.05)).toBe(true);
    hold.stop();
    expect(hold.holding(3020, 0.05)).toBe(false);
  });
});
