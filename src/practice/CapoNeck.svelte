<script lang="ts">
  /** A stretch of neck with the capo clamped behind fret `fret` (0 = none). */
  let { fret }: { fret: number } = $props();

  const W = 340;
  const H = 92;
  const NUT = 14;
  const FRETS = 11; // enough for every transposition up to 10, plus one
  const STEP = (W - NUT - 4) / FRETS;
  const stringY = (i: number) => 12 + i * 11;
  const capoX = $derived(NUT + fret * STEP - STEP * 0.42);
</script>

<svg viewBox="0 0 {W} {H}" role="img" aria-label={fret ? `Kapodaster na ${fret}. progu` : "Bez kapodastera"}>
  <rect class="wood" x={NUT} y="6" width={W - NUT - 4} height="68" rx="3" />
  {#each { length: FRETS } as _, i}
    <rect class="wire" x={NUT + (i + 1) * STEP - 1} y="6" width="2" height="68" />
    <text class="number" class:here={fret === i + 1} x={NUT + (i + 0.5) * STEP} y={H - 3}>{i + 1}</text>
  {/each}
  <rect class="nut" x={NUT - 3} y="6" width="5" height="68" />
  {#each { length: 6 } as _, i}
    <line class="string" x1={NUT} x2={W - 4} y1={stringY(i)} y2={stringY(i)} stroke-width={0.8 + i * 0.3} />
  {/each}

  <g class="capo" class:off={fret === 0} style:transform="translateX({capoX}px)">
    <rect class="bar" x="-7" y="1" width="14" height="72" rx="7" />
    <!-- ends above the fret numbers -->
    <rect class="grip" x="-11" y="66" width="22" height="9" rx="4" />
  </g>
</svg>

<style>
  svg {
    display: block;
    width: 100%;
    height: auto;
    overflow: visible;
  }
  .wood {
    fill: #3a2619;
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
  .number {
    fill: var(--c-text-dim);
    font-family: var(--f-display);
    font-weight: 600;
    font-size: 12px;
    text-anchor: middle;
  }
  .number.here {
    fill: var(--c-led);
    font-size: 15px;
  }
  .capo {
    transition:
      transform var(--dur-slow) var(--ease-spring),
      opacity var(--dur-med) linear;
  }
  .capo.off {
    opacity: 0;
  }
  .bar {
    fill: var(--c-led);
    filter: drop-shadow(0 0 6px var(--c-led-glow));
  }
  .grip {
    fill: var(--c-panel);
    stroke: var(--c-led);
  }
  @media (prefers-reduced-motion: reduce) {
    .capo {
      transition: opacity var(--dur-med) linear;
    }
  }
</style>
