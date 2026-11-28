<script lang="ts">
  import { getAudio, pluck } from "../audio/synth";
  import { load, save } from "../lib/storage";
  import { chordMidis, CHORDS } from "./chords";
  import Fretboard from "./Fretboard.svelte";

  const isId = (v: unknown): v is string => CHORDS.some((c) => c.id === v);

  let selected = $state(load("chord", "e", isId));
  let strum = $state(0);
  const current = $derived(CHORDS.find((c) => c.id === selected)!);

  function select(id: string) {
    selected = id;
    strum = 0;
    save("chord", id);
  }

  function play() {
    const start = getAudio().currentTime + 0.05; // getAudio inside the tap (iOS)
    chordMidis(current).forEach((midi, i) => pluck(midi, start + i * 0.07));
    strum++;
  }
</script>

<div class="chords">
  <h2>{current.name}</h2>
  <Fretboard frets={current.frets} fingers={current.fingers} barre={current.barre} {strum} />
  <p class="hint">Palce: 1 wskazujący, 2 środkowy, 3 serdeczny, 4 mały. × nie graj, ○ pusta struna.</p>
  <button class="play" onclick={play}>Zagraj</button>

  <div class="grid" role="group" aria-label="Wybór akordu">
    {#each CHORDS as c (c.id)}
      <button aria-pressed={c.id === selected} onclick={() => select(c.id)}>{c.name}</button>
    {/each}
  </div>
</div>

<style>
  .chords {
    display: flex;
    flex-direction: column;
    gap: var(--sp-3);
  }
  h2 {
    margin: 0;
    font-family: var(--f-display);
    font-weight: 600;
    font-size: var(--fs-xxl);
    line-height: 1;
    text-align: center;
  }
  .hint {
    margin: 0;
    color: var(--c-text-dim);
    font-size: var(--fs-sm);
  }
  button {
    min-height: var(--tap);
    border: 1px solid var(--c-line);
    border-radius: var(--r-sm);
    background: var(--c-panel);
    font-family: var(--f-display);
    font-weight: 600;
    font-size: var(--fs-lg);
    touch-action: manipulation;
  }
  .play {
    min-height: 56px;
    border-color: var(--c-led);
    border-radius: var(--r-md);
    background: var(--c-led);
    color: var(--c-on-led);
  }
  .grid {
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    gap: var(--sp-2);
    margin-top: var(--sp-2);
  }
  .grid button[aria-pressed="true"] {
    border-color: var(--c-led);
    background: var(--c-led-soft);
    color: var(--c-led);
  }
</style>
