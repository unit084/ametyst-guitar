<script lang="ts">
  import type { SavedTone } from "./saved";

  let {
    items,
    onopen,
    ondelete,
  }: { items: SavedTone[]; onopen: (s: SavedTone) => void; ondelete: (id: string) => void } = $props();

  let confirming = $state<string | null>(null);

  const date = (iso: string) => new Date(iso).toLocaleDateString("pl-PL", { day: "numeric", month: "short" });
</script>

<section class="saved" aria-labelledby="saved-h">
  <h2 id="saved-h">Moje brzmienia</h2>
  {#if items.length === 0}
    <p class="empty">Zapisane brzmienia pojawią się tutaj. Dobierz brzmienie i naciśnij „Zapisz”.</p>
  {:else}
    <ul>
      {#each items as s (s.id)}
        <li>
          <button class="open" onclick={() => onopen(s)}>
            <span class="title">{s.result.song}</span>
            <span class="meta">{s.result.artist}{s.result.part ? `, ${s.result.part}` : ""}, {date(s.savedAt)}</span>
          </button>
          <span class="pct" aria-label="Dokładność {s.result.accuracy.overall} procent">{s.result.accuracy.overall}%</span>
          {#if confirming === s.id}
            <button class="del sure" onclick={() => ondelete(s.id)}>Usuń na stałe</button>
          {:else}
            <button class="del" aria-label="Usuń {s.result.song}" onclick={() => (confirming = s.id)}>Usuń</button>
          {/if}
        </li>
      {/each}
    </ul>
  {/if}
</section>

<style>
  h2 {
    margin: 0 0 var(--sp-2);
    font-family: var(--f-display);
    font-weight: 600;
    font-size: var(--fs-lg);
  }
  .empty {
    margin: 0;
    font-size: var(--fs-sm);
    color: var(--c-text-dim);
  }
  ul {
    list-style: none;
    margin: 0;
    padding: 0;
  }
  li {
    display: grid;
    grid-template-columns: 1fr auto auto;
    align-items: center;
    gap: var(--sp-2);
    border-top: 1px solid var(--c-line);
  }
  li:first-child {
    border-top: 0;
  }
  .open {
    min-height: 56px;
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    justify-content: center;
    padding: var(--sp-2) 0;
    border: 0;
    background: transparent;
    text-align: left;
    min-width: 0;
  }
  .title {
    font-weight: 600;
    max-width: 100%;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .meta {
    font-size: var(--fs-sm);
    color: var(--c-text-dim);
  }
  .pct {
    font-family: var(--f-display);
    font-weight: 600;
    color: var(--c-led);
    font-variant-numeric: tabular-nums;
  }
  .del {
    min-height: var(--tap);
    padding: 0 var(--sp-2);
    border: 0;
    background: transparent;
    color: var(--c-text-faint);
    font-size: var(--fs-sm);
  }
  .del.sure {
    color: var(--c-warn);
  }
</style>
