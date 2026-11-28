<script lang="ts">
  import { onDestroy } from "svelte";
  import { findTuning, loadHeadstock, rememberTuning } from "../audio/customTunings";
  import { createMic, type MicState } from "../audio/mic";
  import { midiToName } from "../audio/notes";
  import { PitchTracker, type PitchPhase } from "../audio/pitch";
  import { getAudio, pluck } from "../audio/synth";
  import { load, save } from "../lib/storage";
  import { burst } from "./particles";
  import Headstock from "./Headstock.svelte";
  import { InTuneTracker, computeReading, type Reading, type TunerMode } from "./reading";
  import { ReferenceHold } from "./reference";
  import { createScreenLock } from "./screenLock";
  import { displayCents, instruction, TraceBuffer } from "./trace";
  import TraceView from "./TraceView.svelte";
  import TuningSheet from "./TuningSheet.svelte";

  const MODES: { id: TunerMode; label: string }[] = [
    { id: "auto", label: "Auto" },
    { id: "manual", label: "Ręcznie" },
    { id: "chromatic", label: "Chromatyczny" },
  ];

  const isString = (v: unknown): v is string => typeof v === "string";
  const isMode = (v: unknown): v is TunerMode => MODES.some((m) => m.id === v);

  let mode = $state<TunerMode>(load("tuner-mode", "auto", isMode));
  let manualIndex = $state(0);
  let tuned = $state(new Set<number>());

  // A deleted own tuning falls back to standard.
  let tuning = $state.raw(findTuning(load("tuning", "standard", isString)));
  let headstock = $state(loadHeadstock());
  let sheetOpen = $state(false);

  const mic = createMic();
  // Keep the screen on while tuning (Safari 16.4+).
  const screenLock = createScreenLock(() => navigator.wakeLock?.request("screen"));
  let micState = $state<MicState>(mic.state());
  const offState = mic.onState((s) => {
    micState = s;
    if (s === "running") startLoop();
    else stopLoop();
    if (s === "running") screenLock.on();
    else screenLock.off();
  });

  let reading = $state<Reading | null>(null);
  let attack = $state(false); // a fresh pluck is settling: bubble shows "…"
  // After a note rings out, its last reading stays, dimmed, until the next
  // pluck or for HELD_MS — so the result does not vanish mid-glance. A palm
  // mute clears it at once.
  const HELD_MS = 3000;
  let held = $state<Reading | null>(null);
  let heldUntil = 0;
  // Nothing heard for a while with the mic on: an unplugged electric is very quiet.
  const QUIET_HINT_MS = 4000;
  let heardAt = 0;
  let quietHint = $state(false);
  let points = $state.raw<{ ageMs: number; cents: number | null }[]>([]);
  let fx: HTMLCanvasElement | undefined = $state();

  const buf = new Float32Array(4096);
  // Onset-aware: the sharp first ~250 ms of a pluck never reach the readout.
  const pitch = new PitchTracker();
  const tracker = new InTuneTracker();
  const trace = new TraceBuffer();
  const reference = new ReferenceHold();
  let raf = 0;

  // The reference tone of a tapped string.
  let playing = $state<{ index: number; tap: number } | null>(null);
  let silentHint = $state(false);
  let silence: (() => void) | null = null;
  let playTimer: ReturnType<typeof setTimeout> | undefined;
  let hintTimer: ReturnType<typeof setTimeout> | undefined;
  let taps = 0;

  function stopTone() {
    clearTimeout(playTimer);
    silence?.();
    silence = null;
    playing = null;
    reference.stop();
  }

  function playString(i: number) {
    stopTone();
    if (mode === "manual" && i !== manualIndex) pickString(i);
    getAudio(); // inside the tap, as iOS requires
    silence = pluck(tuning.strings[i]);
    playing = { index: i, tap: ++taps };
    reference.start(performance.now());
    tracker.update(null, 0); // a hold begun before the tap doesn't carry over
    playTimer = setTimeout(() => (playing = null), 2000);

    if (!load("tuner-silent-hint", false)) {
      save("tuner-silent-hint", true);
      silentHint = true;
      hintTimer = setTimeout(() => (silentHint = false), 6000);
    }
  }

  const level = (b: Float32Array) => Math.sqrt(b.reduce((sum, v) => sum + v * v, 0) / b.length);

  function frame(now: number) {
    raf = requestAnimationFrame(frame);
    let freq: number | null = null;
    let phase: PitchPhase = "idle";
    let muted = false;
    if (mic.read(buf)) {
      if (reference.holding(now, level(buf))) {
        // Bubble and trace stand still; nothing of the speaker's tone is kept.
        // After a reset the next frame with sound counts as a fresh pluck.
        pitch.reset();
        return;
      }
      // The player cut in with a real string: drop the reference.
      if (playing) stopTone();
      const u = pitch.update(buf, mic.sampleRate(), now);
      phase = u.phase;
      freq = u.freq; // only set once the pluck has settled
      muted = u.muted;
    }

    attack = phase === "attack";
    // During the attack: no reading, a gap in the trace, no in-tune timing.
    const next = freq == null ? null : computeReading(freq, mode, tuning, manualIndex);
    if (next || attack || muted) held = null;
    else if (reading && phase === "idle") {
      held = reading; // the note just rang out
      heldUntil = now + HELD_MS;
    } else if (held && now > heldUntil) held = null;
    if (phase !== "idle") heardAt = now;
    quietHint = now - heardAt > QUIET_HINT_MS;
    reading = next;
    trace.push(next?.cents ?? null, now);
    points = trace.points(now);

    // The key restarts the hold when the next string comes in over a ringing one.
    if (tracker.update(next?.cents ?? null, now, next ? `${next.stringIndex} ${next.label}${next.octave}` : undefined)) {
      if (next?.stringIndex != null) tuned = new Set(tuned).add(next.stringIndex);
      // Sparks from the middle of the bubble.
      if (fx) burst(fx, fx.clientWidth / 2, 40, getComputedStyle(fx).getPropertyValue("--c-ok").trim() || "#3ee28a");
    }
  }

  function startLoop() {
    heardAt = performance.now();
    if (!raf) raf = requestAnimationFrame(frame);
  }
  function stopLoop() {
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
    restart();
  }
  /** The target changed: old history and smoothing no longer apply. */
  function restart() {
    reading = null; // it was measured against the old target
    held = null;
    quietHint = false;
    attack = false;
    pitch.reset();
    trace.clear();
    points = [];
  }

  function startOver() {
    tuned = new Set();
    tracker.update(null, 0);
  }

  function openSheet() {
    stopTone();
    sheetOpen = true;
  }

  /** Own tunings changed: the current one may have been edited or deleted. */
  function refreshTuning() {
    const next = findTuning(tuning.id);
    if (next.id !== tuning.id || next.strings.join() !== tuning.strings.join()) pickTuning(next.id);
    else tuning = next;
  }

  function pickTuning(id: string) {
    stopTone();
    tuning = findTuning(id);
    save("tuning", tuning.id);
    rememberTuning(tuning.id);
    startOver();
    restart();
  }

  function pickMode(m: TunerMode) {
    mode = m;
    save("tuner-mode", m);
    restart();
  }

  function pickString(i: number) {
    manualIndex = i;
    restart();
  }

  onDestroy(() => {
    offState();
    stopLoop();
    screenLock.off();
    stopTone();
    clearTimeout(hintTimer);
    mic.stop();
  });

  // What the bubble, plate and headstock show: the live reading, else the held one.
  const shown = $derived(reading ?? held);
  const isHeld = $derived(reading == null && held != null);
  const advice = $derived(instruction(shown?.cents ?? null));
  const activeString = $derived(
    mode === "chromatic" ? null : mode === "manual" ? manualIndex : (shown?.stringIndex ?? null),
  );
