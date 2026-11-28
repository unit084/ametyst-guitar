<script lang="ts">
  import { flip } from "svelte/animate";
  import SignalChain from "../devices/SignalChain.svelte";
  import { findDef, searchDefs, type DeviceDef, type DeviceKind } from "./catalog";
  import { addPedal, loadRig, movePedal, removeCustom, removePedal, saveRig, togglePedal, type Rig } from "./rig";
  import PedalOrder from "./PedalOrder.svelte";
  import { applyOrder, nextGearQuestion } from "./pedalOrder";

  /** Opens the Claude tab with a question (only when the chat is on). */
  let { onaskclaude }: { onaskclaude?: (question: string) => void } = $props();

  let rig = $state.raw(loadRig());
  let picking = $state<DeviceKind | null>(null);
  let query = $state("");
  let adding = $state(false);
  let doomed = $state<string | null>(null); // custom device waiting for a second tap
  let dragging = $state<string | null>(null);
  let list = $state<HTMLOListElement>();

  const reduced = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;

  const guitar = $derived(findDef(rig.guitarId, rig.custom));
  const amp = $derived(findDef(rig.ampId, rig.custom));
  const results = $derived(picking ? searchDefs(query, picking, rig.custom) : []);

  const PICK_TITLE: Record<DeviceKind, string> = {
    guitar: "Wybierz gitarę",
    pedal: "Dodaj pedał",
    amp: "Wybierz wzmacniacz",
  };

  function update(next: Rig) {
    if (next === rig) return;
    rig = next;
    saveRig(next);
  }

  function open(kind: DeviceKind) {
    query = "";
    adding = false;
    doomed = null;
    picking = kind;
  }

  function use(r: Rig, def: DeviceDef): Rig {
    if (def.kind === "pedal") return addPedal(r, def.id);
    return def.kind === "amp" ? { ...r, ampId: def.id } : { ...r, guitarId: def.id };
  }

  function pick(def: DeviceDef) {
    update(use(rig, def));
    picking = null;
  }

  function addCustom(def: DeviceDef) {
    update(use({ ...rig, custom: [...rig.custom, def] }, def));
    picking = null;
  }

  const isCustom = (def: DeviceDef) => rig.custom.some((d) => d.id === def.id);

  function forget(def: DeviceDef) {
    if (doomed !== def.id) {
      doomed = def.id;
      return;
    }
    update(removeCustom(rig, def.id));
    doomed = null;
  }

  const taken = (def: DeviceDef) => rig.pedals.some((p) => p.deviceId === def.id);

  // Pointer-based reordering: HTML5 drag-and-drop is unreliable with touch.
  function startDrag(e: PointerEvent, id: string) {
    e.preventDefault();
    dragging = id;
    const move = (ev: PointerEvent) => {
      if (!list) return;
      const from = rig.pedals.findIndex((p) => p.deviceId === id);
      // offsetTop ignores the flip transforms, so rows can't oscillate.
      const y = ev.clientY - list.getBoundingClientRect().top;
      const mids = [...list.children].map((li) => (li as HTMLElement).offsetTop + (li as HTMLElement).offsetHeight / 2);
      let to = from;
      while (to < mids.length - 1 && y > mids[to + 1]) to++;
      while (to > 0 && y < mids[to - 1]) to--;
      update(movePedal(rig, from, to));
    };
    const end = () => {
      dragging = null;
      removeEventListener("pointermove", move);
      removeEventListener("pointerup", end);
      removeEventListener("pointercancel", end);
    };
    addEventListener("pointermove", move);
    addEventListener("pointerup", end);
    addEventListener("pointercancel", end);
  }
</script>

<svelte:window onkeydown={(e) => e.key === "Escape" && (picking = null)} />

