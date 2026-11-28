/**
 * Pure signal side of the "Scena" views: log frequency axis, an FFT, grouping
 * its bins into bands and finding a stable start for the oscilloscope. Nothing
 * here allocates once set up: it runs every frame.
 */
export const SCENE_MIN_HZ = 60;
export const SCENE_MAX_HZ = 5000;
const OCTAVES = Math.log(SCENE_MAX_HZ / SCENE_MIN_HZ);
const FLOOR_DB = -85;
const TOP_DB = -15;

/** Position 0…1 on the logarithmic axis. */
export function freqToAxis(freq: number): number {
  return Math.min(1, Math.max(0, Math.log(freq / SCENE_MIN_HZ) / OCTAVES));
}

export function axisToFreq(x: number): number {
  return SCENE_MIN_HZ * Math.exp(x * OCTAVES);
}

/**
 * Radix-2 FFT with a Hann window. The returned magnitudes are scaled so a sine
 * reads about its own amplitude. The same output array is reused every call.
 */
export function createFft(size: number): (input: Float32Array) => Float32Array {
  const bits = Math.log2(size);
  const window = new Float32Array(size);
  const order = new Uint32Array(size);
  const cos = new Float32Array(size / 2);
  const sin = new Float32Array(size / 2);
  const re = new Float32Array(size);
  const im = new Float32Array(size);
  const out = new Float32Array(size / 2);

  for (let i = 0; i < size; i++) {
    window[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / size);
    let r = 0;
    for (let b = 0; b < bits; b++) r |= ((i >> b) & 1) << (bits - 1 - b);
    order[i] = r;
  }
  for (let i = 0; i < size / 2; i++) {
    cos[i] = Math.cos((2 * Math.PI * i) / size);
    sin[i] = -Math.sin((2 * Math.PI * i) / size);
  }

  return (input) => {
    for (let i = 0; i < size; i++) {
      re[order[i]] = input[i] * window[i];
      im[i] = 0;
    }
    for (let len = 2; len <= size; len *= 2) {
      const half = len / 2;
      const step = size / len;
      for (let start = 0; start < size; start += len) {
        for (let k = 0; k < half; k++) {
          const a = start + k;
          const b = a + half;
          const tr = re[b] * cos[k * step] - im[b] * sin[k * step];
          const ti = re[b] * sin[k * step] + im[b] * cos[k * step];
          re[b] = re[a] - tr;
          im[b] = im[a] - ti;
          re[a] += tr;
          im[a] += ti;
        }
      }
    }
    const scale = 4 / size; // window gain 0.5, two-sided spectrum
    for (let i = 0; i < size / 2; i++) out[i] = Math.hypot(re[i], im[i]) * scale;
    return out;
  };
}

/** For each band: first and last FFT bin, or a fractional bin when it holds none. */
export type Bands = { from: Int32Array; to: Int32Array; centre: Float32Array };

export function makeBands(count: number, fftSize: number, sampleRate: number): Bands {
  const hzPerBin = sampleRate / fftSize;
  const from = new Int32Array(count);
  const to = new Int32Array(count);
  const centre = new Float32Array(count);
  const last = fftSize / 2 - 1;
  for (let i = 0; i < count; i++) {
    from[i] = Math.min(last, Math.ceil(axisToFreq(i / count) / hzPerBin));
    to[i] = Math.min(last, Math.ceil(axisToFreq((i + 1) / count) / hzPerBin) - 1);
    centre[i] = Math.min(last, axisToFreq((i + 0.5) / count) / hzPerBin);
  }
  return { from, to, centre };
}

/** Peak of each band as 0…1 on a decibel scale, written into `out`. */
export function readBands(mags: Float32Array, bands: Bands, out: Float32Array): void {
  for (let i = 0; i < out.length; i++) {
    let m = 0;
    if (bands.to[i] >= bands.from[i]) {
      for (let k = bands.from[i]; k <= bands.to[i]; k++) if (mags[k] > m) m = mags[k];
    } else {
      // Low bands are narrower than a bin: interpolate between neighbours.
      const k = Math.floor(bands.centre[i]);
      const f = bands.centre[i] - k;
      m = mags[k] + ((mags[k + 1] ?? mags[k]) - mags[k]) * f;
    }
    const db = m > 0 ? 20 * Math.log10(m) : FLOOR_DB;
    out[i] = Math.min(1, Math.max(0, (db - FLOOR_DB) / (TOP_DB - FLOOR_DB)));
  }
}

/** Fractional index of the rising zero crossing between i − 1 and i. */
const crossing = (b: Float32Array, i: number) => i - 1 + b[i - 1] / (b[i - 1] - b[i]);

/**
 * Where to start drawing `span` samples so successive frames look alike.
 * With a known period: the zero crossing before the highest peak of one period
 * (harmonics add extra crossings; the highest peak is the same one each time).
 * Otherwise: the first rising crossing after a clear dip below zero.
 * Returns a fractional index, or null when there is nothing to lock onto.
 */
export function findTrigger(buf: Float32Array, period: number | null, span: number): number | null {
  const lastStart = buf.length - span - 1;
  if (lastStart < 1) return null;

  if (period !== null && period > 1) {
    // Search near the end of the buffer: the freshest sound.
    const from = Math.max(1, Math.floor(lastStart - 2 * period));
    const to = Math.min(lastStart, Math.floor(from + period));
    let peak = from;
    for (let i = from; i <= to; i++) if (buf[i] > buf[peak]) peak = i;
    for (let i = peak; i > 0; i--) if (buf[i - 1] < 0 && buf[i] >= 0) return crossing(buf, i);
    return null;
  }

  let top = 0;
  for (let i = 0; i < buf.length; i++) if (Math.abs(buf[i]) > top) top = Math.abs(buf[i]);
  if (top < 0.002) return null;
  const arm = -0.2 * top;
  let armed = false;
  for (let i = 1; i <= lastStart; i++) {
    if (buf[i] < arm) armed = true;
    else if (armed && buf[i - 1] < 0 && buf[i] >= 0) return crossing(buf, i);
  }
  return null;
}
