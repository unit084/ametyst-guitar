<script lang="ts">
  import { onDestroy, onMount } from "svelte";
  import { createMic, type MicState } from "../audio/mic";
  import { midiToName } from "../audio/notes";
  import { PitchTracker } from "../audio/pitch";
  import { load, save } from "../lib/storage";
  import { createScreenLock } from "../tuner/screenLock";
  import { createFft, findTrigger, freqToAxis, makeBands, readBands, SCENE_MAX_HZ, type Bands } from "./scene";

  type View = "spectrum" | "scope" | "falls";
  const VIEWS: { id: View; label: string }[] = [
    { id: "spectrum", label: "Spektrum" },
    { id: "scope", label: "Oscyloskop" },
    { id: "falls", label: "Spektrogram" },
  ];
  /** Open strings, then the A octaves above them. */
  const AXIS: [string, number][] = [
    ["E2", 82.4], ["A2", 110], ["D3", 146.8], ["G3", 196], ["B3", 246.9], ["E4", 329.6],
    ["A4", 440], ["A5", 880], ["A6", 1760], ["A7", 3520],
  ];
  const FFT_SIZE = 4096;
  const BAND_COUNT = 72;
  const HARMONICS = 8;
  const MARKS = ["ton", "2", "3", "4", "5", "6", "7", "8"]; // built once: no strings made per frame
  const AXIS_H = 18;

  const isView = (v: unknown): v is View => VIEWS.some((x) => x.id === v);

  let view = $state<View>(load("scene-view", "spectrum", isView));
  let full = $state(false);
  let note = $state("–");
  let detail = $state("Zagraj coś");
  let canvas = $state<HTMLCanvasElement>();

  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const mic = createMic();
  const screenLock = createScreenLock(() => navigator.wakeLock?.request("screen"));
  let micState = $state<MicState>(mic.state());
  const offState = mic.onState((s) => {
    micState = s;
    if (s === "running") {
      start();
      screenLock.on();
    } else {
      stop();
      screenLock.off();
    }
  });

  // Everything the loop touches is set up once, so a frame allocates nothing.
  const buf = new Float32Array(FFT_SIZE);
  const fft = createFft(FFT_SIZE);
  const pitch = new PitchTracker();
  const levels = new Float32Array(BAND_COUNT);
  const peaks = new Float32Array(BAND_COUNT);
  const axisX = new Float32Array(AXIS.length);
  const palette = new Uint8ClampedArray(256 * 3);
  let bands: Bands | null = null;
  let bandsRate = 0;
  let ctx: CanvasRenderingContext2D | null = null;
  let width = 0;
  let height = 0;
  let dpr = 1;
  let fill: CanvasGradient | string = "";
  let row: ImageData | null = null;
  let columnBand = new Int32Array(0);
  const colour = { bg: "", line: "", text: "", led: "", glow: "", ok: "" };
  let raf = 0;
  let frames = 0;
  let gain = 1;
  let shownMidi = -1;
  let shownCents = 999;

  function readColours(el: Element) {
    const css = getComputedStyle(el);
    const token = (name: string) => css.getPropertyValue(name).trim();
    colour.bg = token("--c-bg");
    colour.line = token("--c-line");
    colour.text = token("--c-text-dim");
    colour.led = token("--c-led");
    colour.glow = token("--c-led-glow");
    colour.ok = token("--c-ok");
    // Waterfall: background → amethyst → white.
    const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
    const stops = [rgb(colour.bg), [74, 40, 130], rgb(colour.led), [255, 255, 255]];
    for (let i = 0; i < 256; i++) {
      const t = (i / 255) * (stops.length - 1);
      const k = Math.min(stops.length - 2, Math.floor(t));
      for (let c = 0; c < 3; c++) palette[i * 3 + c] = stops[k][c] + (stops[k + 1][c] - stops[k][c]) * (t - k);
    }
  }

  function resize() {
    const el = canvas;
    if (!el) return;
    ctx = el.getContext("2d", { alpha: false });
    if (!ctx) return;
    dpr = Math.min(devicePixelRatio || 1, 2); // sharper costs frames, not looks
    width = el.clientWidth;
    height = el.clientHeight;
    el.width = Math.round(width * dpr);
    el.height = Math.round(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    readColours(el);
    const gradient = ctx.createLinearGradient(0, height - AXIS_H, 0, 0);
    gradient.addColorStop(0, "#4a2882");
    gradient.addColorStop(0.7, colour.led);
    gradient.addColorStop(1, "#ffffff");
    fill = gradient;
    for (let i = 0; i < AXIS.length; i++) axisX[i] = freqToAxis(AXIS[i][1]) * width;
    row = ctx.createImageData(el.width, Math.max(1, Math.round(1.5 * dpr)));
    columnBand = new Int32Array(el.width);
    for (let x = 0; x < el.width; x++) columnBand[x] = Math.min(BAND_COUNT - 1, Math.floor((x / el.width) * BAND_COUNT));
    clear();
  }

  function clear() {
    if (!ctx) return;
    ctx.fillStyle = colour.bg;
    ctx.fillRect(0, 0, width, height);
    drawAxis();
  }

  function drawAxis() {
    if (!ctx || view === "scope") return;
    ctx.fillStyle = colour.bg;
    ctx.fillRect(0, height - AXIS_H, width, AXIS_H);
    ctx.fillStyle = colour.text;
    ctx.font = "600 11px 'Barlow Condensed', sans-serif";
    ctx.textAlign = "center";
    for (let i = 0; i < AXIS.length; i++) ctx.fillText(AXIS[i][0], axisX[i], height - 5);
  }

  function showNote(f0: number | null) {
    if (f0 === null) {
      if (shownMidi !== -1) {
        shownMidi = -1;
        note = "–";
        detail = "Zagraj coś";
      }
      return;
    }
    const exact = 69 + 12 * Math.log2(f0 / 440);
    const midi = Math.round(exact);
    const cents = Math.round((exact - midi) * 100);
    if (midi === shownMidi && Math.abs(cents - shownCents) < 3) return;
    shownMidi = midi;
    shownCents = cents;
    note = midiToName(midi);
    detail = `${f0.toFixed(1).replace(".", ",")} Hz, ${cents > 0 ? "+" : ""}${cents} ct`;
  }

  function drawSpectrum(f0: number | null) {
    if (!ctx) return;
    const floor = height - AXIS_H;
    ctx.fillStyle = colour.bg;
    ctx.fillRect(0, 0, width, floor);

    // Harmonic markers behind the bars.
    if (f0 !== null) {
      for (let k = 1; k <= HARMONICS && k * f0 <= SCENE_MAX_HZ; k++) {
        const x = freqToAxis(k * f0) * width;
        ctx.fillStyle = k === 1 ? colour.ok : colour.line;
        ctx.fillRect(x - (k === 1 ? 1 : 0.5), 14, k === 1 ? 2 : 1, floor - 14);
        ctx.fillStyle = k === 1 ? colour.ok : colour.text;
        ctx.font = "600 11px 'Barlow Condensed', sans-serif";
        ctx.textAlign = "center";
        ctx.fillText(MARKS[k - 1], x, 10);
      }
    }

    const step = width / BAND_COUNT;
    ctx.fillStyle = fill;
    for (let i = 0; i < BAND_COUNT; i++) {
      const h = levels[i] * (floor - 18);
      ctx.fillRect(i * step + 0.5, floor - h, Math.max(1, step - 1.5), h);
    }
    ctx.fillStyle = colour.text;
    for (let i = 0; i < BAND_COUNT; i++) {
      peaks[i] = Math.max(levels[i], peaks[i] - (reduced ? 0.04 : 0.008));
      if (peaks[i] > 0.02) ctx.fillRect(i * step + 0.5, floor - peaks[i] * (floor - 18) - 2, Math.max(1, step - 1.5), 1.5);
    }
  }

  function drawScope(f0: number | null, rate: number) {
    if (!ctx) return;
    ctx.fillStyle = colour.bg;
    ctx.fillRect(0, 0, width, height);
    const mid = height / 2;
    ctx.fillStyle = colour.line;
    ctx.fillRect(0, mid, width, 1);
    for (let i = 1; i < 8; i++) ctx.fillRect((i * width) / 8, 0, 1, height);

    const period = f0 === null ? null : rate / f0;
    // Two waves of the note; without one, a fixed 20 ms.
    const span = period === null ? rate * 0.02 : period * 2;
    const startAt = findTrigger(buf, period, Math.ceil(span)) ?? 0;

    let top = 0;
    for (let i = 0; i < buf.length; i += 4) if (Math.abs(buf[i]) > top) top = Math.abs(buf[i]);
    // Quiet playing (an unplugged electric) still fills the screen; noise doesn't.
    gain += (0.9 / Math.max(top, 0.03) - gain) * 0.15;

    ctx.strokeStyle = f0 === null ? colour.text : colour.led;
    ctx.lineWidth = 2.5;
    ctx.lineJoin = "round";
    if (!reduced) {
      ctx.shadowColor = colour.glow;
      ctx.shadowBlur = 8;
    }
    ctx.beginPath();
    for (let x = 0; x <= width; x++) {
      const at = startAt + (x / width) * span;
      const i = Math.floor(at);
      if (i + 1 >= buf.length) break;
      const v = buf[i] + (buf[i + 1] - buf[i]) * (at - i);
      const y = mid - Math.max(-1, Math.min(1, v * gain)) * (mid - 12);
      if (x === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
    ctx.shadowBlur = 0;

    ctx.fillStyle = colour.text;
    ctx.font = "600 12px 'Barlow Condensed', sans-serif";
    ctx.textAlign = "left";
    ctx.fillText(period === null ? "20 ms" : "dwa okresy dźwięku", 8, height - 8);
  }

  function drawFalls(f0: number | null) {
    const el = canvas;
    if (!ctx || !el || !row) return;
    const bottom = el.height - Math.round(AXIS_H * dpr); // device pixels
    const shift = row.height;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(el, 0, 0, el.width, bottom - shift, 0, shift, el.width, bottom - shift);
    const data = row.data;
    for (let x = 0; x < el.width; x++) {
      const p = Math.round(levels[columnBand[x]] * 255) * 3;
      for (let y = 0; y < shift; y++) {
        const o = (y * el.width + x) * 4;
        data[o] = palette[p];
        data[o + 1] = palette[p + 1];
        data[o + 2] = palette[p + 2];
        data[o + 3] = 255;
      }
    }
    ctx.putImageData(row, 0, 0);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // The axis strip carries the harmonic markers, so they aren't baked into history.
    drawAxis();
    if (f0 === null) return;
    for (let k = 1; k <= HARMONICS && k * f0 <= SCENE_MAX_HZ; k++) {
      const x = freqToAxis(k * f0) * width;
      ctx.fillStyle = k === 1 ? colour.ok : colour.led;
      ctx.fillRect(x - 1, height - AXIS_H, 2, k === 1 ? 6 : 4);
    }
  }

  function frame(now: number) {
    raf = requestAnimationFrame(frame);
    if (reduced && frames++ % 4 !== 0) return;
    if (!mic.read(buf)) return;
    const rate = mic.sampleRate();
    if (rate !== bandsRate) {
      bandsRate = rate;
      bands = makeBands(BAND_COUNT, FFT_SIZE, rate);
    }
    const u = pitch.update(buf, rate, now);
    const f0 = u.freq ?? u.raw;
    showNote(f0);
    if (view === "scope") drawScope(f0, rate);
    else {
      readBands(fft(buf), bands!, levels);
      if (view === "spectrum") drawSpectrum(f0);
      else drawFalls(f0);
    }
  }

  function start() {
    if (!raf) raf = requestAnimationFrame(frame);
  }
  function stop() {
    cancelAnimationFrame(raf);
    raf = 0;
    pitch.reset();
    showNote(null);
  }

  function pick(v: View) {
    view = v;
    save("scene-view", v);
    peaks.fill(0);
    clear();
  }

  onMount(() => {
    const observer = new ResizeObserver(resize);
    if (canvas) observer.observe(canvas);
    return () => observer.disconnect();
  });

  onDestroy(() => {
    offState();
    stop();
    screenLock.off();
    mic.stop(); // no listening outside this view
  });
</script>

<svelte:window onkeydown={(e) => e.key === "Escape" && (full = false)} />
<svelte:document onvisibilitychange={() => document.visibilityState === "visible" && screenLock.refresh()} />

<div class="scene" class:full>
  <div class="views" role="group" aria-label="Widok">
    {#each VIEWS as v (v.id)}
      <button aria-pressed={view === v.id} onclick={() => pick(v.id)}>{v.label}</button>
    {/each}
  </div>

  <div class="readout">
    <output class="note" aria-label="Nuta">{note}</output>
    <span class="detail">{detail}</span>
    <button class="fullscreen" onclick={() => (full = !full)}>{full ? "Zamknij pełny ekran" : "Pełny ekran"}</button>
  </div>

  <div class="stage">
    <canvas bind:this={canvas} aria-hidden="true"></canvas>
    {#if micState !== "running"}
      <div class="overlay">
        {#if micState === "idle" || micState === "starting"}
          <button class="primary" onclick={() => mic.start()} disabled={micState === "starting"}>
            {micState === "starting" ? "Uruchamiam…" : "Włącz scenę"}
          </button>
          <p>Scena rysuje to, co słyszy mikrofon. Dźwięk nie opuszcza telefonu.</p>
        {:else if micState === "suspended"}
          <button class="primary" onclick={() => mic.resume()}>Wznów</button>
          <p>iOS wstrzymał mikrofon.</p>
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
</div>

<style>
  .scene {
    display: flex;
    flex-direction: column;
    gap: var(--sp-3);
  }
  .scene.full {
    position: fixed;
    inset: 0;
    z-index: 30; /* above the tab bar: iPhone Safari has no element fullscreen */
    padding: calc(var(--safe-top) + var(--sp-2)) calc(var(--safe-right) + var(--sp-2)) calc(var(--safe-bottom) + var(--sp-2))
      calc(var(--safe-left) + var(--sp-2));
    background: var(--c-bg);
  }

  button {
    min-height: var(--tap);
    border: 1px solid var(--c-line);
    border-radius: var(--r-sm);
    background: var(--c-panel);
    touch-action: manipulation;
  }
  .views {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: var(--sp-1);
  }
  .views button {
    min-width: 0;
    padding: 0;
    font-family: var(--f-display);
    font-weight: 600;
  }
  .views button[aria-pressed="true"] {
    border-color: var(--c-led);
    background: var(--c-led-soft);
    color: var(--c-led);
  }

  .readout {
    display: flex;
    align-items: center;
    gap: var(--sp-3);
  }
  .note {
    min-width: 3.2ch;
    font-family: var(--f-display);
    font-weight: 600;
    font-size: var(--fs-xxl);
    line-height: 1;
  }
  .detail {
    flex: 1;
    color: var(--c-text-dim);
    font-size: var(--fs-sm);
    font-variant-numeric: tabular-nums;
  }
  .fullscreen {
    padding: 0 var(--sp-3);
    font-size: var(--fs-sm);
  }

  .stage {
    position: relative;
    height: clamp(260px, calc(100dvh - var(--safe-top) - var(--safe-bottom) - 390px), 460px);
    overflow: hidden;
    border: 1px solid var(--c-line);
    border-radius: var(--r-md);
  }
  .full .stage {
    flex: 1;
    height: auto;
    min-height: 0;
  }
  canvas {
    display: block;
    width: 100%;
    height: 100%;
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
    background: var(--c-scrim);
    text-align: center;
  }
  .overlay p {
    margin: 0;
    max-width: 32ch;
    color: var(--c-text-dim);
    font-size: var(--fs-sm);
  }
  .primary {
    min-height: 52px;
    padding: 0 var(--sp-6);
    border: 0;
    border-radius: 999px;
    background: var(--c-led);
    color: var(--c-on-led);
    font-family: var(--f-display);
    font-weight: 600;
    font-size: var(--fs-lg);
  }
</style>
