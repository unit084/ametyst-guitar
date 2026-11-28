<script lang="ts">
  import { fretWindow } from "./chords";

  /**
   * Horizontal neck, laid out like tablature: string 1 (high e) on top, nut on
   * the left. frets: 6 → 1, −1 = muted; pass [] to draw an empty neck.
   * highlight: a single note (string 6…1). strum: bump it to animate a strum.
   */
  let {
    frets,
    fingers,
    barre,
    highlight,
    strum = 0,
  }: {
    frets: number[];
    fingers?: number[];
    barre?: number;
    highlight?: { string: number; fret: number; tone?: "target" | "hit" | "miss" };
    strum?: number;
  } = $props();

  const W = 340;
  const H = 180;
  const LEFT = 34; // room for string names / open and muted marks
  const TOP = 16;
  const GAP = 28; // between strings

  const view = $derived(fretWindow(highlight ? [...frets, highlight.fret] : frets));
  const step = $derived((W - LEFT - 4) / view.count);

  // Row 0 is string 1. Index i in `frets` is string 6 − i.
  const rowY = (string: number) => TOP + (string - 1) * GAP;
  const dotX = (fret: number) => LEFT + (fret - view.first + 0.5) * step;

  const NAMES = ["e", "B", "G", "D", "A", "E"];
  const INLAYS = [3, 5, 7, 9, 12];

  const barreRows = $derived.by(() => {
    if (!barre) return null;
    const strings = frets.flatMap((f, i) => (f >= barre ? [6 - i] : []));
    return strings.length ? { top: rowY(Math.min(...strings)), bottom: rowY(Math.max(...strings)) } : null;
  });

  const description = $derived(
    highlight
      ? `Gryf: struna ${highlight.string}, próg ${highlight.fret}`
      : `Gryf, od struny 6 do 1: ${frets.map((f) => (f < 0 ? "x" : f)).join(" ")}`,
  );
</script>

<svg class="neck" viewBox="0 0 {W} {H}" role="img" aria-label={description}>
  <rect class="wood" x={LEFT} y={TOP - 12} width={W - LEFT - 4} height={GAP * 5 + 24} rx="3" />

  {#each { length: view.count } as _, i}
    {@const fret = view.first + i}
    {#if INLAYS.includes(fret)}
      <circle class="inlay" cx={dotX(fret)} cy={fret === 12 ? rowY(2) + GAP / 2 : rowY(3) + GAP / 2} r="5" />
      {#if fret === 12}<circle class="inlay" cx={dotX(fret)} cy={rowY(4) + GAP / 2} r="5" />{/if}
    {/if}
    <rect class="wire" x={LEFT + (i + 1) * step - 1.5} y={TOP - 12} width="2" height={GAP * 5 + 24} />
    <text class="number" x={dotX(fret)} y={H - 3}>{fret}</text>
  {/each}
  {#if view.first === 1}
    <rect class="nut" x={LEFT - 2} y={TOP - 12} width="5" height={GAP * 5 + 24} />
  {/if}

  {#each NAMES as name, i}
    {@const f = frets[5 - i]}
    <line class="string" x1={LEFT} x2={W - 4} y1={rowY(i + 1)} y2={rowY(i + 1)} stroke-width={0.9 + i * 0.4} />
    <text class="name" x="8" y={rowY(i + 1) + 5}>{name}</text>
    {#if f === -1}
      <path class="muted" d="M20 {rowY(i + 1) - 4}l8 8m0 -8l-8 8" />
    {:else if f === 0}
      <circle class="open" cx="24" cy={rowY(i + 1)} r="4.5" />
    {/if}
  {/each}

  {#if strum > 0}
    {#key strum}
      {#each frets as f, i}
        {#if f >= 0}
          <line class="ringing" x1={LEFT} x2={W - 4} y1={rowY(6 - i)} y2={rowY(6 - i)} style:animation-delay="{i * 70}ms" />
        {/if}
      {/each}
    {/key}
  {/if}

  {#if barreRows && barre}
    <rect class="barre" x={dotX(barre) - 9} y={barreRows.top - 10} width="18" height={barreRows.bottom - barreRows.top + 20} rx="9" />
  {/if}

  {#each frets as f, i}
    {#if f > 0}
      <circle class="dot" cx={dotX(f)} cy={rowY(6 - i)} r="11" />
      {#if fingers?.[i]}
        <text class="finger" x={dotX(f)} y={rowY(6 - i) + 5}>{fingers[i]}</text>
      {/if}
    {/if}
  {/each}

  {#if highlight}
    <circle
      class="dot target {highlight.tone ?? 'target'}"
      cx={highlight.fret === 0 ? 24 : dotX(highlight.fret)}
      cy={rowY(highlight.string)}
      r="11"
    />
  {/if}
</svg>

<style>
  .neck {
    display: block;
    width: 100%;
    height: auto;
  }
  text {
    font-family: var(--f-display);
    font-weight: 600;
    text-anchor: middle;
  }
  .wood {
    fill: #3a2619;
  }
  .inlay {
    fill: #d9cfc0;
    opacity: 0.35;
  }
  .wire {
    fill: #a9adb4;
  }
  .nut {
    fill: #efe8d8;
  }
  .string {
    stroke: #cfd2d8;
  }
  .ringing {
    stroke: var(--c-led);
    stroke-width: 3;
    opacity: 0;
    animation: ring 900ms ease-out;
  }
  @keyframes ring {
    0% {
      opacity: 1;
      transform: translateY(0);
    }
    15% {
      transform: translateY(2px);
    }
    30% {
      transform: translateY(-2px);
    }
    45% {
      transform: translateY(1px);
    }
    60% {
      transform: translateY(-1px);
    }
    100% {
      opacity: 0;
    }
  }
  .name {
    fill: var(--c-text-dim);
    font-size: 14px;
  }
  .number {
    fill: var(--c-text-dim);
    font-size: 12px;
  }
  .muted {
    stroke: var(--c-text-dim);
    stroke-width: 1.8;
    fill: none;
  }
  .open {
    stroke: var(--c-text);
    stroke-width: 1.8;
    fill: none;
  }
  .barre,
  .dot {
    fill: var(--c-led);
  }
  .barre {
    opacity: 0.75;
  }
  .finger {
    fill: var(--c-on-led);
    font-size: 15px;
  }
  .target {
    filter: drop-shadow(0 0 6px var(--c-led));
  }
  .target.hit {
    fill: var(--c-ok);
    filter: drop-shadow(0 0 8px var(--c-ok));
  }
  .target.miss {
    fill: var(--c-warn);
    filter: none;
  }

  @media (prefers-reduced-motion: reduce) {
    @keyframes ring {
      from {
        opacity: 1;
      }
      to {
        opacity: 0;
      }
    }
  }
</style>