{#snippet single(heading: string, kind: DeviceKind, def: DeviceDef | undefined)}
  <section aria-label={heading}>
    <h2>{heading}</h2>
    <div class="device">
      <span class="chip" style:background={def?.look.color ?? "var(--c-line)"} aria-hidden="true"></span>
      <span class="name">
        {def ? `${def.brand} ${def.model}` : "Nieznane urządzenie"}
        {#if def?.category}<small>{def.category}</small>{/if}
      </span>
      <button class="btn" onclick={() => open(kind)}>Zmień</button>
    </div>
  </section>
{/snippet}

<div class="gear">
  {@render single("Gitara", "guitar", guitar)}

  <section aria-label="Pedały">
    <h2>Pedały</h2>
    <p class="hint">Kolejność od gitary do wzmacniacza. Przeciągnij za uchwyt albo użyj strzałek.</p>
    {#if rig.pedals.length}
      <ol class="chain" bind:this={list}>
        {#each rig.pedals as p, i (p.deviceId)}
          {@const def = findDef(p.deviceId, rig.custom)}
          {@const name = def ? `${def.brand} ${def.model}` : "Nieznane urządzenie"}
          <li class="pedal" class:off={!p.enabled} class:dragging={dragging === p.deviceId} animate:flip={{ duration: reduced ? 0 : 220 }}>
            <div class="row">
              <span class="grip" aria-hidden="true" onpointerdown={(e) => startDrag(e, p.deviceId)}>
                <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor">
                  <circle cx="9" cy="6" r="1.6" /><circle cx="15" cy="6" r="1.6" />
                  <circle cx="9" cy="12" r="1.6" /><circle cx="15" cy="12" r="1.6" />
                  <circle cx="9" cy="18" r="1.6" /><circle cx="15" cy="18" r="1.6" />
                </svg>
              </span>
              <span class="chip" style:background={def?.look.color ?? "var(--c-line)"} aria-hidden="true"></span>
              <span class="name">
                {name}
                {#if def?.category}<small>{def.category}{def.verified ? "" : ", niezweryfikowane"}</small>{/if}
              </span>
              <button class="stomp" role="switch" aria-checked={p.enabled} aria-label={`${name} w łańcuchu`} onclick={() => update(togglePedal(rig, i))}>
                <span class="led" aria-hidden="true"></span>
                {p.enabled ? "Wł." : "Wył."}
              </button>
            </div>
            <div class="row actions">
              <button class="btn" disabled={i === 0} aria-label={`Przesuń ${name} bliżej gitary`} onclick={() => update(movePedal(rig, i, i - 1))}>↑</button>
              <button class="btn" disabled={i === rig.pedals.length - 1} aria-label={`Przesuń ${name} bliżej wzmacniacza`} onclick={() => update(movePedal(rig, i, i + 1))}>↓</button>
              <button class="btn remove" aria-label={`Usuń ${name}`} onclick={() => update(removePedal(rig, i))}>Usuń</button>
            </div>
          </li>
        {/each}
      </ol>
    {:else}
      <p class="empty">Brak pedałów. Gitara idzie prosto do wzmacniacza.</p>
    {/if}
    <button class="btn add" onclick={() => open("pedal")}>Dodaj pedał</button>
  </section>

  {#if rig.pedals.length >= 2}
    {#key rig.pedals.map((p) => p.deviceId).join(">")}
      <PedalOrder {rig} onapply={(ids) => update(applyOrder(rig, ids))} onask={onaskclaude} />
    {/key}
  {:else if onaskclaude}
    <section aria-label="Co dokupić dalej">
      <button class="btn" onclick={() => onaskclaude(nextGearQuestion(rig))}>Co dokupić dalej?</button>
    </section>
  {/if}

  {@render single("Wzmacniacz", "amp", amp)}

  <section aria-label="Podgląd łańcucha">
    <h2>Podgląd łańcucha</h2>
    <p class="hint">Gałki stoją na godzinie 12. Ustawienia pod konkretny utwór dobierzesz w zakładce Brzmienie.</p>
    <SignalChain {rig} settings={new Map()} />
  </section>
</div>

{#if picking}
  <div class="backdrop" role="presentation" onclick={() => (picking = null)}></div>
  <div class="picker" role="dialog" aria-modal="true" aria-labelledby="picker-title">
    <div class="picker-head">
      <h2 id="picker-title">{adding ? "Wpisz sprzęt" : PICK_TITLE[picking]}</h2>
      <button class="btn" onclick={() => (picking = null)}>Zamknij</button>
    </div>
    {#if adding}
      {#await import("./CustomGear.svelte")}
        <p class="empty">Wczytuję…</p>
      {:then { default: CustomGear }}
        <CustomGear initialKind={picking} onadd={addCustom} />
      {:catch}
        <p class="empty">Nie udało się wczytać. Sprawdź połączenie i spróbuj ponownie.</p>
      {/await}
    {:else}
    <label class="search">
      Szukaj po marce, modelu lub typie
      <input type="search" bind:value={query} placeholder="np. DS-1, reverb" autocomplete="off" autocorrect="off" />
    </label>
    <ul class="results">
      {#each results as def (def.id)}
        <li>
          <button class="result" disabled={def.kind === "pedal" && taken(def)} onclick={() => pick(def)}>
            <span class="chip" style:background={def.look.color} aria-hidden="true"></span>
            <span class="name">
              {def.brand} {def.model}
              <small>{def.kind === "pedal" && taken(def) ? "Już w łańcuchu" : (def.category ?? "")}</small>
            </span>
          </button>
          {#if isCustom(def)}
            <button class="btn forget" onclick={() => forget(def)}>
              {doomed === def.id ? `Na pewno usunąć ${def.brand} ${def.model}?` : "Usuń z listy"}
            </button>
          {/if}
        </li>
      {:else}
        <li class="empty">Nic nie pasuje. Spróbuj krótszej nazwy.</li>
      {/each}
      <li>
        <button class="btn add" onclick={() => (adding = true)}>Nie ma na liście — wpisz</button>
      </li>
    </ul>
    {/if}
  </div>
{/if}

<style>
  .gear {
    display: flex;
    flex-direction: column;
    gap: var(--sp-5);
  }

  h2 {
    margin: 0 0 var(--sp-2);
    font-family: var(--f-display);
    font-weight: 600;
    font-size: var(--fs-lg);
  }

  .hint {
    margin: 0 0 var(--sp-3);
    color: var(--c-text-dim);
    font-size: var(--fs-sm);
  }

  .device,
  .pedal {
    background: var(--c-surface);
    border: 1px solid var(--c-line);
    border-radius: var(--r-md);
  }

  .device {
    display: flex;
    align-items: center;
    gap: var(--sp-3);
    padding: var(--sp-3);
  }

  /* Pedals hang on a patch cable: the line carries the signal order. */
  .chain {
    position: relative;
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: var(--sp-3);
  }
  .chain::before {
    content: "";
    position: absolute;
    top: 0;
    bottom: 0;
    left: 50%;
    width: 3px;
    margin-left: -1.5px;
    background: var(--c-line);
  }

  .pedal {
    position: relative;
    padding: var(--sp-2) var(--sp-2) var(--sp-2) 0;
  }
  .pedal.dragging {
    z-index: 1;
    border-color: var(--c-led);
    box-shadow: 0 8px 20px rgb(0 0 0 / 0.5);
  }
  .pedal.off .name,
  .pedal.off .chip {
    opacity: 0.45;
  }

  .row {
    display: flex;
    align-items: center;
    gap: var(--sp-2);
  }

  .actions {
    justify-content: flex-end;
    margin-top: var(--sp-2);
  }

  .grip {
    width: var(--tap);
    height: var(--tap);
    flex: none;
    display: grid;
    place-items: center;
    color: var(--c-text-dim);
    cursor: grab;
    touch-action: none;
  }

  .chip {
    flex: none;
    width: 14px;
    height: 36px;
    border-radius: 4px;
    box-shadow: inset 0 0 0 1px rgb(255 255 255 / 0.18); /* black gear stays visible */
  }

  .name {
    flex: 1;
    min-width: 0;
    text-align: left;
    line-height: 1.25;
  }
  .name small {
    display: block;
    color: var(--c-text-dim);
    font-size: var(--fs-xs);
  }

  .btn,
  .stomp {
    min-height: var(--tap);
    min-width: var(--tap);
    padding: 0 var(--sp-3);
    border: 1px solid var(--c-line);
    border-radius: var(--r-sm);
    background: var(--c-panel);
  }
  .btn:disabled {
    opacity: 0.35;
  }
  /* Left of the arrows and away from them, so it isn't hit by accident. */
  .remove {
    order: -1;
    margin: 0 auto 0 var(--tap);
    color: var(--c-warn);
  }
  .add {
    width: 100%;
    margin-top: var(--sp-3);
    color: var(--c-led);
  }

  .stomp {
    flex: none;
    width: 56px;
    height: 56px;
    padding: 0;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 4px;
    border-radius: 50%;
    font-size: var(--fs-xs);
  }
  .led {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: var(--c-line);
  }
  .stomp[aria-checked="true"] .led {
    background: var(--c-led);
    box-shadow: 0 0 8px 2px var(--c-led-glow);
  }

  .empty {
    margin: 0;
    padding: var(--sp-4);
    color: var(--c-text-dim);
    text-align: center;
  }

  .backdrop {
    position: fixed;
    inset: 0;
    z-index: 20;
    background: rgb(0 0 0 / 0.55);
  }

  .picker {
    position: fixed;
    z-index: 21;
    left: 50%;
    bottom: 0;
    transform: translateX(-50%);
    width: 100%;
    max-width: var(--col-max);
    height: 85dvh;
    display: flex;
    flex-direction: column;
    padding: var(--sp-4) var(--sp-4) 0;
    background: var(--c-surface);
    border-radius: var(--r-lg) var(--r-lg) 0 0;
    border-top: 1px solid var(--c-line);
  }

  .picker-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
  }
  .picker-head h2 {
    margin: 0;
  }

  .search {
    display: block;
    margin: var(--sp-3) 0;
    color: var(--c-text-dim);
    font-size: var(--fs-sm);
  }
  .search input {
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

  .results {
    flex: 1;
    overflow-y: auto;
    overscroll-behavior: contain;
    list-style: none;
    margin: 0;
    padding: 0 0 calc(var(--safe-bottom) + var(--sp-4));
  }

  .result {
    width: 100%;
    min-height: 56px;
    display: flex;
    align-items: center;
    gap: var(--sp-3);
    padding: var(--sp-2) 0;
    border: 0;
    border-bottom: 1px solid var(--c-line);
    background: transparent;
  }
  .forget {
    margin: var(--sp-1) 0 var(--sp-2);
    color: var(--c-warn);
  }
  .result:disabled {
    opacity: 0.45;
  }
</style>
