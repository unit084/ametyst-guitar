<script lang="ts">
  import { onDestroy } from "svelte";
  import { ERROR_COPY } from "../claude/errors";
  import { chainSettings } from "../claude/toneSchema";
  import SignalChain from "../devices/SignalChain.svelte";
  import { findDef } from "../gear/catalog";
  import { loadRig } from "../gear/rig";
  import { loadSettings, onSettingsChange } from "../settings/settings";
  import NoKeyCard from "../settings/NoKeyCard.svelte";
  import AccuracyMeter from "./AccuracyMeter.svelte";
  import SavedTones from "./SavedTones.svelte";
  import { deleteSaved, listSaved, type SavedTone } from "./saved";
  import { isToneDbUrl } from "./tonedb";
  import { songsterrSearchUrl, ultimateGuitarSearchUrl } from "./tabLinks";
  import {
    ask as askTone,
    cancel,
    closeError,
    isRigChanged,
    openSaved as openSavedTone,
    refine,
    retry,
    saveCurrent,
    toneSession as t,
  } from "./session.svelte";

  let { onopensettings }: { onopensettings: () => void } = $props();

  const PARTS = ["Intro", "Riff", "Zwrotka", "Refren", "Solo"];

  // Read on every mount: the rig may have changed in the Sprzęt tab.
  const rig = loadRig();
  const rigChanged = $derived(t.result ? isRigChanged() : false);
  let hasKey = $state(loadSettings().apiKey != null);
  const offSettings = onSettingsChange((s) => (hasKey = s.apiKey != null));

  let saved = $state<SavedTone[]>(listSaved());

  // The request lives in the session: leaving the tab must not cancel it.
  onDestroy(offSettings);

  function ask(q = t.query, p = t.part) {
    void askTone(q, p);
  }

  function pickCandidate(c: { song: string; artist: string }) {
    ask(`${c.song} — ${c.artist}`, t.part);
  }

  function save() {
    saveCurrent();
    saved = listSaved();
  }

  function openSaved(s: SavedTone) {
    openSavedTone(s);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function remove(id: string) {
    deleteSaved(id);
    saved = listSaved();
    if (t.savedId === id) t.savedId = null;
  }

  function reset() {
    t.result = null;
    t.phase = "idle";
  }

  const settings = $derived(t.result && t.result.status === "ok" ? chainSettings(t.result, rig) : new Map());
  const notes = $derived(
    t.result && t.result.status === "ok"
      ? [
          ...(t.result.guitar.note ? [{ name: "Gitara", note: t.result.guitar.note }] : []),
          ...t.result.chain
            .filter((c) => c.note && c.enabled)
            .map((c) => {
              const d = findDef(c.deviceId, rig.custom);
              return { name: d ? `${d.brand} ${d.model}` : c.deviceId, note: c.note };
            }),
        ]
      : [],
  );
  const busy = $derived(t.phase === "loading" || t.phase === "refining");
</script>

<div class="tone">
  {#if !hasKey}
    <NoKeyCard what="Dobór brzmienia" {onopensettings} />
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
        <input type="text" enterkeyhint="search" autocomplete="off" maxlength="200" placeholder="np. Smoke on the Water" bind:value={t.query} disabled={busy} />
      </label>
      <div class="parts" role="radiogroup" aria-label="Część utworu (opcjonalnie)">
        {#each PARTS as p (p)}
          <button
            type="button"
            class="chip"
            role="radio"
            aria-checked={t.part === p}
            class:on={t.part === p}
            disabled={busy}
            onclick={() => (t.part = t.part === p ? null : p)}>{p}</button
          >
        {/each}
      </div>
      <button class="primary" type="submit" disabled={busy || !t.query.trim()}>Dobierz brzmienie</button>
    </form>
  {/if}

  {#if t.phase === "loading"}
    <section class="loading" aria-live="polite">
      <p class="dim">{t.checkingToneDb ? "Sprawdzam ToneDB…" : "Claude dobiera ustawienia do Twojego sprzętu…"}</p>
      <div class="skeleton" aria-hidden="true">
        {#each [0, 1, 2, 3] as i (i)}
          <div class="sk-device" style:animation-delay="{i * 0.15}s"><span class="sk-led"></span></div>
        {/each}
      </div>
      <button class="text-btn" onclick={cancel}>Anuluj</button>
    </section>
  {:else if t.phase === "error" && !(t.result && t.result.status === "ok")}
    <section class="card error" role="alert">
      <p>{ERROR_COPY[t.errorKind]}</p>
      <div class="row">
        {#if t.errorKind === "no_key" || t.errorKind === "bad_key"}
          <button class="secondary" onclick={onopensettings}>Otwórz ustawienia</button>
        {:else if t.errorKind !== "limit" && t.errorKind !== "refusal" && t.canRetry}
          <button class="secondary" onclick={retry}>Spróbuj ponownie</button>
        {/if}
        <button class="text-btn" onclick={closeError}>Zamknij</button>
      </div>
    </section>
  {/if}

  {#if t.result && (t.phase === "done" || t.phase === "refining" || (t.phase === "error" && t.result))}
    {#if t.result.status === "ok"}
      <article class="result" aria-busy={t.phase === "refining"}>
        <header class="song">
          <h2>{t.result.song}</h2>
          <p class="dim">{t.result.artist}{t.result.part ? `, ${t.result.part}` : ""}</p>
          {#if t.result.originalRig}<p class="orig">Oryginał: {t.result.originalRig}</p>{/if}
        </header>

        <AccuracyMeter accuracy={t.result.accuracy} show="ring" />

        {#if t.result.summary}<p class="summary">{t.result.summary}</p>{/if}
        {#if t.result.source && isToneDbUrl(t.result.source.url)}
          <p class="source">
            Źródło: <a href={t.result.source.url} target="_blank" rel="noopener noreferrer">ToneDB</a>
            {#if t.result.source.aiGenerated}<span class="badge">wpis generowany przez AI</span>{/if}
          </p>
        {/if}

        {#if rigChanged}
          <section class="card stale" role="note">
            <p>Zapisane dla innego zestawu sprzętu — dobierz ponownie, żeby ustawienia pasowały do tego, co masz teraz.</p>
            {#if hasKey}
              <button class="secondary" disabled={busy} onclick={() => ask(`${t.result?.song} — ${t.result?.artist}`, t.result?.part || null)}>Dobierz ponownie</button>
            {/if}
          </section>
        {/if}

        <div class="chain-wrap" class:dimmed={t.phase === "refining"}>
          {#key t.result}
            <SignalChain {rig} {settings} />
          {/key}
        </div>

        <AccuracyMeter accuracy={t.result.accuracy} show="details" />

        {#if notes.length}
          <section class="block">
            <h3>Ustawienia, krótko</h3>
            <dl class="notes">
              {#each notes as n, i (i)}
                <dt>{n.name}</dt>
                <dd>{n.note}</dd>
              {/each}
            </dl>
          </section>
        {/if}

        <section class="block tabs" aria-label="Taby">
          <h3>Taby</h3>
          <p class="dim">Otwierają się w nowej karcie. Taby wrzucają użytkownicy — wybieraj wersje z wysoką oceną i sprawdzaj ze słuchu.</p>
          <div class="row">
            <a class="secondary link" href={ultimateGuitarSearchUrl(t.result.song, t.result.artist)} target="_blank" rel="noopener noreferrer">Szukaj tabów w Ultimate Guitar</a>
            <a class="secondary link" href={songsterrSearchUrl(t.result.song, t.result.artist)} target="_blank" rel="noopener noreferrer">Songsterr</a>
          </div>
        </section>

        {#if t.result.playingTips.length}
          <section class="block">
            <h3>Jak grać</h3>
            <ul class="tips">
              {#each t.result.playingTips as tip, i (i)}<li>{tip}</li>{/each}
            </ul>
          </section>
        {/if}

        <form
          class="refine"
          onsubmit={(e) => {
            e.preventDefault();
            void refine();
          }}
        >
          <label class="field">
            <span class="label">Popraw brzmienie</span>
            <input type="text" autocomplete="off" maxlength="200" placeholder="np. więcej przesteru, mniej basu" bind:value={t.refineText} disabled={busy} />
          </label>
          <button class="secondary" type="submit" disabled={busy || !t.refineText.trim()}>
            {t.phase === "refining" ? "Poprawiam…" : "Popraw"}
          </button>
        </form>

        {#if t.phase === "error"}
          <section class="card error" role="alert">
            <p>{ERROR_COPY[t.errorKind]}</p>
            <div class="row">
              {#if t.errorKind === "no_key" || t.errorKind === "bad_key"}
                <button class="secondary" onclick={onopensettings}>Otwórz ustawienia</button>
              {:else if t.errorKind !== "limit" && t.errorKind !== "refusal" && t.canRetry}
                <button class="secondary" onclick={retry}>Spróbuj ponownie</button>
              {/if}
              <button class="text-btn" onclick={closeError}>Zamknij</button>
            </div>
          </section>
        {/if}

        <div class="row end">
          <button class="text-btn" onclick={reset}>Nowe wyszukiwanie</button>
          <button class="primary small" onclick={save} disabled={t.savedId != null}>{t.savedId ? "Zapisane" : "Zapisz"}</button>
        </div>
      </article>
    {:else}
      <section class="card">
        {#if t.result.status === "ambiguous" || t.result.candidates.length}
          <p class="lead">{t.result.status === "ambiguous" ? "Który utwór masz na myśli?" : "Nie znam dokładnie tego utworu. Może chodzi o któryś z tych?"}</p>
          <ul class="candidates">
            {#each t.result.candidates as c, i (i)}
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

  {#if !busy && !(t.result && t.result.status === "ok")}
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
  .secondary.link {
    display: inline-flex;
    align-items: center;
    text-decoration: none;
  }
  .tabs .dim {
    margin-bottom: var(--sp-2);
  }
  .card.stale {
    border-color: var(--c-amber);
  }
  .card.stale p {
    margin: 0 0 var(--sp-3);
    font-size: var(--fs-sm);
  }
  .card.stale p:last-child {
    margin-bottom: 0;
  }
  .card.error {
    border-color: var(--c-warn);
  }
  .card.error p {
    margin: 0 0 var(--sp-3);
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
  .source {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--sp-2);
    margin: calc(-1 * var(--sp-3)) 0 0;
    font-size: var(--fs-sm);
    color: var(--c-text-dim);
  }
  .source a {
    color: var(--c-led);
    text-underline-offset: 3px;
  }
  .badge {
    padding: 2px var(--sp-2);
    border: 1px solid var(--c-amber);
    border-radius: 999px;
    color: var(--c-amber);
    font-size: var(--fs-xs);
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