</script>

<!-- The system drops the wake lock whenever the page is hidden. -->
<svelte:document onvisibilitychange={() => document.visibilityState === "visible" && screenLock.refresh()} />

<div class="tuner">
  <button class="current" aria-haspopup="dialog" onclick={openSheet}>
    <span class="current-name">{tuning.label}</span>
    <span class="current-notes">{tuning.strings.map((m) => midiToName(m).replace(/-?\d+$/, "")).join(" ")}</span>
    <span class="chevron" aria-hidden="true">▾</span>
    <span class="visually-hidden">, zmień strojenie</span>
  </button>

  <div class="modes" role="radiogroup" aria-label="Tryb">
    {#each MODES as m (m.id)}
      <button class="seg" role="radio" aria-checked={m.id === mode} class:on={m.id === mode} onclick={() => pickMode(m.id)}>
        {m.label}
      </button>
    {/each}
  </div>

  <div class="stage">
    <div class="meter {advice.tone ?? 'idle'}" class:held={isHeld}>
      <div class="bubble" class:wide={shown && displayCents(shown.cents).length > 3}>
        <span class="cents">{shown ? displayCents(shown.cents) : attack ? "…" : "–"}</span>
        {#if advice.tone === "ok"}<span class="check" aria-hidden="true">✓</span>{/if}
      </div>
      <p class="word" aria-live="polite">{advice.label ?? (micState !== "running" ? "" : attack ? "Słucham…" : mode === "manual" ? "Wybierz strunę i zagraj" : "Zagraj strunę")}</p>
    </div>

    <div class="history">
      <span class="sign flat" aria-hidden="true">♭</span>
      <TraceView {points} held={isHeld ? held!.cents : null} />
      <span class="sign sharp" aria-hidden="true">♯</span>
      <div class="plate {advice.tone ?? 'idle'}" class:held={isHeld} aria-label="Nuta">
        <span class="letter">{shown?.label ?? "–"}</span>
        {#if mode === "chromatic" && shown}<span class="octave">{shown.octave}</span>{/if}
      </div>
    </div>

    <canvas class="fx" bind:this={fx} aria-hidden="true"></canvas>
    {#if silentHint}
      <p class="silent" role="status">Nie słychać? Wyłącz tryb cichy w iPhonie.</p>
    {:else if quietHint && micState === "running" && !playing}
      <p class="silent quiet" role="status">Elektryk bez wzmacniacza gra cicho — przyłóż telefon blisko korpusu lub podłącz wzmacniacz.</p>
    {/if}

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

  <div class="neck">
    <Headstock
      strings={tuning.strings}
      active={activeString}
      ringing={reading != null || attack}
      {tuned}
      selectable={mode === "manual"}
      {playing}
      onselect={playString}
      layout={headstock}
    />
    <!-- Beside the headstock, so it is reachable without scrolling. -->
    {#if tuned.size}
      <button class="secondary again" onclick={startOver}>Od nowa</button>
    {/if}
  </div>
</div>

{#if sheetOpen}
  <TuningSheet
    current={tuning}
    layout={headstock}
    onpick={pickTuning}
    onlayout={(style) => (headstock = style)}
    onclose={() => (sheetOpen = false)}
    onchanged={refreshTuning}
    onplay={() => reference.start(performance.now())}
  />
{/if}

<style>
  .tuner {
    display: flex;
    flex-direction: column;
    gap: var(--sp-2);
  }

  /* Header of the tuner: the current tuning, tap to change. */
  .current {
    min-height: var(--tap);
    display: flex;
    align-items: center;
    gap: var(--sp-3);
    padding: 0 var(--sp-3);
    border: 1px solid var(--c-line);
    border-radius: var(--r-md);
    background: var(--c-surface);
    text-align: left;
  }
  .current-name {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
    font-family: var(--f-display);
    font-weight: 600;
    font-size: var(--fs-lg);
  }
  .current-notes {
    flex: none;
    color: var(--c-text-dim);
    font-size: var(--fs-sm);
    letter-spacing: 0.06em;
  }
  .chevron {
    color: var(--c-led);
  }
  .visually-hidden {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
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
    min-height: 188px;
  }

  .fx {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    pointer-events: none;
  }

  /* Shared by bubble, plate and trace: far, near, in tune. */
  .idle {
    --tone: var(--c-line);
  }
  .far {
    --tone: var(--c-warn);
  }
  .near {
    --tone: var(--c-led);
  }
  .ok {
    --tone: var(--c-ok);
  }

  .meter {
    display: grid;
    grid-template-columns: 1fr auto 1fr;
    align-items: center;
    gap: var(--sp-3);
  }
  .bubble {
    grid-column: 2;
    position: relative;
    width: 80px;
    height: 80px;
    display: grid;
    place-items: center;
    border: 3px solid var(--tone);
    border-radius: 50%;
    background: var(--c-surface);
    box-shadow: 0 0 22px -4px var(--tone);
    transition: border-color var(--dur-fast) linear;
  }
  .cents {
    font-family: var(--f-display);
    font-weight: 600;
    font-size: 2.5rem;
    font-variant-numeric: tabular-nums;
  }
  .bubble.wide .cents {
    font-size: 1.9rem;
  }
  .check {
    position: absolute;
    right: -4px;
    bottom: -2px;
    width: 28px;
    height: 28px;
    display: grid;
    place-items: center;
    border-radius: 50%;
    background: var(--c-ok);
    color: var(--c-bg);
    font-weight: 700;
  }
  .word {
    margin: 0;
    font-family: var(--f-display);
    font-weight: 600;
    font-size: var(--fs-xl);
    line-height: 1.1;
  }
  .idle .word {
    font-size: var(--fs-md);
    color: var(--c-text-dim);
  }

  /* Taller phones get a longer history; short ones keep the headstock in view. */
  .history {
    position: relative;
    height: clamp(104px, calc(100dvh - var(--safe-top) - var(--safe-bottom) - 650px), 220px);
    margin-top: var(--sp-1);
  }
  .sign {
    position: absolute;
    top: 50%;
    transform: translateY(-50%);
    font-size: var(--fs-xl);
    color: var(--c-text-faint);
  }
  .flat {
    left: 0;
  }
  .sharp {
    right: 0;
  }

  .plate {
    position: absolute;
    left: 50%;
    bottom: 0;
    transform: translateX(-50%);
    background: var(--c-bg);
    min-width: 72px;
    padding: 0 var(--sp-3);
    border: 2px solid var(--tone);
    border-radius: var(--r-md);
    text-align: center;
    font-family: var(--f-display);
    font-weight: 600;
    line-height: 1.15;
  }
  .letter {
    font-size: 2rem;
  }
  .octave {
    margin-left: 2px;
    font-size: var(--fs-md);
    color: var(--c-text-dim);
  }

  .neck {
    position: relative;
  }
  /* The last reading of a note that has rung out. */
  .meter.held,
  .plate.held {
    opacity: 0.45;
    transition: opacity var(--dur-med) var(--ease-out);
  }
  /* Floats over the trace (frozen while a tone plays) for a few seconds, once. */
  .silent {
    position: absolute;
    z-index: 3;
    bottom: 56px;
    left: 0;
    right: 0;
    margin: 0;
    padding: var(--sp-2) var(--sp-3);
    border: 1px solid var(--c-line);
    border-radius: var(--r-md);
    background: var(--c-surface);
    color: var(--c-text-dim);
    font-size: var(--fs-sm);
    text-align: center;
    pointer-events: none;
  }
  .again {
    position: absolute;
    right: 0;
    bottom: var(--sp-5);
    padding: 0 var(--sp-3);
    background: var(--c-bg);
    white-space: nowrap;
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
</style>
