<script lang="ts">
  import { onMount } from "svelte";
  import { flip } from "svelte/animate";
  import { findDef } from "./catalog";
  import { adviseOrder, CLASS_LABEL, nextGearQuestion } from "./pedalOrder";
  import type { Rig } from "./rig";

  let {
    rig,
    onapply,
    onask,
  }: {
    rig: Rig;
    onapply: (ids: string[]) => void;
    /** Opens the Claude tab with a ready question; absent when the parent switched chat off. */
    onask?: (question: string) => void;
  } = $props();

  const reduced = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;

  const advice = $derived(adviseOrder(rig));
  // The list first shows the current order, then moves into the advised one.
  let showAdvised = $state(reduced);
  const rows = $derived(showAdvised ? advice.recommended : advice.current);

  onMount(() => {
    if (reduced) return;
    const t = setTimeout(() => (showAdvised = true), 600);
    return () => clearTimeout(t);
  });

  const name = (id: string) => {
    const d = findDef(id, rig.custom);
    return d ? `${d.brand} ${d.model}` : "Nieznane urządzenie";
  };
  const colour = (id: string) => findDef(id, rig.custom)?.look.color ?? "var(--c-line)";
</script>

<section class="advisor" aria-labelledby="order-h">
  <h2 id="order-h">Kolejność pedałów</h2>

  {#if advice.ok}
    <p class="verdict ok"><span class="led" aria-hidden="true"></span>Kolejność jest OK</p>
    <p class="hint">{advice.okReason}</p>
  {:else}
    <p class="verdict"><span class="led" aria-hidden="true"></span>{showAdvised ? "Zalecana kolejność" : "Obecna kolejność"}</p>
    <p class="hint">Od gitary do wzmacniacza. To zalecenie, nie przymus — liczy się, jak brzmi.</p>
  {/if}

  <ol class="list">
    {#each rows as p, i (p.deviceId)}
      <li class:off={!p.enabled} animate:flip={{ duration: reduced ? 0 : 450 }}>
        <span class="pos">{i + 1}</span>
        <span class="chip" style:background={colour(p.deviceId)} aria-hidden="true"></span>
        <div class="body">
          <div class="title">
            <span class="name">{name(p.deviceId)}</span>
            <span class="cls" class:unknown={p.cls === "unknown"}>{CLASS_LABEL[p.cls]}</span>
          </div>
          <p class="why">
            {#if showAdvised && !advice.ok && p.from !== p.to}<strong>Z miejsca {p.from + 1}.</strong>{/if}
            {p.reason}
          </p>
        </div>
      </li>
    {/each}
  </ol>

  {#if advice.notes.length}
    <ul class="notes">
      {#each advice.notes as n, i (i)}<li>{n}</li>{/each}
    </ul>
  {/if}

  <div class="actions">
    {#if !advice.ok}
      {#if !showAdvised}
        <button class="btn" onclick={() => (showAdvised = true)}>Pokaż zalecaną</button>
      {/if}
      <button class="primary" onclick={() => onapply(advice.recommended.map((p) => p.deviceId))}>Zastosuj kolejność</button>
    {/if}
    {#if onask}
      <button class="btn" onclick={() => onask(nextGearQuestion(rig))}>Co dokupić dalej?</button>
    {/if}
  </div>
</section>

<style>
  .advisor {
    display: flex;
    flex-direction: column;
    gap: var(--sp-2);
  }
  h2 {
    margin: 0;
    font-family: var(--f-display);
    font-weight: 600;
    font-size: var(--fs-lg);
  }
  .verdict {
    display: flex;
    align-items: center;
    gap: var(--sp-2);
    margin: 0;
    font-family: var(--f-display);
    font-weight: 600;
    font-size: var(--fs-md);
  }
  .verdict .led {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: var(--c-amber);
    box-shadow: 0 0 8px var(--c-amber-glow);
  }
  .verdict.ok .led {
    background: var(--c-ok);
    box-shadow: 0 0 8px var(--c-ok-glow);
  }
  .hint {
    margin: 0;
    color: var(--c-text-dim);
    font-size: var(--fs-sm);
  }

  .list {
    list-style: none;
    margin: var(--sp-2) 0 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: var(--sp-2);
  }
  .list li {
    display: grid;
    grid-template-columns: 20px 12px 1fr;
    align-items: start;
    gap: var(--sp-2);
    padding: var(--sp-3);
    border: 1px solid var(--c-line);
    border-radius: var(--r-md);
    background: var(--c-surface);
  }
  .list li.off {
    opacity: 0.6;
  }
  .pos {
    font-family: var(--f-display);
    font-weight: 600;
    color: var(--c-led);
    line-height: 1.6;
  }
  .chip {
    width: 12px;
    height: 32px;
    border-radius: 3px;
    box-shadow: inset 0 0 0 1px rgb(255 255 255 / 0.18);
  }
  .title {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: var(--sp-1) var(--sp-2);
  }
  .name {
    font-weight: 600;
  }
  .cls {
    font-size: var(--fs-xs);
    color: var(--c-text-dim);
  }
  .cls.unknown {
    padding: 1px var(--sp-2);
    border: 1px solid var(--c-amber);
    border-radius: 999px;
    color: var(--c-amber);
  }
  .why {
    margin: 2px 0 0;
    font-size: var(--fs-sm);
    color: var(--c-text-dim);
    line-height: 1.45;
  }
  .why strong {
    color: var(--c-text);
    font-weight: 600;
  }

  .notes {
    margin: var(--sp-1) 0 0;
    padding-left: 1.1em;
    font-size: var(--fs-sm);
    color: var(--c-text-dim);
    line-height: 1.45;
  }
  .notes li {
    margin-bottom: var(--sp-1);
  }
  .notes li::marker {
    color: var(--c-amber);
  }

  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: var(--sp-2);
    margin-top: var(--sp-2);
  }
  .btn {
    min-height: var(--tap);
    padding: 0 var(--sp-3);
    border: 1px solid var(--c-line);
    border-radius: var(--r-sm);
    background: var(--c-panel);
  }
  .primary {
    min-height: var(--tap);
    padding: 0 var(--sp-4);
    border: 0;
    border-radius: 999px;
    background: var(--c-led);
    color: var(--c-on-led);
    font-family: var(--f-display);
    font-weight: 600;
  }
</style>
