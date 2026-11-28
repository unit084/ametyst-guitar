<script lang="ts">
  import { midiToName } from "../audio/notes";

  type Props = {
    strings: number[]; // MIDI, string 6 → 1
    active: number | null; // index currently heard / selected
    tuned: Set<number>;
    selectable: boolean;
    onselect: (index: number) => void;
  };
  let { strings, active, tuned, selectable, onselect }: Props = $props();

  const letter = (midi: number) => midiToName(midi).replace(/-?\d+$/, "");
</script>

<div class="row" role={selectable ? "radiogroup" : "list"} aria-label="Struny">
  {#each strings as midi, i (i)}
    <button
      class="str"
      class:active={active === i}
      class:tuned={tuned.has(i)}
      role={selectable ? "radio" : "listitem"}
      aria-checked={selectable ? active === i : undefined}
      aria-label="Struna {6 - i}: {midiToName(midi)}{tuned.has(i) ? ', nastrojona' : ''}"
      disabled={!selectable}
      onclick={() => onselect(i)}
    >
      <span class="num">{6 - i}</span>
      <span class="name">{letter(midi)}</span>
      <span class="dot" aria-hidden="true"></span>
    </button>
  {/each}
</div>

<style>
  .row {
    display: grid;
    grid-template-columns: repeat(6, 1fr);
    gap: var(--sp-2);
  }

  .str {
    min-height: 64px;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 2px;
    padding: var(--sp-2) 0;
    border: 1px solid var(--c-line);
    border-radius: var(--r-md);
    background: var(--c-surface);
    color: var(--c-text-dim);
    transition:
      border-color var(--dur-med) var(--ease-out),
      color var(--dur-med) var(--ease-out),
      background var(--dur-med) var(--ease-out);
  }
  .str:disabled {
    opacity: 1;
    cursor: default;
  }

  .num {
    font-size: var(--fs-xs);
    color: var(--c-text-faint);
  }

  .name {
    font-family: var(--f-display);
    font-weight: 600;
    font-size: var(--fs-lg);
    line-height: 1;
  }

  .dot {
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: var(--c-line);
    transition:
      background var(--dur-med) var(--ease-out),
      box-shadow var(--dur-med) var(--ease-out);
  }

  .str.active {
    border-color: var(--c-led);
    color: var(--c-text);
    background: var(--c-panel);
  }
  .str.active .dot {
    background: var(--c-led);
    box-shadow: 0 0 8px 1px var(--c-led-glow);
  }

  .str.tuned .dot {
    background: var(--c-ok);
    box-shadow: 0 0 8px 1px var(--c-ok-glow);
  }
  .str.tuned:not(.active) {
    color: var(--c-text);
  }
</style>
