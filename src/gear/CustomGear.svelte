<script lang="ts">
  import { onDestroy } from "svelte";
  import { classifyError, ERROR_COPY } from "../claude/errors";
  import { defineDevice, UnknownDeviceError } from "../claude/gearDefine";
  import DeviceView from "../devices/DeviceView.svelte";
  import type { DeviceDef, DeviceKind } from "./catalog";

  let { initialKind, onadd }: { initialKind: DeviceKind; onadd: (def: DeviceDef) => void } = $props();

  const KINDS: { id: DeviceKind; label: string }[] = [
    { id: "guitar", label: "Gitara" },
    { id: "pedal", label: "Pedał" },
    { id: "amp", label: "Wzmacniacz" },
  ];

  // svelte-ignore state_referenced_locally -- only the starting value
  let kind = $state<DeviceKind>(initialKind);
  let name = $state("");
  let busy = $state(false);
  let error = $state("");
  let found = $state.raw<DeviceDef | null>(null);
  let request: AbortController | null = null;

  async function check(e: SubmitEvent) {
    e.preventDefault();
    if (!name.trim() || busy) return;
    const mine = (request = new AbortController());
    busy = true;
    error = "";
    found = null;
    try {
      const def = await defineDevice(name, kind, mine.signal);
      if (!mine.signal.aborted) found = def;
    } catch (err) {
      if (!mine.signal.aborted) {
        error = err instanceof UnknownDeviceError ? "Nie znam tego modelu — sprawdź nazwę." : ERROR_COPY[classifyError(err)];
      }
    } finally {
      if (request === mine) busy = false;
    }
  }

  function cancel() {
    request?.abort();
    busy = false;
  }

  onDestroy(() => request?.abort());
</script>

<div class="custom">
  <form onsubmit={check}>
    <label>
      Marka i model
      <input type="text" bind:value={name} placeholder="np. Joyo Vintage Overdrive" maxlength="100" autocomplete="off" autocorrect="off" />
    </label>
    <div class="kinds" role="group" aria-label="Typ sprzętu">
      {#each KINDS as k (k.id)}
        <button type="button" aria-pressed={kind === k.id} onclick={() => (kind = k.id)}>{k.label}</button>
      {/each}
    </div>
    {#if busy}
      <p role="status">Claude sprawdza kontrolki…</p>
      <button type="button" onclick={cancel}>Przerwij</button>
    {:else}
      <button type="submit" class="primary" disabled={!name.trim()}>Sprawdź kontrolki</button>
    {/if}
  </form>

  {#if error}
    <p class="error" role="alert">{error}</p>
  {/if}

  {#if found}
    <section aria-label="Podgląd">
      <p class="flag">niezweryfikowane</p>
      <DeviceView def={found} settings={null} enabled={true} animate={true} />
      <p class="hint">Porównaj gałki i przełączniki z prawdziwym sprzętem, zanim dodasz.</p>
      <button class="primary" onclick={() => found && onadd(found)}>Dodaj do sprzętu</button>
    </section>
  {/if}
</div>

<style>
  .custom {
    flex: 1;
    overflow-y: auto;
    overscroll-behavior: contain;
    padding: var(--sp-3) 0 calc(var(--safe-bottom) + var(--sp-5));
  }
  form,
  section {
    display: flex;
    flex-direction: column;
    gap: var(--sp-3);
  }
  section {
    margin-top: var(--sp-4);
  }
  label {
    color: var(--c-text-dim);
    font-size: var(--fs-sm);
  }
  input {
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
  button {
    min-height: var(--tap);
    border: 1px solid var(--c-line);
    border-radius: var(--r-sm);
    background: var(--c-panel);
  }
  button:disabled {
    opacity: 0.4;
  }
  .kinds {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: var(--sp-2);
  }
  .kinds button[aria-pressed="true"] {
    border-color: var(--c-led);
    background: var(--c-led-soft);
  }
  .primary {
    border-color: var(--c-led);
    background: var(--c-led);
    color: var(--c-on-led);
    font-weight: 600;
  }
  p {
    margin: 0;
  }
  .error {
    margin-top: var(--sp-3);
    color: var(--c-warn);
  }
  .flag {
    align-self: flex-start;
    padding: 2px var(--sp-2);
    border: 1px solid var(--c-warn);
    border-radius: var(--r-sm);
    color: var(--c-warn);
    font-size: var(--fs-sm);
  }
  .hint {
    color: var(--c-text-dim);
    font-size: var(--fs-sm);
  }
</style>
