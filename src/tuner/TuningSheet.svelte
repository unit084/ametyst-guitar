<script lang="ts">
  import { allTunings, deleteCustom, recentTunings, saveHeadstock, type HeadstockStyle } from "../audio/customTunings";
  import { midiToName } from "../audio/notes";
  import type { Tuning } from "../audio/tunings";
  import TuningEditor from "./TuningEditor.svelte";

  let {
    current,
    layout,
    onpick,
    onlayout,
    onclose,
    onchanged,
    onplay,
  }: {
    current: Tuning;
    layout: HeadstockStyle;
    onpick: (id: string) => void;
    onlayout: (style: HeadstockStyle) => void;
    onclose: () => void;
    onchanged: () => void; // own tunings were saved or deleted
    onplay: () => void;
  } = $props();

  const LAYOUTS: { id: HeadstockStyle; label: string }[] = [
    { id: "inline", label: "6 w rzędzie" },
    { id: "split", label: "3+3" },
  ];
  const OWN = "custom-"; // id prefix of the player's tunings

  let all = $state.raw(allTunings());
  let recent = $state.raw(recentTunings());
  let editing = $state.raw<{ existing: Tuning | null; strings: number[] } | null>(null);
  let doomed = $state<string | null>(null); // waiting for the second tap

  const builtIn = $derived(all.filter((t) => !t.id.startsWith(OWN)));
  const own = $derived(all.filter((t) => t.id.startsWith(OWN)));
  const letter = (midi: number) => midiToName(midi).replace(/-?\d+$/, "");

  function reload() {
    onchanged(); // first: it may switch tunings, which changes the recent list
    all = allTunings();
    recent = recentTunings();
  }

  function chooseLayout(style: HeadstockStyle) {
    saveHeadstock(style);
    onlayout(style);
  }

  function remove(t: Tuning) {
    if (doomed !== t.id) {
      doomed = t.id;
      return;
    }
    deleteCustom(t.id);
    doomed = null;
    reload();
  }

  function saved(t: Tuning) {
    const isNew = !editing?.existing;
    editing = null;
    if (isNew) {
      // A new tuning is what the player wants to tune to next.
      onpick(t.id);
      onclose();
    } else {
      reload(); // re-applies the current tuning if that is the one edited
    }
  }
</script>

<svelte:window onkeydown={(e) => e.key === "Escape" && (editing ? (editing = null) : onclose())} />

