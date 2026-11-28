/**
 * Realistic plucked-string test signals (for tests and the accuracy investigation).
 * - Partials n = 1..N at n·f0·sqrt(1 + B·n²) (string stiffness → inharmonicity).
 * - Each partial decays exponentially, higher ones faster.
 * - Pitch glide: plucks start sharp (tension modulation) and settle,
 *   f(t) = f0 · 2^(glideCents·e^(−t/glideTau) / 1200).
 * - Short noise burst on the attack plus steady background noise.
 */
export type PluckOpts = {
  f0: number;
  sampleRate?: number;
  seconds?: number;
  partials?: number;
  inharmonicity?: number; // B
  glideCents?: number;
  glideTauS?: number;
  noise?: number; // background noise amplitude
  amplitude?: number;
  decayS?: number; // fundamental decay time constant
  seed?: number;
};

function rng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return ((s >>> 0) / 4294967296) * 2 - 1;
  };
}

export function pluck(o: PluckOpts): Float32Array {
  const sr = o.sampleRate ?? 48000;
  const n = Math.round((o.seconds ?? 2) * sr);
  const N = o.partials ?? 8;
  const B = o.inharmonicity ?? 0;
  const glide = o.glideCents ?? 0;
  const tauG = o.glideTauS ?? 0.15;
  const decay = o.decayS ?? 1.5;
  const amp = o.amplitude ?? 0.3;
  const rand = rng(o.seed ?? 7);
  const out = new Float32Array(n);
  const phase = new Float64Array(N + 1);
  // Phase-continuous synthesis so the glide does not click.
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    const ratio = Math.pow(2, (glide * Math.exp(-t / tauG)) / 1200);
    let v = 0;
    for (let k = 1; k <= N; k++) {
      const fk = k * o.f0 * Math.sqrt(1 + B * k * k) * ratio;
      if (fk > sr / 2.2) break;
      phase[k] += (2 * Math.PI * fk) / sr;
      const a = (1 / k) * Math.exp(-t / (decay / (1 + 0.35 * (k - 1))));
      v += a * Math.sin(phase[k]);
    }
    const attackNoise = t < 0.012 ? 0.5 * rand() * (1 - t / 0.012) : 0;
    out[i] = amp * v + amp * attackNoise + (o.noise ?? 0) * rand();
  }
  return out;
}

/** What the analyser would return at time tS: the last `size` samples. */
export function analyserWindow(signal: Float32Array, sampleRate: number, tS: number, size = 4096): Float32Array | null {
  // AnalyserNode updates once per 128-sample render quantum.
  const end = Math.floor((tS * sampleRate) / 128) * 128;
  if (end < size || end > signal.length) return null;
  return signal.subarray(end - size, end);
}

/** Silence of `seconds` in front of a signal (so analyser windows exist before the onset). */
export function afterSilence(signal: Float32Array, sampleRate: number, seconds: number): Float32Array {
  const pad = Math.round(seconds * sampleRate);
  const out = new Float32Array(pad + signal.length);
  out.set(signal, pad);
  return out;
}

/** Mix `b` into `a` starting at `atS` (a second pluck over a ringing string). */
export function overlay(a: Float32Array, b: Float32Array, sampleRate: number, atS: number): Float32Array {
  const out = a.slice();
  const start = Math.round(atS * sampleRate);
  for (let i = 0; i < b.length && start + i < out.length; i++) out[start + i] += b[i];
  return out;
}

/** Palm mute at `atS`: the level falls to `residual` within `rampS` (the string stops). */
export function muteAt(signal: Float32Array, sampleRate: number, atS: number, rampS = 0.015, residual = 0.02): Float32Array {
  const out = signal.slice();
  const a = Math.round(atS * sampleRate);
  const r = Math.max(1, Math.round(rampS * sampleRate));
  for (let i = a; i < out.length; i++) {
    const k = Math.min(1, (i - a) / r);
    out[i] *= 1 - k * (1 - residual);
  }
  return out;
}
