/**
 * Pitch detection with the YIN algorithm (de Cheveigné & Kawahara, 2002):
 * difference function → cumulative mean normalised difference → absolute
 * threshold → parabolic interpolation of the chosen minimum.
 */
const MIN_FREQ = 60;
const MAX_FREQ = 1400;
const THRESHOLD = 0.15;
const MIN_RMS = 0.01;
const MIN_CLARITY = 0.85;

// Reused between calls to avoid allocating every animation frame.
let scratch = new Float32Array(0);

export function detectPitch(buf: Float32Array, sampleRate: number): { freq: number; clarity: number } | null {
  const n = buf.length;
  let sum = 0;
  for (let i = 0; i < n; i++) sum += buf[i] * buf[i];
  if (Math.sqrt(sum / n) < MIN_RMS) return null;

  const tauMin = Math.max(2, Math.floor(sampleRate / MAX_FREQ));
  const tauMax = Math.min(Math.ceil(sampleRate / MIN_FREQ), Math.floor(n / 2));
  const w = n - tauMax - 1; // window so that buf[i + tauMax + 1] stays in range
  if (w <= 0 || tauMax <= tauMin) return null;

  if (scratch.length < tauMax + 2) scratch = new Float32Array(tauMax + 2);
  const d = scratch;

  // Difference function d(τ) and cumulative mean normalised d'(τ).
  d[0] = 1;
  let running = 0;
  for (let tau = 1; tau <= tauMax + 1; tau++) {
    let acc = 0;
    for (let i = 0; i < w; i++) {
      const diff = buf[i] - buf[i + tau];
      acc += diff * diff;
    }
    running += acc;
    d[tau] = running > 0 ? (acc * tau) / running : 1;
  }

  // First dip below the threshold, then walk down to its local minimum.
  let tau = -1;
  for (let t = tauMin; t <= tauMax; t++) {
    if (d[t] < THRESHOLD) {
      while (t + 1 <= tauMax && d[t + 1] < d[t]) t++;
      tau = t;
      break;
    }
  }
  if (tau < 0) return null;

  const clarity = 1 - d[tau];
  if (clarity < MIN_CLARITY) return null;

  // Parabolic interpolation around the minimum.
  let better = tau;
  if (tau > 1 && tau < tauMax) {
    const a = d[tau - 1];
    const b = d[tau];
    const c = d[tau + 1];
    const denom = a - 2 * b + c;
    if (denom !== 0) better = tau + (a - c) / (2 * denom);
  }

  return { freq: sampleRate / better, clarity };
}

const WINDOW = 5;
const HOLD_MS = 300;
const OCTAVE_TOLERANCE_CENTS = 60;
const OCTAVE_CONFIRM = 3;

