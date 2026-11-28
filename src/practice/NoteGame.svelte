<script lang="ts">
  import { onDestroy } from "svelte";
  import { createMic, type MicState } from "../audio/mic";
  import { freqToNote, midiToName } from "../audio/notes";
  import { detectPitch, PitchSmoother } from "../audio/pitch";
  import { load, save } from "../lib/storage";
  import { burst } from "../tuner/particles";
  import Fretboard from "./Fretboard.svelte";
  import { applyResult, createRound, NoteListener, type GameState, type Level, type Target } from "./noteGame";

  const ROUND_MS = 60_000;
  const LEVELS: { id: Level; hint: string }[] = [
    { id: 1, hint: "puste struny" },
    { id: 2, hint: "progi 0–3, basowe" },
    { id: 3, hint: "progi 0–5" },
    { id: 4, hint: "progi 0–12" },
  ];
  const STRINGS = ["e", "B", "G", "D", "A", "E"]; // string 1 → 6

  const isLevel = (v: unknown): v is Level => LEVELS.some((l) => l.id === v);
  const isScore = (v: unknown): v is number => typeof v === "number" && v >= 0;

  let level = $state<Level>(load("game-level", 1, isLevel));
  let phase = $state<"ready" | "playing" | "over">("ready");
  let game = $state.raw<GameState>({ score: 0, streak: 0, best: load("game-best", 0, isScore) });
  let target = $state.raw<Target | null>(null);
  let remaining = $state(ROUND_MS);
  let feedback = $state<{ tone: "hit" | "miss"; text: string } | null>(null);
  let newRecord = $state(false);

  let card = $state<HTMLElement>();
  let fx = $state<HTMLCanvasElement>();

  const mic = createMic();
  let micState = $state<MicState>(mic.state());
  const smoother = new PitchSmoother();
  const listener = new NoteListener();
  const buf = new Float32Array(4096);
  let bestBefore = 0;
  let raf = 0;
  let lastFrame = 0;
  let toneTimer: ReturnType<typeof setTimeout> | undefined;
  let dot = $state<"target" | "hit" | "miss">("target");

  const offState = mic.onState((s) => {
    micState = s;
    if (s === "running" && phase === "playing") startLoop();
    else stopLoop();
  });

  function startLoop() {
    if (raf) return;
    lastFrame = performance.now();
    raf = requestAnimationFrame(frame);
  }
  function stopLoop() {
    cancelAnimationFrame(raf);
    raf = 0;
    smoother.reset();
  }

  function frame(now: number) {
    raf = requestAnimationFrame(frame);
    // Clamped so time spent frozen in the background doesn't eat the round.
    remaining -= Math.min(Math.max(now - lastFrame, 0), 100);
    lastFrame = now;
    if (remaining <= 0) return finish();
    if (!target || !mic.read(buf)) return;

    const freq = smoother.push(detectPitch(buf, mic.sampleRate())?.freq ?? null, now);
    const midi = freq === null ? null : freqToNote(freq).midi;
    const verdict = listener.push(midi, now, target.midi);
    if (!verdict || midi === null) return;

    game = applyResult(game, verdict === "hit");
    save("game-best", game.best);
    if (verdict === "hit") {
      feedback = { tone: "hit", text: `Trafione: ${midiToName(midi)}` };
      celebrate();
      target = createRound(level, Math.random, target);
      flashDot("target");
    } else {
      feedback = { tone: "miss", text: `Słyszę ${midiToName(midi)}, szukamy ${midiToName(target.midi)}.` };
      shake();
      flashDot("miss");
    }
  }

  function flashDot(tone: "target" | "miss") {
    clearTimeout(toneTimer);
    dot = tone;
    if (tone === "miss") toneTimer = setTimeout(() => (dot = "target"), 500);
  }

  const reduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

  function celebrate() {
    card?.animate([{ boxShadow: "0 0 0 3px var(--c-ok), 0 0 28px var(--c-ok)" }, { boxShadow: "0 0 0 0 transparent" }], {
      duration: 500,
      easing: "ease-out",
    });
    if (fx) burst(fx, fx.clientWidth / 2, fx.clientHeight / 2, getComputedStyle(fx).getPropertyValue("--c-ok").trim() || "#3ee28a");
  }

  function shake() {
    card?.animate(
      reduced()
        ? [{ opacity: 0.4 }, { opacity: 1 }]
        : [0, -9, 8, -5, 3, 0].map((x) => ({ transform: `translateX(${x}px)` })),
      { duration: 320 },
    );
  }

  function start() {
    game = { score: 0, streak: 0, best: game.best };
    bestBefore = game.best;
    newRecord = false;
    remaining = ROUND_MS;
    feedback = null;
    target = createRound(level, Math.random);
    listener.reset();
    flashDot("target");
    phase = "playing";
    void mic.start(); // called from the tap, as iOS requires
  }

  function leave(next: "ready" | "over") {
    phase = next;
    clearTimeout(toneTimer);
    mic.stop(); // no listening outside a round
    stopLoop();
  }

  function finish() {
    remaining = 0;
    newRecord = game.score > bestBefore;
    leave("over");
  }

  function pickLevel(l: Level) {
    level = l;
    save("game-level", l);
    phase = "ready";
  }

  onDestroy(() => {
    offState();
    stopLoop();
    clearTimeout(toneTimer);
    mic.stop();
  });
