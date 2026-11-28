/**
 * While the speaker plays a reference tone the mic hears it too: readings must
 * be ignored, or the tuner would "tune" the reference. The window ends after
 * the tone has died, or early when the player plucks a string (the level jumps
 * where the decaying reference could only fall).
 */
const HOLD_MS = 2200; // the pluck lasts 2 s
const ATTACK_MS = 300; // the reference's own onset, including speaker latency
const LOOKBACK_MS = 250;
const MIN_LEVEL = 0.02;
const JUMP = 2;

export class ReferenceHold {
  private since = 0;
  private until = -Infinity;
  private recent: { t: number; rms: number }[] = [];

  start(tMs: number): void {
    this.since = tMs;
    this.until = tMs + HOLD_MS;
    this.recent = [];
  }

  stop(): void {
    this.until = -Infinity;
  }

  /** True while readings must be ignored. rms: level of the current mic buffer. */
  holding(tMs: number, rms: number): boolean {
    if (tMs >= this.until) return false;
    if (tMs - this.since < ATTACK_MS) return true;
    this.recent = this.recent.filter((s) => tMs - s.t <= LOOKBACK_MS);
    if (this.recent.length && rms > MIN_LEVEL && rms > JUMP * Math.min(...this.recent.map((s) => s.rms))) {
      this.stop();
      return false;
    }
    this.recent.push({ t: tMs, rms });
    return true;
  }
}