function median(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

function isOctaveJump(f: number, ref: number): boolean {
  const c = Math.abs(1200 * Math.log2(f / ref));
  return Math.abs(c - 1200) < OCTAVE_TOLERANCE_CENTS;
}

/**
 * Stabilises raw detector output: median of the last readings, ignores
 * isolated octave jumps (a real octave change is accepted once it repeats),
 * and goes back to null after a short silence.
 */
export class PitchSmoother {
  private recent: number[] = [];
  private pending: number[] = [];
  private lastT = -Infinity;

  push(freq: number | null, tMs: number): number | null {
    if (freq == null || !(freq > 0)) {
      if (tMs - this.lastT > HOLD_MS) {
        this.recent = [];
        this.pending = [];
        return null;
      }
      return this.recent.length ? median(this.recent) : null;
    }

    this.lastT = tMs;
    if (this.recent.length && isOctaveJump(freq, median(this.recent))) {
      if (this.pending.length && !isNear(freq, median(this.pending))) this.pending = [];
      this.pending.push(freq);
      if (this.pending.length < OCTAVE_CONFIRM) return median(this.recent);
      this.recent = this.pending;
      this.pending = [];
      return median(this.recent);
    }

    this.pending = [];
    this.recent.push(freq);
    if (this.recent.length > WINDOW) this.recent.shift();
    return median(this.recent);
  }

  reset(): void {
    this.recent = [];
    this.pending = [];
    this.lastT = -Infinity;
  }
}

function isNear(a: number, b: number): boolean {
  return Math.abs(1200 * Math.log2(a / b)) < OCTAVE_TOLERANCE_CENTS;
}

/*
 * Attack gating (Task 15). A plucked string starts sharp: tension rises with
 * the pluck's amplitude, so the first ~100–250 ms sit several cents above the
 * settled pitch (measured on synthetic plucks: +15 ct glide → +9…11 ct shown
 * at first, within ±2 ct only after ~300 ms). Showing those frames made the
 * readout disagree with tuners that skip the attack.
 *
 * Noted, not corrected: string stiffness (inharmonicity) stretches the upper
 * partials, which pulls a periodicity estimate like YIN slightly sharp
 * (≈ +1.8 ct at B = 1e-4, shrinking as the partials die away). Settled
 * readings match GuitarTuna on the father's guitar, so it is left as is.
 */
export type PitchPhase = "idle" | "attack" | "stable";

const FRESH = 1024; // newest ~21 ms of the buffer: the level "now"
const ONSET_RISE = 1.8; // ≈ +5 dB over the recent level
const ENV_RELEASE_MS = 150; // how fast the reference level falls after a peak
const ATTACK_MIN_MS = 150;
const ATTACK_MAX_MS = 400;
const STEADY_SPAN_MS = 80;
const STEADY_CENTS = 1;
// Palm mute (Task 17): the newest samples fall far below the recent level
// faster than any natural decay (≈ −10 dB within the envelope's release).
// Windows that straddle the cut give skewed pitches, and PitchSmoother would
// hold its median for another 300 ms, so the readout goes idle at once and
// stays idle until the next pluck.
const OFFSET_DROP = 0.3;

function freshLevel(buf: Float32Array): number {
  const from = Math.max(0, buf.length - FRESH);
  let sum = 0;
  for (let i = from; i < buf.length; i++) sum += buf[i] * buf[i];
  return Math.sqrt(sum / (buf.length - from));
}

/**
 * Per-frame pitch for the tuner display: detects plucks, keeps the attack out
 * of the readout until the pitch stops drifting, then smooths as PitchSmoother.
 */
export class PitchTracker {
  private smoother = new PitchSmoother();
  private env = 0;
  private lastT: number | null = null;
  private attackSince: number | null = null;
  private history: { t: number; f: number }[] = [];
  private muted = false;

  update(
    buf: Float32Array,
    sampleRate: number,
    tMs: number,
  ): { phase: PitchPhase; freq: number | null; raw: number | null } {
    // Onset: the newest samples are clearly louder than the level so far
    // (from silence, or a new pluck over a ringing string).
    const level = freshLevel(buf);
    const dt = this.lastT == null ? 0 : Math.max(0, tMs - this.lastT);
    this.lastT = tMs;
    const before = this.env * Math.exp(-dt / ENV_RELEASE_MS); // where a natural fade would be now
    const onset = level >= MIN_RMS && level > ONSET_RISE * this.env;
    const offset = !onset && this.env >= MIN_RMS && level < OFFSET_DROP * before;
    this.env = level > this.env ? level : before;

    if (offset) {
      this.muted = true;
      this.smoother.reset();
      this.attackSince = null;
      this.history = [];
    }
    if (onset) this.muted = false;
    if (this.muted) return { phase: "idle", freq: null, raw: null };

    const r = detectPitch(buf, sampleRate);
    const smoothed = this.smoother.push(r?.freq ?? null, tMs);

    if (onset) {
      this.attackSince = tMs;
      this.history = [];
    }

    if (this.attackSince != null) {
      const age = tMs - this.attackSince;
      if (r) this.history.push({ t: tMs, f: r.freq });
      this.history = this.history.filter((h) => tMs - h.t <= STEADY_SPAN_MS * 2);
      if (age < ATTACK_MAX_MS && !(age >= ATTACK_MIN_MS && this.steady(tMs))) {
        return { phase: "attack", freq: null, raw: smoothed };
      }
      this.attackSince = null;
    }

    if (smoothed == null) return { phase: "idle", freq: null, raw: null };
    return { phase: "stable", freq: smoothed, raw: smoothed };
  }

  /** Pitch moved less than STEADY_CENTS over the last STEADY_SPAN_MS. */
  private steady(tMs: number): boolean {
    const now = this.history.at(-1);
    const then = [...this.history].reverse().find((h) => tMs - h.t >= STEADY_SPAN_MS);
    if (!now || !then || now.t !== tMs) return false;
    return Math.abs(1200 * Math.log2(now.f / then.f)) < STEADY_CENTS;
  }

  reset(): void {
    this.smoother.reset();
    this.env = 0;
    this.lastT = null;
    this.attackSince = null;
    this.history = [];
    this.muted = false;
  }
}
