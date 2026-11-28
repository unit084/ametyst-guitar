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
