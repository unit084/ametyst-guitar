/** Synthesised sounds (no audio files): plucked string and metronome click. */
import { midiToFreq } from "./notes";

let shared: AudioContext | null = null;

/** Shared output context. Call from a user gesture the first time (iOS). */
export function getAudio(): AudioContext {
  shared ??= new AudioContext({ latencyHint: "interactive" });
  // Safari suspends/interrupts it after a screen lock or app switch.
  if (shared.state !== "running") void shared.resume().catch(() => {});
  return shared;
}

/**
 * Karplus-Strong string: a noise burst circulating in a delay line with a
 * two-point average as the damping filter. A first-order all-pass supplies the
 * fractional part of the period, without which high notes are audibly off.
 */
export function renderPluck(freq: number, sampleRate: number, durationS: number): Float32Array<ArrayBuffer> {
  const out = new Float32Array(Math.round(sampleRate * durationS));
  const period = sampleRate / freq - 0.5; // the average adds half a sample
  const n = Math.floor(period - 0.1);
  const frac = period - n; // 0.1…1.1, the stable range of the all-pass
  const c = (1 - frac) / (1 + frac);

  const line = new Float32Array(n);
  let seed = 1;
  let mean = 0;
  for (let i = 0; i < n; i++) {
    seed = (seed * 48271) % 2147483647; // deterministic noise
    line[i] = seed / 1073741823 - 1;
    mean += line[i] / n;
  }
  for (let i = 0; i < n; i++) line[i] = (line[i] - mean) * 0.5;

  const decay = Math.pow(0.001, 1 / (freq * durationS * 1.5)); // per period
  const fade = Math.round(sampleRate * 0.05);
  let prev = 0;
  let apIn = 0;
  let apOut = 0;
  for (let i = 0; i < out.length; i++) {
    const x = line[i % n];
    out[i] = x * Math.min(1, (out.length - 1 - i) / fade);
    const avg = 0.5 * (x + prev) * decay;
    prev = x;
    apOut = c * avg + apIn - c * apOut;
    apIn = avg;
    line[i % n] = apOut;
  }
  return out;
}

/** Returns a function that silences this note early. */
export function pluck(midi: number, when?: number, durationS = 2): () => void {
  const ctx = getAudio();
  const data = renderPluck(midiToFreq(midi), ctx.sampleRate, durationS);
  const buffer = ctx.createBuffer(1, data.length, ctx.sampleRate);
  buffer.copyToChannel(data, 0);
  const source = ctx.createBufferSource();
  source.buffer = buffer;
  const gain = ctx.createGain();
  gain.gain.value = 0.6; // six strings overlap in a strum
  source.connect(gain).connect(ctx.destination);
  source.start(when ?? ctx.currentTime);

  return () => {
    // A few ms of fade: cutting the wave dead would click.
    gain.gain.setTargetAtTime(0, ctx.currentTime, 0.01);
    source.stop(ctx.currentTime + 0.05);
  };
}

export function click(accent: boolean, when: number): void {
  const ctx = getAudio();
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = "square";
  osc.frequency.value = accent ? 1760 : 1175;
  gain.gain.setValueAtTime(accent ? 0.5 : 0.3, when);
  gain.gain.exponentialRampToValueAtTime(0.001, when + 0.045);
  osc.connect(gain).connect(ctx.destination);
  osc.start(when);
  osc.stop(when + 0.05);
}
