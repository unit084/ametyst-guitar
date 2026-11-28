<script lang="ts">
  import { onMount } from "svelte";
  import { formatValue, valueToAngle } from "./knob";

  /** SVG group centred at (x, y): the knob's centre. value null = no setting. */
  let {
    x,
    y,
    label,
    min,
    max,
    value,
    readout,
    animate,
    delay = 0,
  }: {
    x: number;
    y: number;
    label: string;
    min: number;
    max: number;
    value: number | null;
    readout: boolean;
    animate: boolean;
    delay?: number;
  } = $props();

  // Two frames so the browser paints the zero position before the turn starts.
  let turned = $state(false);
  onMount(() => {
    let id = requestAnimationFrame(() => (id = requestAnimationFrame(() => (turned = true))));
    return () => cancelAnimationFrame(id);
  });

  const target = $derived(valueToAngle(value ?? (min + max) / 2, min, max));
  const angle = $derived(animate && !turned && value !== null ? -135 : target);

  const TICKS = Array.from({ length: 11 }, (_, i) => {
    const a = ((-135 + i * 27) * Math.PI) / 180;
    return { i, x: Math.sin(a) * 23, y: -Math.cos(a) * 23 };
  });
  const lit = $derived(value === null ? -1 : Math.floor(((value - min) / (max - min)) * 10 + 1e-6));
</script>

<g transform="translate({x} {y})">
  <text class="label" y="-31">{label}</text>
  {#each TICKS as t (t.i)}
    <circle class="tick" class:lit={t.i <= lit} cx={t.x} cy={t.y} r="1.6" style:transition-delay="{delay + t.i * 25}ms" />
  {/each}
  <circle r="18" class="skirt" />
  <g class="cap" style:transform="rotate({angle}deg)" style:transition-delay="{delay}ms">
    <circle r="14.5" class="face" />
    <line class="pointer" y1="-4" y2="-16" />
  </g>
  {#if readout}
    <text class="value" class:none={value === null} y="38">{value === null ? "–" : formatValue(value)}</text>
  {/if}
</g>

<style>
  text {
    font-family: var(--f-display);
    text-anchor: middle;
  }
  .label {
    fill: #d9d4c8;
    font-size: 12px;
    font-weight: 500;
    letter-spacing: 0.02em;
  }
  .value {
    fill: #fff;
    font-size: 16px;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
  }
  .value.none {
    fill: #8d887e;
  }
  .tick {
    fill: #55514a;
    transition: fill var(--dur-med) linear;
  }
  .tick.lit {
    fill: var(--c-led);
  }
  .skirt {
    fill: #0c0c0d;
    stroke: #3f3f43;
    stroke-width: 1;
  }
  .face {
    fill: #2e2e32;
    stroke: #6d6d73;
    stroke-width: 1.5;
    stroke-dasharray: 2 1.8; /* knurled grip */
  }
  .pointer {
    stroke: #fff;
    stroke-width: 2.5;
    stroke-linecap: round;
  }
  .cap {
    transition: transform 800ms var(--ease-spring);
  }

  @media (prefers-reduced-motion: reduce) {
    .cap {
      transition: none;
    }
  }
</style>
