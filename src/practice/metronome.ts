import { click as synthClick, getAudio } from "../audio/synth";

export type Meter = 2 | 3 | 4 | 6;

export function clampBpm(n: number): number {
  return Number.isFinite(n) ? Math.min(250, Math.max(30, Math.round(n))) : 30;
}

/** Beats from `fromBeat` (sounding at startS) up to, not including, untilS. */
export function beatTimes(
  startS: number,
  bpm: number,
  beatsPerBar: number,
  fromBeat: number,
  untilS: number,
): { t: number; beat: number; accent: boolean }[] {
  const spacing = 60 / bpm;
  const out = [];
  for (let i = 0; startS + i * spacing < untilS; i++) {
    const beat = fromBeat + i;
    out.push({ t: startS + i * spacing, beat, accent: beat % beatsPerBar === 0 });
  }
  return out;
}

export class TapTempo {
  private taps: number[] = [];

  tap(tMs: number): number | null {
    const last = this.taps.at(-1);
    if (last !== undefined && tMs - last > 2000) this.taps = [];
    this.taps.push(tMs);
    if (this.taps.length > 5) this.taps.shift(); // 5 taps = 4 intervals
    if (this.taps.length < 2) return null;
    return clampBpm(60000 / ((tMs - this.taps[0]) / (this.taps.length - 1)));
  }
}

const LOOKAHEAD_S = 0.1;
const TICK_MS = 25;

type Deps = { now: () => number; click: (accent: boolean, when: number) => void };

/**
 * Clicks are scheduled ahead on the audio clock so JS timer jitter can't be
 * heard. start() must be called from a user gesture. onBeat gets the position
 * within the bar (0 = "raz").
 */
export function createMetronome(deps: Deps = { now: () => getAudio().currentTime, click: synthClick }) {
  let bpm = 100;
  let meter: Meter = 4;
  let nextBeat = 0;
  let nextT = 0;
  let timer: ReturnType<typeof setInterval> | undefined;
  let listener: (beat: number, accent: boolean) => void = () => {};
  const pending = new Set<ReturnType<typeof setTimeout>>();

  function tick() {
    const now = deps.now();
    if (nextT < now - LOOKAHEAD_S) nextT = now; // frozen app: skip, don't catch up
    for (const b of beatTimes(nextT, bpm, meter, nextBeat, now + LOOKAHEAD_S)) {
      deps.click(b.accent, b.t);
      const inBar = b.beat % meter;
      const id = setTimeout(
        () => {
          pending.delete(id);
          listener(inBar, b.accent);
        },
        Math.max(0, (b.t - now) * 1000),
      );
      pending.add(id);
      nextBeat = b.beat + 1;
      nextT = b.t + 60 / bpm;
    }
  }

  return {
    start() {
      if (timer !== undefined) return;
      nextBeat = 0;
      nextT = deps.now() + 0.05;
      timer = setInterval(tick, TICK_MS);
      tick();
    },
    stop() {
      clearInterval(timer);
      timer = undefined;
      pending.forEach(clearTimeout);
      pending.clear();
    },
    setBpm(n: number) {
      bpm = clampBpm(n);
    },
    setMeter(beatsPerBar: Meter) {
      meter = beatsPerBar;
      nextBeat = 0;
    },
    onBeat(fn: (beat: number, accent: boolean) => void) {
      listener = fn;
    },
  };
}
