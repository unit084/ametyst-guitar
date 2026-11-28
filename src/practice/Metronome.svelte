<script lang="ts">
  import { onMount } from "svelte";
  import { getAudio } from "../audio/synth";
  import { load, save } from "../lib/storage";
  import { clampBpm, createMetronome, TapTempo, type Meter } from "./metronome";

  const METERS: { value: Meter; label: string }[] = [
    { value: 2, label: "2/4" },
    { value: 3, label: "3/4" },
    { value: 4, label: "4/4" },
    { value: 6, label: "6/8" },
  ];

  const isNumber = (v: unknown): v is number => typeof v === "number";
  const isMeter = (v: unknown): v is Meter => METERS.some((m) => m.value === v);

  let bpm = $state(clampBpm(load("metronome-bpm", 100, isNumber)));
  let meter = $state<Meter>(load("metronome-meter", 4, isMeter));
  let running = $state(false);
  let beat = $state(-1);
  let ring = $state<HTMLElement>();

  const metro = createMetronome();
  const taps = new TapTempo();

  metro.onBeat((inBar, accent) => {
    beat = inBar;
    const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const peak = accent ? 1.09 : 1.04;
    ring?.animate(
      [
        { opacity: accent ? 1 : 0.65, transform: reduced ? "none" : `scale(${peak})` },
        { opacity: 0, transform: "none" },
      ],
      { duration: Math.min(380, 54000 / bpm), easing: "ease-out" },
    );
  });

  function setBpm(n: number) {
    bpm = clampBpm(n);
    metro.setBpm(bpm);
    save("metronome-bpm", bpm);
  }

  function setMeter(m: Meter) {
    meter = m;
    beat = -1;
    metro.setMeter(m);
    save("metronome-meter", m);
  }

  function stop() {
    metro.stop();
    running = false;
    beat = -1;
  }

  function toggle() {
    if (running) return stop();
    getAudio(); // inside the tap, as iOS requires
    metro.setBpm(bpm);
    metro.setMeter(meter);
    metro.start();
    running = true;
  }

  function tap() {
    const n = taps.tap(performance.now());
    if (n !== null) setBpm(n);
  }

  onMount(() => stop);
</script>

<svelte:document onvisibilitychange={() => document.visibilityState === "hidden" && stop()} />

<div class="metro">
  <div class="face">
    <span class="ring" bind:this={ring} aria-hidden="true"></span>
    <output class="bpm" aria-label="Tempo">{bpm}</output>
    <span class="unit">BPM</span>
  </div>

  <div class="beats" aria-hidden="true">
    {#each { length: meter } as _, i}
      <span class="led" class:one={i === 0} class:on={i === beat}></span>
    {/each}
  </div>

  <div class="tempo">
    <button class="btn" aria-label="Zwolnij o 1 BPM" onclick={() => setBpm(bpm - 1)}>−</button>
    <input type="range" min="30" max="250" value={bpm} aria-label="Tempo w BPM" oninput={(e) => setBpm(+e.currentTarget.value)} />
    <button class="btn" aria-label="Przyspiesz o 1 BPM" onclick={() => setBpm(bpm + 1)}>+</button>
  </div>

  <div class="meters" role="group" aria-label="Metrum">
    {#each METERS as m (m.value)}
      <button class="btn" aria-pressed={meter === m.value} onclick={() => setMeter(m.value)}>{m.label}</button>
    {/each}
  </div>

  <div class="main-actions">
    <button class="btn tap" onpointerdown={tap} onkeydown={(e) => (e.key === "Enter" || e.key === " ") && !e.repeat && tap()}>Wystukaj tempo</button>
    <button class="btn go" onclick={toggle}>{running ? "Stop" : "Start"}</button>
  </div>

  <p class="hint">Nie słychać? Wyłącz tryb cichy w iPhonie.</p>
</div>

<style>
  .metro {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: var(--sp-4);
  }

  .face {
    position: relative;
    width: 220px;
    height: 220px;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    border-radius: 50%;
    border: 2px solid var(--c-line);
    background: radial-gradient(circle at 50% 35%, var(--c-panel), var(--c-surface) 70%);
  }
  .ring {
    position: absolute;
    inset: -2px;
    border-radius: 50%;
    border: 4px solid var(--c-led);
    box-shadow:
      0 0 28px 6px var(--c-led-glow),
      inset 0 0 28px 6px var(--c-led-glow);
    opacity: 0;
    pointer-events: none;
  }
  .bpm {
    font-family: var(--f-display);
    font-weight: 600;
    font-size: 6rem;
    line-height: 1;
    font-variant-numeric: tabular-nums;
  }
  .unit {
    color: var(--c-text-dim);
    font-family: var(--f-display);
  }

  .beats {
    display: flex;
    gap: var(--sp-3);
    min-height: 18px;
    align-items: center;
  }
  .led {
    width: 12px;
    height: 12px;
    border-radius: 50%;
    background: var(--c-line);
  }
  .led.one {
    width: 18px;
    height: 18px;
  }
  .led.on {
    background: var(--c-led);
    box-shadow: 0 0 10px 3px var(--c-led-glow);
  }

  .tempo,
  .meters,
  .main-actions {
    display: flex;
    align-items: center;
    gap: var(--sp-2);
    width: 100%;
  }
  .tempo input {
    flex: 1;
    min-width: 0;
    height: var(--tap);
    accent-color: var(--c-led);
  }

  .btn {
    min-height: var(--tap);
    min-width: var(--tap);
    border: 1px solid var(--c-line);
    border-radius: var(--r-sm);
    background: var(--c-panel);
    touch-action: manipulation; /* quick repeated taps must not zoom */
    -webkit-user-select: none;
    user-select: none;
  }
  .btn:active {
    border-color: var(--c-led);
  }
  .tempo .btn {
    font-size: var(--fs-lg);
  }
  .meters .btn {
    flex: 1;
    font-family: var(--f-display);
    font-size: var(--fs-lg);
  }
  .meters .btn[aria-pressed="true"] {
    border-color: var(--c-led);
    background: var(--c-led-soft);
    color: var(--c-led);
  }

  .main-actions .btn {
    flex: 1;
    min-height: 60px;
    border-radius: var(--r-md);
    font-family: var(--f-display);
    font-weight: 600;
    font-size: var(--fs-lg);
  }
  .main-actions .go {
    border-color: var(--c-led);
    background: var(--c-led);
    color: var(--c-on-led);
  }

  .hint {
    margin: 0;
    color: var(--c-text-dim);
    font-size: var(--fs-sm);
  }
</style>
