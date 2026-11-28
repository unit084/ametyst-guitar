<script lang="ts">
  import { onDestroy } from "svelte";
  import { createMic, type MicState } from "../audio/mic";
  import { PitchSmoother, detectPitch } from "../audio/pitch";
  import { IN_TUNE_CENTS, TUNINGS } from "../audio/tunings";
  import { load, save } from "../lib/storage";
  import { burst } from "./particles";
  import { InTuneTracker, computeReading, formatOffset, type Reading, type TunerMode } from "./reading";
  import StringRow from "./StringRow.svelte";
  import TunerDial from "./TunerDial.svelte";

  const MODES: { id: TunerMode; label: string }[] = [
    { id: "auto", label: "Auto" },
    { id: "manual", label: "Ręcznie" },
    { id: "chromatic", label: "Chromatyczny" },
  ];

  const isTuningId = (v: unknown): v is string => typeof v === "string" && TUNINGS.some((t) => t.id === v);
  const isMode = (v: unknown): v is TunerMode => MODES.some((m) => m.id === v);

  let tuningId = $state(load("tuning", "standard", isTuningId));
  let mode = $state<TunerMode>(load("tuner-mode", "auto", isMode));
  let manualIndex = $state(0);
  let tuned = $state(new Set<number>());

  const tuning = $derived(TUNINGS.find((t) => t.id === tuningId) ?? TUNINGS[0]);

  const mic = createMic();
  let micState = $state<MicState>(mic.state());
  const offState = mic.onState((s) => {
    micState = s;
    if (s === "running") startLoop();
    else stopLoop();
    if (s === "running") void lockScreen();
    else releaseScreen();
  });

  let reading = $state<Reading | null>(null);
  let needle = $state(0);
  let inTune = $state(false);
  let flash = $state(0);
  let fx: HTMLCanvasElement | undefined = $state();
  let dialBox: HTMLDivElement | undefined = $state();

  const buf = new Float32Array(4096);
  const smoother = new PitchSmoother();
  const tracker = new InTuneTracker();
  let raf = 0;

  function frame(now: number) {
    raf = requestAnimationFrame(frame);
    let freq: number | null = null;
    if (mic.read(buf)) {
      const r = detectPitch(buf, mic.sampleRate());
      freq = smoother.push(r?.freq ?? null, now);
    }

    if (freq == null) {
      reading = null;
      inTune = false;
      tracker.update(null, now);
      needle += (0 - needle) * 0.12;
      return;
    }

    const next = computeReading(freq, mode, tuning, manualIndex);
    reading = next;
    inTune = Math.abs(next.cents) < IN_TUNE_CENTS;
    const target = Math.max(-50, Math.min(50, next.cents));
    needle += (target - needle) * 0.3;

    if (tracker.update(next.cents, now)) {
      flash += 1;
      if (next.stringIndex != null) tuned = new Set(tuned).add(next.stringIndex);
      if (fx && dialBox) {
        const w = dialBox.clientWidth;
        burst(fx, w / 2, w * (14 / 320), getComputedStyle(fx).getPropertyValue("--c-ok").trim() || "#3ee28a");
      }
    }
  }

  function startLoop() {
    if (!raf) raf = requestAnimationFrame(frame);
  }
  function stopLoop() {
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
    reading = null;
    inTune = false;
    smoother.reset();
  }

  // Keep the screen on while tuning (Safari 16.4+). Best effort.
  let wake: { release(): Promise<void> } | null = null;
  async function lockScreen() {
    try {
      wake = (await (navigator as Navigator & { wakeLock?: { request(t: "screen"): Promise<{ release(): Promise<void> }> } }).wakeLock?.request("screen")) ?? null;
    } catch {
      wake = null;
    }
  }
  function releaseScreen() {
    void wake?.release().catch(() => {});
    wake = null;
  }

  function pickTuning(id: string) {
    tuningId = id;
    save("tuning", id);
    tuned = new Set();
    smoother.reset();
  }

  function pickMode(m: TunerMode) {
    mode = m;
    save("tuner-mode", m);
    smoother.reset();
  }

  function pickString(i: number) {
    manualIndex = i;
  }

  onDestroy(() => {
    offState();
    stopLoop();
    releaseScreen();
    mic.stop();
  });

  const hint = $derived.by(() => {
    if (!reading) return micState === "running" ? "Zagraj strunę" : "";
    if (inTune) return "Czysto";
    if (mode === "chromatic") return reading.cents < 0 ? "Za nisko" : "Za wysoko";
    return reading.cents < 0 ? "Za nisko — dokręć" : "Za wysoko — popuść";
  });

  const activeString = $derived(mode === "manual" ? manualIndex : (reading?.stringIndex ?? null));
  const live = $derived(micState === "running" && reading != null);
