<script lang="ts">
  import { load, save } from "../lib/storage";
  import Capo from "./Capo.svelte";
  import Chords from "./Chords.svelte";
  import Metronome from "./Metronome.svelte";
  import NoteGame from "./NoteGame.svelte";
  import Scene from "./Scene.svelte";

  const SECTIONS = [
    { id: "metronome", label: "Metronom" },
    { id: "chords", label: "Akordy" },
    { id: "game", label: "Gra" },
    { id: "capo", label: "Kapo" },
    { id: "scene", label: "Scena" },
  ] as const;
  type SectionId = (typeof SECTIONS)[number]["id"];

  const isSection = (v: unknown): v is SectionId => SECTIONS.some((s) => s.id === v);

  let section = $state<SectionId>(load("practice-section", "metronome", isSection));

  function select(id: SectionId) {
    section = id;
    save("practice-section", id);
  }
</script>

<div class="switcher" role="group" aria-label="Rodzaj ćwiczenia">
  {#each SECTIONS as s (s.id)}
    <button aria-pressed={section === s.id} onclick={() => select(s.id)}>{s.label}</button>
  {/each}
</div>

{#if section === "metronome"}
  <Metronome />
{:else if section === "chords"}
  <Chords />
{:else if section === "capo"}
  <Capo />
{:else if section === "scene"}
  <Scene />
{:else}
  <NoteGame />
{/if}

<style>
  .switcher {
    display: flex;
    gap: var(--sp-1);
    margin-bottom: var(--sp-5);
    padding: var(--sp-1);
    background: var(--c-surface);
    border-radius: var(--r-md);
  }
  button {
    flex: 1;
    min-width: 0;
    min-height: var(--tap);
    padding: 0;
    border: 0;
    border-radius: calc(var(--r-md) - var(--sp-1));
    background: transparent;
    color: var(--c-text-dim);
    font-family: var(--f-display);
    font-weight: 600;
    font-size: var(--fs-md);
  }
  button[aria-pressed="true"] {
    background: var(--c-panel);
    color: var(--c-led);
  }
</style>