{#snippet row(t: Tuning)}
  <button class="row" aria-current={t.id === current.id ? "true" : undefined} onclick={() => (onpick(t.id), onclose())}>
    <span class="title">{t.label}</span>
    <span class="check" aria-hidden="true">{t.id === current.id ? "✓" : ""}</span>
    <span class="notes" aria-label={t.strings.map(midiToName).join(" ")}>
      {#each t.strings as midi, i (i)}<span>{letter(midi)}</span>{/each}
    </span>
  </button>
{/snippet}

<div class="backdrop" role="presentation" onclick={onclose}></div>
<div class="sheet" role="dialog" aria-modal="true" aria-labelledby="tunings-title">
  <div class="head">
    <h2 id="tunings-title">{editing ? (editing.existing ? "Edytuj strojenie" : "Nowe strojenie") : "Strojenia"}</h2>
    <button class="text-btn" onclick={onclose}>Zamknij</button>
  </div>

  {#if editing}
    <TuningEditor start={editing} {layout} onsaved={saved} oncancel={() => (editing = null)} {onplay} />
  {:else}
    <div class="layouts" role="radiogroup" aria-label="Główka gitary">
      {#each LAYOUTS as l (l.id)}
        <button role="radio" aria-checked={layout === l.id} onclick={() => chooseLayout(l.id)}>{l.label}</button>
      {/each}
    </div>

    {#if recent.length}
      <h3>Ostatnie</h3>
      <ul>
        {#each recent as t (t.id)}<li>{@render row(t)}</li>{/each}
      </ul>
    {/if}

    <h3>Wbudowane</h3>
    <ul>
      {#each builtIn as t (t.id)}<li>{@render row(t)}</li>{/each}
    </ul>

    <h3>Własne</h3>
    {#if own.length}
      <ul>
        {#each own as t (t.id)}
          <li>
            {@render row(t)}
            <div class="manage">
              <button onclick={() => (editing = { existing: t, strings: t.strings })} aria-label="Edytuj {t.label}">Edytuj</button>
              {#if doomed === t.id}
                <button onclick={() => (doomed = null)}>Anuluj</button>
                <button class="danger" onclick={() => remove(t)}>Na pewno usunąć?</button>
              {:else}
                <button class="danger" onclick={() => remove(t)} aria-label="Usuń {t.label}">Usuń</button>
              {/if}
            </div>
          </li>
        {/each}
      </ul>
    {:else}
      <p class="empty">Zapisz strój ulubionego utworu, żeby mieć go pod ręką.</p>
    {/if}

    <button class="new" onclick={() => (editing = { existing: null, strings: current.strings })}>+ Nowe strojenie</button>
  {/if}
</div>

<style>
  .backdrop {
    position: fixed;
    inset: 0;
    z-index: 20;
    background: rgb(0 0 0 / 0.55);
  }
  .sheet {
    position: fixed;
    z-index: 21;
    left: 50%;
    bottom: 0;
    transform: translateX(-50%);
    width: 100%;
    max-width: var(--col-max);
    max-height: calc(100dvh - var(--safe-top) - var(--sp-4));
    overflow-y: auto;
    overscroll-behavior: contain;
    padding: var(--sp-3) var(--sp-4) calc(var(--safe-bottom) + var(--sp-5));
    background: var(--c-surface);
    border-radius: var(--r-lg) var(--r-lg) 0 0;
    border-top: 1px solid var(--c-line);
  }
  .head {
    display: flex;
    align-items: center;
    justify-content: space-between;
  }
  h2 {
    margin: 0;
    font-family: var(--f-display);
    font-weight: 600;
    font-size: var(--fs-lg);
  }
  h3 {
    margin: var(--sp-4) 0 var(--sp-2);
    font-family: var(--f-display);
    font-weight: 600;
    font-size: var(--fs-md);
    color: var(--c-text-dim);
  }
  ul {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: var(--sp-2);
  }
  button {
    min-height: var(--tap);
    border: 1px solid var(--c-line);
    border-radius: var(--r-sm);
    background: var(--c-panel);
    touch-action: manipulation;
  }
  .text-btn {
    border: 0;
    background: transparent;
    color: var(--c-led);
  }

  .layouts {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: var(--sp-2);
    margin-top: var(--sp-2);
  }
  .layouts button[aria-checked="true"] {
    border-color: var(--c-led);
    background: var(--c-led-soft);
  }

  .row {
    width: 100%;
    display: grid;
    grid-template-columns: 1fr auto;
    gap: var(--sp-1) var(--sp-2);
    padding: var(--sp-2) var(--sp-3);
    border-radius: var(--r-md);
    text-align: left;
  }
  .row[aria-current] {
    border-color: var(--c-led);
    background: var(--c-led-soft);
  }
  .title {
    overflow-wrap: anywhere;
  }
  .check {
    color: var(--c-led);
    font-weight: 700;
  }
  .notes {
    grid-column: 1 / -1;
    display: flex;
    gap: var(--sp-1);
  }
  .notes span {
    min-width: 30px;
    padding: 1px 0;
    border-radius: var(--r-sm);
    background: var(--c-bg);
    font-family: var(--f-display);
    font-weight: 600;
    font-size: var(--fs-sm);
    text-align: center;
  }

  .manage {
    display: flex;
    justify-content: flex-end;
    gap: var(--sp-2);
    margin-top: var(--sp-1);
  }
  .manage button {
    padding: 0 var(--sp-3);
    font-size: var(--fs-sm);
  }
  .danger {
    color: var(--c-warn);
  }
  .empty {
    margin: 0;
    color: var(--c-text-dim);
    font-size: var(--fs-sm);
  }
  .new {
    width: 100%;
    margin-top: var(--sp-4);
    min-height: 52px;
    border-color: var(--c-led);
    border-radius: var(--r-md);
    color: var(--c-led);
    font-family: var(--f-display);
    font-weight: 600;
    font-size: var(--fs-lg);
  }
</style>
