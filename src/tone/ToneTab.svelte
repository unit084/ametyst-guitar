<script lang="ts">
  import { onDestroy } from "svelte";
  import { ERROR_COPY, classifyError, type ErrorKind } from "../claude/errors";
  import { refineTone, requestTone } from "../claude/tone";
  import { chainSettings, type ToneResult } from "../claude/toneSchema";
  import SignalChain from "../devices/SignalChain.svelte";
  import { findDef } from "../gear/catalog";
  import { loadRig } from "../gear/rig";
  import { loadSettings, onSettingsChange } from "../settings/settings";
  import AccuracyMeter from "./AccuracyMeter.svelte";
  import SavedTones from "./SavedTones.svelte";
  import { deleteSaved, listSaved, saveTone, type SavedTone } from "./saved";
  import { setLastTone } from "./lastTone";

  let { onopensettings }: { onopensettings: () => void } = $props();

  const PARTS = ["Intro", "Riff", "Zwrotka", "Refren", "Solo"];

  const rig = loadRig();
  let hasKey = $state(loadSettings().apiKey != null);
  const offSettings = onSettingsChange((s) => (hasKey = s.apiKey != null));

  let query = $state("");
  let part = $state<string | null>(null);
  let refineText = $state("");

  let phase = $state<"idle" | "loading" | "refining" | "done" | "error">("idle");
  let errorKind = $state<ErrorKind>("other");
  let result = $state<ToneResult | null>(null);
  let savedId = $state<string | null>(null);
  let saved = $state<SavedTone[]>(listSaved());
  let ctrl: AbortController | null = null;
  let lastAction = $state<(() => void) | null>(null);

  onDestroy(() => {
    offSettings();
    ctrl?.abort();
  });

  async function run(task: (signal: AbortSignal) => Promise<ToneResult>, kind: "loading" | "refining") {
    ctrl?.abort();
    const mine = new AbortController();
    ctrl = mine;
    phase = kind;
    try {
      const r = await task(mine.signal);
      if (ctrl !== mine) return;
      result = r;
      savedId = null;
      phase = "done";
      if (r.status === "ok") setLastTone(r);
    } catch (e) {
      if (mine.signal.aborted) return;
      errorKind = classifyError(e);
      phase = "error";
    }
  }

  function ask(q = query, p = part) {
    const text = q.trim();
    if (!text) return;
    query = text;
    lastAction = () => ask(text, p);
    void run((signal) => requestTone({ query: text, part: p ?? undefined }, rig, signal), "loading");
  }

  function refine() {
    const prev = result;
    const text = refineText.trim();
    if (!prev || !text) return;
    lastAction = refine;
    void run(async (signal) => {
      const r = await refineTone(prev, text, rig, signal);
      refineText = "";
      return r;
    }, "refining");
  }

  function cancel() {
    ctrl?.abort();
    ctrl = null;
    phase = result ? "done" : "idle";
  }

  function pickCandidate(c: { song: string; artist: string }) {
    ask(`${c.song} — ${c.artist}`, part);
  }

  function save() {
    if (!result || savedId) return;
    savedId = saveTone(result).id;
    saved = listSaved();
  }

  function openSaved(s: SavedTone) {
    result = s.result;
    savedId = s.id;
    phase = "done";
    query = `${s.result.song} — ${s.result.artist}`;
    setLastTone(s.result);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function remove(id: string) {
    deleteSaved(id);
    saved = listSaved();
    if (savedId === id) savedId = null;
  }

  function reset() {
    result = null;
    phase = "idle";
  }

  const settings = $derived(result && result.status === "ok" ? chainSettings(result, rig) : new Map());
  const notes = $derived(
    result && result.status === "ok"
      ? [
          ...(result.guitar.note ? [{ name: "Gitara", note: result.guitar.note }] : []),
          ...result.chain
            .filter((c) => c.note && c.enabled)
            .map((c) => {
              const d = findDef(c.deviceId, rig.custom);
              return { name: d ? `${d.brand} ${d.model}` : c.deviceId, note: c.note };
            }),
        ]
      : [],
  );
  const busy = $derived(phase === "loading" || phase === "refining");
</script>

<div class="tone">
  {#if !hasKey}
    <section class="card nokey">
      <p class="lead">Dobór brzmienia działa przez Claude i potrzebuje klucza API.</p>
      <p class="dim">Rodzic wkleja klucz raz w Ustawieniach. Instrukcja jest tam krok po kroku.</p>
      <button class="primary" onclick={onopensettings}>Otwórz ustawienia</button>
    </section>
  {:else}
    <form
      class="ask"
      onsubmit={(e) => {
        e.preventDefault();
        ask();
      }}
    >
      <label class="field">
        <span class="label">Utwór lub artysta</span>
        <input type="text" enterkeyhint="search" autocomplete="off" placeholder="np. Smoke on the Water" bind:value={query} disabled={busy} />
      </label>
      <div class="parts" role="radiogroup" aria-label="Część utworu (opcjonalnie)">
        {#each PARTS as p (p)}
          <button
            type="button"
            class="chip"
            role="radio"
            aria-checked={part === p}
            class:on={part === p}
            disabled={busy}
            onclick={() => (part = part === p ? null : p)}>{p}</button
          >
        {/each}
      </div>
      <button class="primary" type="submit" disabled={busy || !query.trim()}>Dobierz brzmienie</button>
    </form>
  {/if}

  {#if phase === "loading"}
    <section class="loading" aria-live="polite">
      <p class="dim">Claude dobiera ustawienia do Twojego sprzętu…</p>
      <div class="skeleton" aria-hidden="true">
        {#each [0, 1, 2, 3] as i (i)}
          <div class="sk-device" style:animation-delay="{i * 0.15}s"><span class="sk-led"></span></div>
        {/each}
      </div>
      <button class="text-btn" onclick={cancel}>Anuluj</button>
    </section>
  {:else if phase === "error" && !(result && result.status === "ok")}
    <section class="card error" role="alert">
      <p>{ERROR_COPY[errorKind]}</p>
      <div class="row">
        {#if errorKind === "no_key" || errorKind === "bad_key"}
          <button class="secondary" onclick={onopensettings}>Otwórz ustawienia</button>
        {:else if errorKind !== "limit" && errorKind !== "refusal" && lastAction}
          <button class="secondary" onclick={() => lastAction?.()}>Spróbuj ponownie</button>
        {/if}
        <button class="text-btn" onclick={() => (phase = result ? "done" : "idle")}>Zamknij</button>
      </div>
    </section>
  {/if}

  {#if result && (phase === "done" || phase === "refining" || (phase === "error" && result))}
    {#if result.status === "ok"}
      <article class="result" aria-busy={phase === "refining"}>
        <header class="song">
          <h2>{result.song}</h2>
          <p class="dim">{result.artist}{result.part ? `, ${result.part}` : ""}</p>
          {#if result.originalRig}<p class="orig">Oryginał: {result.originalRig}</p>{/if}
        </header>

        <AccuracyMeter accuracy={result.accuracy} show="ring" />

        {#if result.summary}<p class="summary">{result.summary}</p>{/if}

        <div class="chain-wrap" class:dimmed={phase === "refining"}>
          {#key result}
            <SignalChain {rig} {settings} />
          {/key}
        </div>

        <AccuracyMeter accuracy={result.accuracy} show="details" />

        {#if notes.length}
          <section class="block">
            <h3>Ustawienia, krótko</h3>
            <dl class="notes">
              {#each notes as n (n.name)}
                <dt>{n.name}</dt>
                <dd>{n.note}</dd>
              {/each}
            </dl>
          </section>
        {/if}

        {#if result.playingTips.length}
          <section class="block">
            <h3>Jak grać</h3>
            <ul class="tips">
              {#each result.playingTips as t, i (i)}<li>{t}</li>{/each}
            </ul>
          </section>
        {/if}

        <form
          class="refine"
          onsubmit={(e) => {
            e.preventDefault();
            refine();
          }}
        >
          <label class="field">
            <span class="label">Popraw brzmienie</span>
            <input type="text" autocomplete="off" placeholder="np. więcej przesteru, mniej basu" bind:value={refineText} disabled={busy} />
          </label>
          <button class="secondary" type="submit" disabled={busy || !refineText.trim()}>
            {phase === "refining" ? "Poprawiam…" : "Popraw"}
          </button>
        </form>

        {#if phase === "error"}
          <section class="card error" role="alert">
            <p>{ERROR_COPY[errorKind]}</p>
            <div class="row">
              {#if errorKind === "no_key" || errorKind === "bad_key"}
                <button class="secondary" onclick={onopensettings}>Otwórz ustawienia</button>
              {:else if errorKind !== "limit" && errorKind !== "refusal" && lastAction}
                <button class="secondary" onclick={() => lastAction?.()}>Spróbuj ponownie</button>
              {/if}
              <button class="text-btn" onclick={() => (phase = "done")}>Zamknij</button>
            </div>
          </section>
        {/if}

        <div class="row end">
          <button class="text-btn" onclick={reset}>Nowe wyszukiwanie</button>
          <button class="primary small" onclick={save} disabled={savedId != null}>{savedId ? "Zapisane" : "Zapisz"}</button>
        </div>
      </article>
    {:else}
      <section class="card">
        {#if result.status === "ambiguous" || result.candidates.length}
          <p class="lead">{result.status === "ambiguous" ? "Który utwór masz na myśli?" : "Nie znam dokładnie tego utworu. Może chodzi o któryś z tych?"}</p>
          <ul class="candidates">
            {#each result.candidates as c (c.song + c.artist)}
              <li>
                <button class="candidate" onclick={() => pickCandidate(c)}>
                  <span class="title">{c.song}</span>
                  <span class="dim">{c.artist}</span>
                </button>
              </li>
            {/each}
          </ul>
        {:else}
          <p class="lead">Nie znam tego utworu.</p>
          <p class="dim">Sprawdź pisownię albo dopisz wykonawcę, np. „Smoke on the Water Deep Purple”. Claude nie zgaduje ustawień dla utworów, których nie zna.</p>
        {/if}
      </section>
    {/if}
  {/if}

  {#if hasKey && !busy && !(result && result.status === "ok")}
    <SavedTones items={saved} onopen={openSaved} ondelete={remove} />
  {/if}
</div>

<style>
  .tone {
    display: flex;
    flex-direction: column;
    gap: var(--sp-5);
  }

  .dim {
    margin: 0;
    color: var(--c-text-dim);
    font-size: var(--fs-sm);
  }
  .lead {
    margin: 0 0 var(--sp-2);
    font-weight: 600;
  }

  .card {
    padding: var(--sp-4);
    border: 1px solid var(--c-line);
    border-radius: var(--r-lg);
    background: var(--c-surface);
  }
  .card.error {
    border-color: var(--c-warn);
  }
  .card.error p {
    margin: 0 0 var(--sp-3);
  }
  .nokey .primary {
    margin-top: var(--sp-3);
    width: 100%;
  }

  .ask,
  .refine {
    display: flex;
    flex-direction: column;
    gap: var(--sp-3);
  }

  .field {
    display: flex;
    flex-direction: column;
    gap: var(--sp-1);
  }
  .label {
    font-size: var(--fs-sm);
    color: var(--c-text-dim);
  }
  input {
    min-height: 48px;
    padding: 0 var(--sp-3);
    border: 1px solid var(--c-line);
    border-radius: var(--r-md);
    background: var(--c-surface);
    color: var(--c-text);
    font: inherit;
    font-size: 16px; /* no iOS zoom on focus */
  }
  input:focus {
    outline: none;
    border-color: var(--c-led);
  }

  .parts {
    display: flex;
    flex-wrap: wrap;
    gap: var(--sp-2);
  }
  .chip {
    min-height: 36px;
    padding: 0 var(--sp-3);
    border: 1px solid var(--c-line);
    border-radius: 999px;
    background: transparent;
    color: var(--c-text-dim);
    font-size: var(--fs-sm);
  }
  .chip.on {
    border-color: var(--c-led);
    color: var(--c-text);
    background: var(--c-led-soft);
  }

  .primary {
    min-height: 48px;
    padding: 0 var(--sp-5);
    border: 0;
    border-radius: 999px;
    background: var(--c-led);
    color: var(--c-on-led);
    font-family: var(--f-display);
    font-weight: 600;
    font-size: var(--fs-lg);
    box-shadow: 0 0 20px var(--c-led-glow);
  }
  .primary.small {
    min-height: var(--tap);
    font-size: var(--fs-md);
  }
  .primary:disabled {
    opacity: 0.45;
    box-shadow: none;
  }
  .secondary {
    min-height: var(--tap);
    padding: 0 var(--sp-4);
    border: 1px solid var(--c-led);
    border-radius: 999px;
    background: transparent;
    color: var(--c-led);
  }
  .secondary:disabled {
    opacity: 0.45;
  }
  .text-btn {
    min-height: var(--tap);
    padding: 0 var(--sp-3);
    border: 0;
    background: transparent;
    color: var(--c-led);
  }

  .row {
    display: flex;
    align-items: center;
    gap: var(--sp-2);
    flex-wrap: wrap;
  }
  .row.end {
    justify-content: space-between;
  }

  .loading {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: var(--sp-3);
  }
  .skeleton {
    width: 100%;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: var(--sp-3);
  }
  .sk-device {
    position: relative;
    width: 70%;
    height: 64px;
    border-radius: var(--r-md);
    background: var(--c-surface);
    border: 1px solid var(--c-line);
    animation: breathe 1.6s ease-in-out infinite;
  }
  .sk-device:first-child,
  .sk-device:last-child {
    width: 92%;
  }
  .sk-led {
    position: absolute;
    top: 10px;
    right: 12px;
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: var(--c-led);
    box-shadow: 0 0 10px var(--c-led-glow);
  }
  @keyframes breathe {
    50% {
      opacity: 0.45;
    }
  }

  .result {
    display: flex;
    flex-direction: column;
    gap: var(--sp-5);
  }
  .song h2 {
    margin: 0;
    font-family: var(--f-display);
    font-weight: 600;
    font-size: var(--fs-xl);
    line-height: 1.1;
  }
  .orig {
    margin: var(--sp-2) 0 0;
    font-size: var(--fs-sm);
    color: var(--c-text-dim);
  }
  .summary {
    margin: 0;
    line-height: 1.55;
  }
  .chain-wrap {
    transition: opacity var(--dur-med) var(--ease-out);
  }
  .chain-wrap.dimmed {
    opacity: 0.4;
  }

  .block h3 {
    margin: 0 0 var(--sp-2);
    font-family: var(--f-display);
    font-weight: 600;
    font-size: var(--fs-md);
  }
  .notes {
    margin: 0;
  }
  .notes dt {
    font-weight: 600;
    font-size: var(--fs-sm);
  }
  .notes dd {
    margin: 0 0 var(--sp-2);
    font-size: var(--fs-sm);
    color: var(--c-text-dim);
  }
  .tips {
    margin: 0;
    padding-left: 1.2em;
    font-size: var(--fs-sm);
    line-height: 1.5;
  }
  .tips li::marker {
    color: var(--c-led);
  }

  .candidates {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: var(--sp-2);
  }
  .candidate {
    width: 100%;
    min-height: 52px;
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    justify-content: center;
    padding: var(--sp-2) var(--sp-3);
    border: 1px solid var(--c-line);
    border-radius: var(--r-md);
    background: var(--c-bg);
    text-align: left;
  }
  .candidate .title {
    font-weight: 600;
  }

  @media (prefers-reduced-motion: reduce) {
    .sk-device {
      animation: none;
    }
  }
</style>
