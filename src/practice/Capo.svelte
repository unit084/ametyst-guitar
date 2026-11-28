<script lang="ts">
  import { onDestroy } from "svelte";
  import { getAudio, pluck } from "../audio/synth";
  import { load, save } from "../lib/storage";
  import CapoNeck from "./CapoNeck.svelte";
  import {
    capoFret,
    chordName,
    MAX_CAPO,
    NOTE_NAMES,
    parseProgression,
    rankCapo,
    soundingMidis,
    transpose,
    voicing,
    type ParsedChord,
  } from "./capo";
  import Fretboard from "./Fretboard.svelte";

  type Mode = "key" | "song";
  const MODES: { id: Mode; label: string }[] = [
    { id: "key", label: "Tonacja" },
    { id: "song", label: "Akordy utworu" },
  ];
  /** C A G E D: the open-chord families. */
  const SHAPE_KEYS = [0, 9, 7, 4, 2];
  const SHORTLIST = 3;

  const isMode = (v: unknown): v is Mode => v === "key" || v === "song";
  const isPitch = (v: unknown): v is number => Number.isInteger(v) && (v as number) >= 0 && (v as number) < 12;
  const isText = (v: unknown): v is string => typeof v === "string";

  let mode = $state<Mode>(load("capo-mode", "key", isMode));
  let soundKey = $state(load("capo-sound-key", 7, isPitch));
  let shapeKey = $state(load("capo-shape-key", 4, isPitch));
  let text = $state(load("capo-chords", "", isText));
  let picked = $state<number | null>(null); // capo chosen in the list; null = the best
  let showAll = $state(false);
  let strum = $state<Record<string, number>>({});
  let stops: (() => void)[] = [];

  // Mode "key"
  const fret = $derived(capoFret(soundKey, shapeKey));
  const comfier = $derived.by(() => {
    if (fret <= MAX_CAPO) return null;
    const best = SHAPE_KEYS.map((k) => ({ key: k, fret: capoFret(soundKey, k) })).sort((a, b) => a.fret - b.fret)[0];
    return best;
  });

  // Mode "song"
  const tokens = $derived(parseProgression(text));
  const chords = $derived(tokens.flatMap((t) => (t.chord ? [t.chord] : [])));
  const options = $derived(chords.length ? rankCapo(chords) : []);
  const current = $derived(options.find((o) => o.capo === picked) ?? options[0]);
  const listed = $derived(showAll ? options : options.slice(0, SHORTLIST));
  const unique = $derived([...new Map((current?.shapes ?? []).map((s) => [chordName(s), s])).values()]);

  function setMode(m: Mode) {
    mode = m;
    save("capo-mode", m);
  }

  function setText(value: string) {
    text = value;
    picked = null;
    save("capo-chords", value);
  }

  function play(shape: ParsedChord, capo: number) {
    stops.forEach((stop) => stop());
    const start = getAudio().currentTime + 0.05; // getAudio inside the tap (iOS)
    stops = soundingMidis(shape, capo).map((midi, i) => pluck(midi, start + i * 0.05));
    const name = chordName(shape);
    strum = { ...strum, [name]: (strum[name] ?? 0) + 1 };
  }

  const progName = (shapes: ParsedChord[]) => shapes.map(chordName).join("  ");
  const capoLabel = (n: number) => (n === 0 ? "Bez kapodastera" : `Kapodaster na ${n}. progu`);

  onDestroy(() => stops.forEach((stop) => stop()));
</script>

