<script lang="ts">
  import { onDestroy } from "svelte";
  import { exportBackup, importBackup, readBackup } from "./backup";

  let message = $state("");
  let failed = $state(false);
  let pending = $state<{ json: string; tones: number } | null>(null);
  let reload: ReturnType<typeof setTimeout> | undefined;
  // A reload that was promised still has to happen if the sheet is closed.
  onDestroy(() => {
    if (reload) location.reload();
  });

  function say(text: string, isError = false) {
    message = text;
    failed = isError;
  }

  async function download() {
    say("");
    const name = `ametyst-kopia-${new Date().toISOString().slice(0, 10)}.json`;
    const file = new File([exportBackup()], name, { type: "application/json" });
    // The share sheet is the reliable way to save a file from a home-screen app.
    if (navigator.canShare?.({ files: [file] })) {
      try {
        await navigator.share({ files: [file] });
      } catch (e) {
        if ((e as Error).name !== "AbortError") say("Nie udało się udostępnić kopii. Spróbuj ponownie.", true);
      }
      return;
    }
    const url = URL.createObjectURL(file);
    const a = Object.assign(document.createElement("a"), { href: url, download: name });
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    say(`Zapisano plik ${name}.`);
  }

  async function chosen(e: Event & { currentTarget: HTMLInputElement }) {
    const input = e.currentTarget;
    const file = input.files?.[0];
    input.value = ""; // the same file can be picked again
    if (!file) return;
    say("");
    pending = null;
    try {
      const json = await file.text();
      const read = readBackup(json);
      if (read.ok) pending = { json, tones: read.data.tones.length };
      else say(read.reason, true);
    } catch {
      say("Nie udało się otworzyć pliku. Wybierz go jeszcze raz.", true);
    }
  }

  function restore() {
    if (!pending) return;
    const result = importBackup(pending.json);
    pending = null;
    if (!result.ok) return say(result.reason, true);
    say("Wczytano kopię. Odświeżam aplikację…");
    // Open tabs still hold the old rig and would overwrite the restored one.
    reload = setTimeout(() => location.reload(), 900);
  }
</script>

<p class="dim">Sprzęt, zapisane brzmienia i własne strojenia. Klucz API i ustawienie czatu zostają w tym telefonie.</p>
<div class="row">
  <button onclick={download}>Eksportuj kopię</button>
  <label class="file">
    Importuj kopię
    <input type="file" accept="application/json,.json" onchange={chosen} />
  </label>
</div>
{#if pending}
  <div class="confirm" role="alertdialog" aria-label="Potwierdź import">
    <p>Zastąpić obecny sprzęt, zapisane brzmienia i własne strojenia zawartością kopii? Brzmień w kopii: {pending.tones}.</p>
    <div class="row">
      <button onclick={() => (pending = null)}>Anuluj</button>
      <button class="danger" onclick={restore}>Zastąp dane</button>
    </div>
  </div>
{/if}
{#if message}
  <p class="message" class:failed role="status">{message}</p>
{/if}

<style>
  p {
    margin: var(--sp-1) 0 0;
    font-size: var(--fs-sm);
  }
  .dim {
    color: var(--c-text-dim);
  }
  .row {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: var(--sp-2);
    margin-top: var(--sp-3);
  }
  button,
  .file {
    min-height: var(--tap);
    display: grid;
    place-items: center;
    padding: 0 var(--sp-2);
    border: 1px solid var(--c-line);
    border-radius: var(--r-md);
    background: var(--c-panel);
    font-size: var(--fs-sm);
    text-align: center;
  }
  .file {
    position: relative;
  }
  /* Invisible but focusable and tappable over the whole label. */
  .file input {
    position: absolute;
    inset: 0;
    width: 100%;
    opacity: 0;
  }
  .file:focus-within {
    outline: 2px solid var(--c-led);
    outline-offset: 2px;
  }
  .confirm {
    margin-top: var(--sp-3);
    padding: var(--sp-3);
    border: 1px solid var(--c-warn);
    border-radius: var(--r-md);
  }
  .danger {
    border-color: var(--c-warn);
    color: var(--c-warn);
  }
  .message {
    margin-top: var(--sp-2);
    color: var(--c-ok);
  }
  .message.failed {
    color: var(--c-warn);
  }
</style>