</script>

<div class="game">
  <dl class="score">
    <div><dt>Wynik</dt><dd>{game.score}</dd></div>
    <div><dt>Seria</dt><dd>{game.streak}</dd></div>
    <div><dt>Rekord</dt><dd>{game.best}</dd></div>
  </dl>

  {#if phase === "playing" && target}
    <div class="time" role="timer" aria-label="Pozostały czas">
      <span class="bar"><span style:transform="scaleX({remaining / ROUND_MS})"></span></span>
      <span class="secs">{Math.ceil(remaining / 1000)} s</span>
    </div>

    <div class="stage">
      <div class="card" bind:this={card}>
        <svg class="tab" viewBox="0 0 340 118" role="img" aria-label="Tabulatura: struna {target.string}, próg {target.fret}">
          {#each STRINGS as name, i}
            <text class="name" class:here={target.string === i + 1} x="10" y={14 + i * 18 + 5}>{name}</text>
            <line class:here={target.string === i + 1} x1="26" x2="336" y1={14 + i * 18} y2={14 + i * 18} />
          {/each}
          <rect class="pill" x="158" y={14 + (target.string - 1) * 18 - 12} width="46" height="24" rx="12" />
          <text class="fret" x="181" y={14 + (target.string - 1) * 18 + 7}>{target.fret}</text>
        </svg>
        <p class="feedback {feedback?.tone ?? ''}" aria-live="polite">
          {feedback?.text ?? `Zagraj: struna ${target.string} (${STRINGS[target.string - 1]}), ${target.fret === 0 ? "pusta" : `próg ${target.fret}`}`}
        </p>
        <Fretboard frets={[]} highlight={{ string: target.string, fret: target.fret, tone: dot }} />
      </div>
      <canvas class="fx" bind:this={fx} aria-hidden="true"></canvas>

      {#if micState !== "running"}
        <div class="overlay">
          {#if micState === "starting" || micState === "idle"}
            <p>Uruchamiam mikrofon…</p>
          {:else if micState === "suspended"}
            <button class="primary" onclick={() => mic.resume()}>Wznów</button>
            <p>iOS wstrzymał mikrofon. Czas rundy stoi.</p>
          {:else if micState === "denied"}
            <p>Brak dostępu do mikrofonu. Włącz go w Ustawienia › Aplikacje › Safari › Mikrofon i spróbuj ponownie.</p>
            <button class="primary" onclick={() => mic.start()}>Spróbuj ponownie</button>
          {:else if micState === "unsupported"}
            <p>Ta przeglądarka nie udostępnia mikrofonu. Otwórz stronę w Safari na iPhonie.</p>
          {:else}
            <p>Nie udało się uruchomić mikrofonu. Może go używać inna aplikacja.</p>
            <button class="primary" onclick={() => mic.start()}>Spróbuj ponownie</button>
          {/if}
        </div>
      {/if}
    </div>

    <button class="secondary" onclick={() => leave("ready")}>Przerwij</button>
  {:else}
    {#if phase === "over"}
      <div class="result" aria-live="polite">
        <p>Koniec rundy</p>
        <strong>{game.score}</strong>
        <p>{newRecord ? "Nowy rekord." : `Rekord: ${game.best}`}</p>
      </div>
    {/if}

    <div class="levels" role="group" aria-label="Poziom">
      {#each LEVELS as l (l.id)}
        <button aria-pressed={level === l.id} onclick={() => pickLevel(l.id)}>
          <span>Poziom {l.id}</span>
          <small>{l.hint}</small>
        </button>
      {/each}
    </div>
    <button class="primary" onclick={start}>{phase === "over" ? "Jeszcze raz" : "Start, 60 sekund"}</button>
    <p class="note">Zagraj nutę z tabulatury, mikrofon sprawdzi. Gra zakłada strój standardowy, więc najpierw nastrój gitarę.</p>
  {/if}
</div>

<style>
  .game {
    display: flex;
    flex-direction: column;
    gap: var(--sp-3);
  }

  .score {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    margin: 0;
    text-align: center;
  }
  dt {
    color: var(--c-text-dim);
    font-size: var(--fs-sm);
  }
  dd {
    margin: 0;
    font-family: var(--f-display);
    font-weight: 600;
    font-size: var(--fs-lg);
    line-height: 1.1;
    font-variant-numeric: tabular-nums;
  }

  .time {
    display: flex;
    align-items: center;
    gap: var(--sp-2);
    font-family: var(--f-display);
    font-variant-numeric: tabular-nums;
  }
  .bar {
    flex: 1;
    height: 6px;
    overflow: hidden;
    border-radius: 3px;
    background: var(--c-surface);
  }
  .bar span {
    display: block;
    height: 100%;
    background: var(--c-led);
    transform-origin: left;
  }
  .secs {
    min-width: 4ch;
    text-align: right;
  }

  .stage {
    position: relative;
  }
  .card {
    display: flex;
    flex-direction: column;
    gap: var(--sp-2);
    padding: var(--sp-2);
    border-radius: var(--r-md);
    background: var(--c-surface);
  }
  .fx {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    pointer-events: none;
  }

  .tab {
    display: block;
    width: 100%;
    height: auto;
  }
  .tab line {
    stroke: var(--c-line);
    stroke-width: 1.5;
  }
  .tab line.here {
    stroke: var(--c-led);
  }
  .tab text {
    font-family: var(--f-display);
    font-weight: 600;
    text-anchor: middle;
  }
  .tab .name {
    fill: var(--c-text-dim);
    font-size: 15px;
  }
  .tab .name.here {
    fill: var(--c-led);
  }
  .pill {
    fill: var(--c-led);
  }
  .tab .fret {
    fill: var(--c-on-led);
    font-size: 20px;
  }

  .overlay {
    position: absolute;
    inset: 0;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: var(--sp-3);
    padding: var(--sp-4);
    border-radius: var(--r-md);
    background: var(--c-scrim);
    text-align: center;
  }

  .feedback {
    min-height: 1.5em;
    margin: 0;
    text-align: center;
    color: var(--c-text-dim);
  }
  .feedback.hit {
    color: var(--c-ok);
  }
  .feedback.miss {
    color: var(--c-warn);
  }

  .result {
    text-align: center;
  }
  .result p {
    margin: 0;
    color: var(--c-text-dim);
  }
  .result strong {
    display: block;
    font-family: var(--f-display);
    font-size: 5rem;
    line-height: 1.05;
  }

  button {
    min-height: var(--tap);
    border: 1px solid var(--c-line);
    border-radius: var(--r-md);
    background: var(--c-panel);
    touch-action: manipulation;
  }
  .levels {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: var(--sp-2);
  }
  .levels button {
    min-height: 60px;
    font-family: var(--f-display);
    font-weight: 600;
    font-size: var(--fs-lg);
    line-height: 1.1;
  }
  .levels small {
    display: block;
    font-family: var(--f-body);
    font-weight: 400;
    font-size: var(--fs-xs);
    color: var(--c-text-dim);
  }
  .levels button[aria-pressed="true"] {
    border-color: var(--c-led);
    background: var(--c-led-soft);
  }
  .primary {
    min-height: 56px;
    padding: 0 var(--sp-5);
    border-color: var(--c-led);
    background: var(--c-led);
    color: var(--c-on-led);
    font-family: var(--f-display);
    font-weight: 600;
    font-size: var(--fs-lg);
  }
  .secondary {
    color: var(--c-text-dim);
  }
  .note {
    margin: 0;
    color: var(--c-text-dim);
    font-size: var(--fs-sm);
  }
</style>
