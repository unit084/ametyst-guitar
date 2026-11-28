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

/** minRms: silence gate (default 0.01); a ringing note may be followed lower (see PitchTracker). */
export function detectPitch(buf: Float32Array, sampleRate: number, minRms = MIN_RMS): { freq: number; clarity: number } | null {
  const n = buf.length;
  let sum = 0;
  for (let i = 0; i < n; i++) sum += buf[i] * buf[i];
  if (Math.sqrt(sum / n) < minRms) return null;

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
// faster than a natural decay (≈ −10 dB inside the envelope's release).
// Windows that straddle the cut give skewed pitches, so they are never shown.
const OFFSET_DROP = 0.3;
// Task 18: such a drop is only a *suspected* mute. Beating between partials or
// a chorus pedal makes the same quick dips and then comes back; a latch that
// waited for a new pluck left a ringing string on "idle". The last good value
// is held while the drop is confirmed: it is a mute only if the level stays
// down for DIP_CONFIRM_MS; recovering to DIP_RECOVER of the level before the
// drop means it was a dip (also ends a confirmed mute, as a safety net).
const DIP_CONFIRM_MS = 150;
// The frames just before a drop is noticed already see the falling level and
// read a few cents off; hold the value from before the fall instead.
const DIP_LOOKBACK_MS = 50;
const DIP_RECOVER = 0.5;
// Task 18: sensitivity follows the room noise, not a fixed 0.01. A note may
// start (pluck) and keep being read while it is ≥ 22 dB over the noise
// (measured: smoothed error ≤ ~2.5 ct on every string at 22 dB, 3.4 ct on low
// E at 20 dB). Never stricter than the old 0.01, never below 0.0015 (an
// unplugged electric at the phone mic is ~0.001–0.005). A note has to begin
// with a pluck-like jump, so a steady hum never starts a reading.
const SUSTAIN_SNR = 12.6; // 22 dB
const GATE_MIN = 0.0015;
const NOISE_DOWN_MS = 200; // the noise estimate falls fast…
const NOISE_UP_MS = 3000; // …and rises slowly (a fading note is not noise)
// A window whose two halves differ by more than this in level (a beat's slope,
// the start of a mute) skews YIN by a few cents: such frames are not used.
const LEVEL_SWING = 1.6;

/** Ratio between the louder and the quieter half of the window. */
function levelSwing(buf: Float32Array): number {
  const h = buf.length >> 1;
  let a = 0;
  let b = 0;
  for (let i = 0; i < h; i++) a += buf[i] * buf[i];
  for (let i = h; i < buf.length; i++) b += buf[i] * buf[i];
  if (a === 0 || b === 0) return Infinity;
  return Math.sqrt(Math.max(a, b) / Math.min(a, b));
}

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
  private inNote = false;
  private lastGood: number | null = null;
  private recentGood: { t: number; f: number }[] = [];
  private dip: { since: number; ref: number; hold: number | null } | null = null;
  private muted = false;
  private muteRef = 0;
  /** Room noise level, learnt while no note rings. Kept across reset(). */
  private noise: number | null = null;

  update(
    buf: Float32Array,
    sampleRate: number,
    tMs: number,
  ): { phase: PitchPhase; freq: number | null; raw: number | null; muted: boolean } {
    // Onset: the newest samples are clearly louder than the level so far
    // (from silence, or a new pluck over a ringing string).
    const level = freshLevel(buf);
    const dt = this.lastT == null ? 0 : Math.max(0, tMs - this.lastT);
    this.lastT = tMs;
    const before = this.env * Math.exp(-dt / ENV_RELEASE_MS); // where a natural fade would be now
    const onset = level >= this.gate() && level > ONSET_RISE * this.env;
    const drop = !onset && this.inNote && this.env >= this.gate() && level < OFFSET_DROP * before;
    this.env = level > this.env ? level : before;

    if (!this.inNote && !onset) {
      if (this.noise == null) this.noise = level;
      else {
        const tau = level < this.noise ? NOISE_DOWN_MS : NOISE_UP_MS;
        this.noise += (level - this.noise) * (1 - Math.exp(-dt / tau));
      }
    }

    if (onset) {
      this.muted = false;
      this.dip = null;
      this.inNote = true;
      this.attackSince = tMs;
      this.history = [];
    }

    if (this.muted) {
      if (level < DIP_RECOVER * this.muteRef) return this.idle(true);
      this.muted = false; // the "mute" came back up: it was not one
      this.inNote = true;
    }

    if (drop && !this.dip) {
      const pre = this.recentGood.filter((g) => tMs - g.t >= DIP_LOOKBACK_MS).at(-1) ?? this.recentGood[0];
      this.dip = { since: tMs, ref: before, hold: pre?.f ?? this.lastGood };
    }
    if (this.dip) {
      if (level >= DIP_RECOVER * this.dip.ref) {
        this.dip = null; // just a dip
      } else if (tMs - this.dip.since >= DIP_CONFIRM_MS) {
        this.muted = true;
        this.muteRef = this.dip.ref;
        this.dip = null;
        return this.idle(true);
      } else {
        // Undecided: show the last good value, measure nothing from the cut.
        const hold = this.dip.hold;
        if (this.attackSince != null || hold == null) return { phase: "attack", freq: null, raw: hold, muted: false };
        return { phase: "stable", freq: hold, raw: hold, muted: false };
      }
    }

    let r = detectPitch(buf, sampleRate, this.inNote ? this.gate() : MIN_RMS);
    // While a note rings, frames over a steep level change are left out.
    if (r && this.attackSince == null && this.lastGood != null && levelSwing(buf) > LEVEL_SWING) r = null;
    const smoothed = this.smoother.push(r?.freq ?? null, tMs);

    if (this.attackSince != null) {
      const age = tMs - this.attackSince;
      if (r) this.history.push({ t: tMs, f: r.freq });
      this.history = this.history.filter((h) => tMs - h.t <= STEADY_SPAN_MS * 2);
      if (age < ATTACK_MAX_MS && !(age >= ATTACK_MIN_MS && this.steady(tMs))) {
        return { phase: "attack", freq: null, raw: smoothed, muted: false };
      }
      this.attackSince = null;
    }

    if (smoothed == null) return this.idle(false);
    this.inNote = true;
    this.lastGood = smoothed;
    this.recentGood.push({ t: tMs, f: smoothed });
    this.recentGood = this.recentGood.filter((g) => tMs - g.t <= DIP_LOOKBACK_MS * 3);
    return { phase: "stable", freq: smoothed, raw: smoothed, muted: false };
  }

  /** Level a note must have to start and to keep being read: 22 dB over the noise, within [0.0015, 0.01]. */
  private gate(): number {
    if (this.noise == null) return MIN_RMS;
    return Math.min(MIN_RMS, Math.max(GATE_MIN, SUSTAIN_SNR * this.noise));
  }

  private idle(muted: boolean) {
    this.smoother.reset();
    this.inNote = false;
    this.lastGood = null;
    this.recentGood = [];
    this.attackSince = null;
    this.history = [];
    return { phase: "idle" as const, freq: null, raw: null, muted };
  }

  /** Pitch moved less than STEADY_CENTS over the last STEADY_SPAN_MS. */
  private steady(tMs: number): boolean {
    const now = this.history.at(-1);
    const then = [...this.history].reverse().find((h) => tMs - h.t >= STEADY_SPAN_MS);
    if (!now || !then || now.t !== tMs) return false;
    return Math.abs(1200 * Math.log2(now.f / then.f)) < STEADY_CENTS;
  }

  /** Forget the current note (keeps the learnt room noise). */
  reset(): void {
    this.smoother.reset();
    this.env = 0;
    this.lastT = null;
    this.attackSince = null;
    this.history = [];
    this.inNote = false;
    this.lastGood = null;
    this.recentGood = [];
    this.dip = null;
    this.muted = false;
    this.muteRef = 0;
  }
}
