<script lang="ts">
  import { onDestroy, tick, untrack } from "svelte";
  import { isRisky, MIDI_MAX, MIDI_MIN, NAME_MAX, newTuning, saveCustom, type HeadstockStyle } from "../audio/customTunings";
  import { midiToName } from "../audio/notes";
  import { pluck } from "../audio/synth";
  import type { Tuning } from "../audio/tunings";
  import Headstock from "./Headstock.svelte";

  /** start: the tuning to edit, or the notes a new one begins from. */
  let {
    start,
    layout,
    onsaved,
    oncancel,
    onplay,
  }: {
    start: { existing: Tuning | null; strings: number[] };
    layout: HeadstockStyle;
    onsaved: (t: Tuning) => void;
    oncancel: () => void;
    onplay: () => void; // a tone is about to sound: the tuner must not listen to it
  } = $props();

  const NOTES = Array.from({ length: MIDI_MAX - MIDI_MIN + 1 }, (_, i) => MIDI_MIN + i);

  // The editor works on its own copy of what it was opened with.
  let name = $state(untrack(() => start.existing?.label ?? ""));
  let strings = $state(untrack(() => [...start.strings]));
  let selected = $state(0);
  let playing = $state<{ index: number; tap: number } | null>(null);
  let failed = $state(false);
  let picker = $state<HTMLDivElement>();

  let silence: (() => void) | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let taps = 0;

  const risky = $derived(new Set(strings.flatMap((m, i) => (isRisky(i, m) ? [i] : []))));

  function stopTone() {
    clearTimeout(timer);
    silence?.();
    silence = null;
    playing = null;
  }

  function sound(index: number) {
    stopTone();
    onplay();
    silence = pluck(strings[index]); // inside the tap, as iOS requires
    playing = { index, tap: ++taps };
    timer = setTimeout(() => (playing = null), 2000);
  }

  async function centre(behavior: ScrollBehavior) {
    await tick();
    const chosen = picker?.querySelector<HTMLElement>('[aria-checked="true"]');
    // Scroll the picker only, not the page behind the sheet.
    if (picker && chosen) picker.scrollTo({ left: chosen.offsetLeft - (picker.clientWidth - chosen.clientWidth) / 2, behavior });
  }

  function selectString(i: number) {
    selected = i;
    sound(i);
    void centre("smooth");
  }

  function selectNote(midi: number) {
    strings[selected] = midi;
    sound(selected);
    void centre("smooth");
  }

  function save(e: SubmitEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    const t = start.existing ? { id: start.existing.id, label: name.trim(), strings: [...strings] } : newTuning(name, strings);
    if (saveCustom(t)) onsaved(t);
    else failed = true;
  }

  $effect(() => {
    if (picker) void untrack(() => centre("instant"));
  });
  onDestroy(stopTone);
</script>

<form class="editor" onsubmit={save}>
  <label class="name">
    Nazwa, np. tytuł utworu
    <input type="text" bind:value={name} maxlength={NAME_MAX} autocomplete="off" />
  </label>

  <Headstock
    {strings}
    {layout}
    active={selected}
    ringing={false}
    tuned={new Set()}
    selectable={true}
    {playing}
    warn={risky}
    onselect={selectString}
  />

  <p class="which" id="note-label">Struna {6 - selected}: wybierz nutę</p>
  <div class="picker" bind:this={picker} role="radiogroup" aria-labelledby="note-label">
    {#each NOTES as midi (midi)}
      <button
        type="button"
        class="note"
        class:high={isRisky(selected, midi)}
        role="radio"
        aria-checked={strings[selected] === midi}
        onclick={() => selectNote(midi)}
      >
        {midiToName(midi)}
      </button>
    {/each}
  </div>

  {#each [...risky] as i (i)}
    <p class="risk" role="status">Struna {6 - i} ({midiToName(strings[i])}): Ryzyko zerwania struny.</p>
  {/each}
  {#if failed}
    <p class="risk" role="alert">Nie udało się zapisać strojenia w telefonie.</p>
  {/if}

  <div class="actions">
    <button type="button" onclick={oncancel}>Anuluj</button>
    <button type="submit" class="primary" disabled={!name.trim()}>Zapisz</button>
  </div>
</form>

<style>
  .editor {
    display: flex;
    flex-direction: column;
    gap: var(--sp-3);
  }
  .name {
    color: var(--c-text-dim);
    font-size: var(--fs-sm);
  }
  input {
    display: block;
    width: 100%;
    min-height: var(--tap);
    margin-top: var(--sp-1);
    padding: 0 var(--sp-3);
    border: 1px solid var(--c-line);
    border-radius: var(--r-sm);
    background: var(--c-bg);
    color: var(--c-text);
    font: inherit;
    font-size: 16px; /* below 16px iOS zooms the page on focus */
  }
  .which {
    margin: 0;
    text-align: center;
    color: var(--c-text-dim);
    font-size: var(--fs-sm);
  }

  .picker {
    position: relative;
    display: flex;
    align-items: center;
    gap: var(--sp-1);
    min-height: 68px;
    overflow-x: auto;
    overscroll-behavior-x: contain;
    scrollbar-width: none;
  }
  .picker::-webkit-scrollbar {
    display: none;
  }
  button {
    min-height: var(--tap);
    border: 1px solid var(--c-line);
    border-radius: var(--r-sm);
    background: var(--c-panel);
    touch-action: manipulation;
  }
  .note {
    flex: none;
    min-width: 52px;
    font-family: var(--f-display);
    font-weight: 600;
    font-size: var(--fs-md);
    color: var(--c-text-dim);
  }
  .note.high {
    color: var(--c-warn);
  }
  .note[aria-checked="true"] {
    min-width: 72px;
    min-height: 64px;
    border-color: var(--c-led);
    background: var(--c-led-soft);
    color: var(--c-text);
    font-size: var(--fs-xl);
  }

  .risk {
    margin: 0;
    color: var(--c-warn);
    font-size: var(--fs-sm);
    text-align: center;
  }

  .actions {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: var(--sp-2);
  }
  .actions button {
    min-height: 52px;
    border-radius: var(--r-md);
    font-family: var(--f-display);
    font-weight: 600;
    font-size: var(--fs-lg);
  }
  .primary {
    border-color: var(--c-led);
    background: var(--c-led);
    color: var(--c-on-led);
  }
  .primary:disabled {
    opacity: 0.45;
  }
</style>