</script>

<div class="tuner">
  <div class="tunings" role="radiogroup" aria-label="Strojenie">
    {#each TUNINGS as t (t.id)}
      <button class="chip" role="radio" aria-checked={t.id === tuningId} class:on={t.id === tuningId} onclick={() => pickTuning(t.id)}>
        {t.label}
      </button>
    {/each}
  </div>

  <div class="modes" role="radiogroup" aria-label="Tryb">
    {#each MODES as m (m.id)}
      <button class="seg" role="radio" aria-checked={m.id === mode} class:on={m.id === mode} onclick={() => pickMode(m.id)}>
        {m.label}
      </button>
    {/each}
  </div>

  <div class="stage" bind:this={dialBox}>
    <TunerDial {needle} {live} {inTune} {flash} />
    <canvas class="fx" bind:this={fx} aria-hidden="true"></canvas>

    <div class="readout" class:live class:in-tune={inTune} aria-live="polite">
      {#if reading}
        <div class="note">
          <span class="letter">{reading.label}</span><span class="octave">{reading.octave}</span>
        </div>
        <div class="cents">{formatOffset(reading.cents)}</div>
      {:else}
        <div class="note idle"><span class="letter">–</span></div>
        <div class="cents">&nbsp;</div>
      {/if}
      <div class="hint">{hint}</div>
    </div>

    {#if micState !== "running"}
      <div class="overlay">
        {#if micState === "idle" || micState === "starting"}
          <button class="primary" onclick={() => mic.start()} disabled={micState === "starting"}>
            {micState === "starting" ? "Uruchamiam…" : "Włącz stroik"}
          </button>
          <p class="note-small">Stroik słucha przez mikrofon. Dźwięk nie opuszcza telefonu.</p>
        {:else if micState === "suspended"}
          <button class="primary" onclick={() => mic.resume()}>Wznów</button>
          <p class="note-small">iOS wstrzymał mikrofon po zablokowaniu ekranu lub zmianie aplikacji.</p>
        {:else if micState === "denied"}
          <p class="msg">Brak dostępu do mikrofonu.</p>
          <p class="note-small">Włącz go w Ustawienia › Aplikacje › Safari › Mikrofon (albo „aA” w pasku adresu › Ustawienia witryny), potem spróbuj ponownie.</p>
          <button class="secondary" onclick={() => mic.start()}>Spróbuj ponownie</button>
        {:else if micState === "unsupported"}
          <p class="msg">Ta przeglądarka nie udostępnia mikrofonu.</p>
          <p class="note-small">Otwórz stronę w Safari na iPhonie.</p>
        {:else}
          <p class="msg">Nie udało się uruchomić mikrofonu.</p>
          <p class="note-small">Mikrofon może być zajęty przez inną aplikację, np. rozmowę lub nagrywanie.</p>
          <button class="secondary" onclick={() => mic.start()}>Spróbuj ponownie</button>
        {/if}
      </div>
    {/if}
  </div>

  <StringRow strings={tuning.strings} active={mode === "chromatic" ? null : activeString} {tuned} selectable={mode === "manual"} onselect={pickString} />
  {#if mode === "manual"}
    <p class="note-small center">Wybierz strunę, którą stroisz.</p>
  {/if}
</div>

<style>
  .tuner {
    display: flex;
    flex-direction: column;
    gap: var(--sp-4);
  }

  .tunings {
    display: flex;
    gap: var(--sp-2);
    overflow-x: auto;
    scrollbar-width: none;
    margin: 0 calc(-1 * var(--sp-4));
    padding: 0 var(--sp-4);
  }
  .tunings::-webkit-scrollbar {
    display: none;
  }

  .chip {
    flex: none;
    min-height: var(--tap);
    padding: 0 var(--sp-3);
    border: 1px solid var(--c-line);
    border-radius: 999px;
    background: transparent;
    color: var(--c-text-dim);
    font-size: var(--fs-sm);
    white-space: nowrap;
  }
  .chip.on {
    border-color: var(--c-led);
    color: var(--c-text);
    background: var(--c-led-soft);
  }

  .modes {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    padding: 3px;
    border-radius: var(--r-md);
    background: var(--c-surface);
  }
  .seg {
    min-height: var(--tap);
    border: 0;
    border-radius: calc(var(--r-md) - 3px);
    background: transparent;
    color: var(--c-text-dim);
    font-size: var(--fs-sm);
  }
  .seg.on {
    background: var(--c-panel);
    color: var(--c-text);
  }

  .stage {
    position: relative;
    padding-top: var(--sp-2);
  }

  .fx {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    pointer-events: none;
  }

  .readout {
    margin-top: -72px;
    text-align: center;
    color: var(--c-text-faint);
    transition: color var(--dur-med) var(--ease-out);
  }
  .readout.live {
    color: var(--c-text);
  }
  .readout.live.in-tune .letter {
    color: var(--c-ok);
    text-shadow: 0 0 24px var(--c-ok-glow);
  }

  .note {
    font-family: var(--f-display);
    font-weight: 600;
    line-height: 0.9;
  }
  .letter {
    font-size: 5.5rem;
    transition:
      color var(--dur-med) var(--ease-out),
      text-shadow var(--dur-med) var(--ease-out);
  }
  .octave {
    font-size: var(--fs-xl);
    color: var(--c-text-dim);
    margin-left: 2px;
  }

  .cents {
    font-family: var(--f-display);
    font-size: var(--fs-lg);
    font-variant-numeric: tabular-nums;
    color: var(--c-text-dim);
  }

  .hint {
    min-height: 1.5em;
    margin-top: var(--sp-1);
    font-size: var(--fs-sm);
    color: var(--c-text-dim);
  }

  .overlay {
    position: absolute;
    inset: 0;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: var(--sp-2);
    padding: var(--sp-4);
    text-align: center;
    background: radial-gradient(closest-side, var(--c-scrim), var(--c-scrim-soft));
    border-radius: var(--r-lg);
  }

  .primary {
    min-height: 52px;
    padding: 0 var(--sp-6);
    border: 0;
    border-radius: 999px;
    background: var(--c-led);
    color: var(--c-on-led);
    font-family: var(--f-display);
    font-weight: 600;
    font-size: var(--fs-lg);
    box-shadow: 0 0 24px var(--c-led-glow);
  }
  .primary:disabled {
    opacity: 0.6;
  }

  .secondary {
    min-height: var(--tap);
    padding: 0 var(--sp-5);
    border: 1px solid var(--c-led);
    border-radius: 999px;
    background: transparent;
    color: var(--c-led);
  }

  .msg {
    margin: 0;
    font-weight: 600;
  }

  .note-small {
    margin: 0;
    max-width: 32ch;
    font-size: var(--fs-sm);
    color: var(--c-text-dim);
  }
  .center {
    align-self: center;
    text-align: center;
  }
</style>