{#snippet card(shape: ParsedChord, capo: number)}
  {@const name = chordName(shape)}
  {@const v = voicing(shape)}
  <button class="card" onclick={() => play(shape, capo)} aria-label="Zagraj chwyt {name}, brzmi jak {chordName(transpose(shape, capo))}">
    <span class="card-head">
      <strong>{name}</strong>
      <span class="dim">{capo ? `brzmi jak ${chordName(transpose(shape, capo))}` : "dotknij, by zagrać"}{shape.bass === undefined ? "" : `, bas ${NOTE_NAMES[shape.bass]}`}</span>
    </span>
    <Fretboard frets={v.frets} fingers={v.fingers} barre={v.barre} strum={strum[name] ?? 0} />
  </button>
{/snippet}

<div class="capo">
  <div class="modes" role="group" aria-label="Sposób liczenia">
    {#each MODES as m (m.id)}
      <button aria-pressed={mode === m.id} onclick={() => setMode(m.id)}>{m.label}</button>
    {/each}
  </div>

  {#if mode === "key"}
    <fieldset>
      <legend>Chcę brzmieć w tonacji</legend>
      <div class="keys">
        {#each NOTE_NAMES as n, i (n)}
          <button aria-pressed={soundKey === i} onclick={() => ((soundKey = i), save("capo-sound-key", i))}>{n}</button>
        {/each}
      </div>
    </fieldset>
    <fieldset>
      <legend>grając chwytami z</legend>
      <div class="keys five">
        {#each SHAPE_KEYS as k (k)}
          <button aria-pressed={shapeKey === k} onclick={() => ((shapeKey = k), save("capo-shape-key", k))}>{NOTE_NAMES[k]}</button>
        {/each}
      </div>
    </fieldset>

    <p class="answer" aria-live="polite">{capoLabel(fret)}</p>
    <CapoNeck {fret} />
    <p class="why">
      Chwyt {NOTE_NAMES[shapeKey]} {fret ? `z kapodasterem brzmi o ${fret} ${fret === 1 ? "półton" : fret < 5 ? "półtony" : "półtonów"} wyżej` : "brzmi tak, jak się nazywa"},
      czyli jak {NOTE_NAMES[soundKey]}. Tak samo przesuwają się pozostałe chwyty z tej tonacji, durowe i molowe.
    </p>
    {#if comfier}
      <p class="warn">
        To wysoko na gryfie. Wygodniej: chwyty z {NOTE_NAMES[comfier.key]}, {comfier.fret ? `kapodaster na ${comfier.fret}. progu` : "bez kapodastera"}.
      </p>
    {/if}
    {@render card({ root: shapeKey, quality: "" }, fret)}
  {:else}
    <label class="field">
      Akordy utworu, oddzielone spacjami
      <input
        type="text"
        value={text}
        oninput={(e) => setText(e.currentTarget.value)}
        placeholder="np. F#m D A E"
        maxlength="200"
        autocapitalize="off"
        autocorrect="off"
        autocomplete="off"
        spellcheck="false"
        enterkeyhint="done"
        aria-describedby="notation-hint"
      />
    </label>
    <p class="why" id="notation-hint">Notacja angielska: B = H, B♭ wpisz jako Bb lub A#</p>

    {#if tokens.length}
      <ul class="tokens" aria-label="Rozpoznane akordy">
        {#each tokens as t, i (i)}
          <li class:unknown={!t.chord}>{t.chord ? chordName(t.chord) : t.text}</li>
        {/each}
      </ul>
      {#if tokens.some((t) => !t.chord)}
        <p class="warn">Podświetlonych wpisów nie rozpoznaję, liczę bez nich.</p>
      {/if}
    {/if}

    {#if current}
      <p class="answer" aria-live="polite">{capoLabel(current.capo)}</p>
      <CapoNeck fret={current.capo} />

      <ol class="options">
        {#each listed as o (o.capo)}
          <li>
            <button aria-pressed={o.capo === current.capo} class:best={o === options[0]} onclick={() => (picked = o.capo)}>
              <span class="pos">{o.capo ? `${o.capo}. próg` : "bez"}</span>
              <span class="prog">{progName(o.shapes)}</span>
              {#if o === options[0]}<span class="badge">najłatwiej</span>{/if}
            </button>
          </li>
        {/each}
      </ol>
      <button class="more" onclick={() => (showAll = !showAll)}>{showAll ? "Pokaż trzy najlepsze" : "Pokaż wszystkie pozycje"}</button>

      <p class="why">Chwyty poniżej, progi liczone od kapodastera. Dotknij, żeby usłyszeć.</p>
      {#each unique as shape (chordName(shape))}
        {@render card(shape, current.capo)}
      {/each}
    {:else}
      <p class="why">Wpisz akordy utworu, a pokażę, gdzie założyć kapodaster, żeby grać otwartymi chwytami.</p>
    {/if}
  {/if}
</div>

<style>
  .capo {
    display: flex;
    flex-direction: column;
    gap: var(--sp-3);
  }
  button {
    min-height: var(--tap);
    border: 1px solid var(--c-line);
    border-radius: var(--r-sm);
    background: var(--c-panel);
    touch-action: manipulation;
  }
  button[aria-pressed="true"] {
    border-color: var(--c-led);
    background: var(--c-led-soft);
    color: var(--c-led);
  }
  .modes {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: var(--sp-2);
  }
  fieldset {
    margin: 0;
    padding: 0;
    border: 0;
  }
  legend,
  .field {
    padding: 0;
    color: var(--c-text-dim);
    font-size: var(--fs-sm);
  }
  .keys {
    display: grid;
    grid-template-columns: repeat(6, 1fr);
    gap: var(--sp-1);
    margin-top: var(--sp-1);
  }
  .keys.five {
    grid-template-columns: repeat(5, 1fr);
  }
  .keys button {
    font-family: var(--f-display);
    font-weight: 600;
    font-size: var(--fs-lg);
  }
  .answer {
    margin: var(--sp-2) 0 0;
    font-family: var(--f-display);
    font-weight: 600;
    font-size: var(--fs-xl);
    text-align: center;
  }
  .why {
    margin: 0;
    color: var(--c-text-dim);
    font-size: var(--fs-sm);
  }
  .warn {
    margin: 0;
    color: var(--c-warn);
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
  .tokens {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-wrap: wrap;
    gap: var(--sp-1);
  }
  .tokens li {
    padding: 2px var(--sp-2);
    border: 1px solid var(--c-line);
    border-radius: var(--r-sm);
    font-family: var(--f-display);
    font-weight: 600;
  }
  .tokens li.unknown {
    border-color: var(--c-warn);
    color: var(--c-warn);
  }
  .options {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: var(--sp-2);
  }
  .options button {
    width: 100%;
    display: flex;
    align-items: center;
    gap: var(--sp-3);
    padding: var(--sp-2) var(--sp-3);
    text-align: left;
  }
  .options button.best {
    border-width: 2px;
    border-color: var(--c-led);
  }
  .pos {
    flex: none;
    width: 56px;
    color: var(--c-text-dim);
    font-size: var(--fs-sm);
  }
  .prog {
    flex: 1;
    min-width: 0;
    white-space: pre-wrap;
    color: var(--c-text);
    font-family: var(--f-display);
    font-weight: 600;
    font-size: var(--fs-lg);
  }
  .badge {
    flex: none;
    color: var(--c-led);
    font-size: var(--fs-xs);
  }
  .more {
    color: var(--c-led);
  }
  .card {
    display: block;
    width: 100%;
    padding: var(--sp-2);
    border-radius: var(--r-md);
    background: var(--c-surface);
    text-align: left;
  }
  .card-head {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: var(--sp-2);
    padding: 0 var(--sp-1);
  }
  .card-head strong {
    font-family: var(--f-display);
    font-size: var(--fs-xl);
  }
  .dim {
    color: var(--c-text-dim);
    font-size: var(--fs-sm);
  }
</style>
