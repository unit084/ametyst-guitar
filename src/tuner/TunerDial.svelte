<script lang="ts">
  /**
   * Semicircular dial, ±50 cents. `needle` is the already-smoothed cents
   * value (the parent animates it); null means "no signal" (needle parks
   * at centre, dimmed).
   */
  type Props = {
    needle: number;
    live: boolean;
    inTune: boolean;
    flash: number; // increments on each confirmed in-tune moment
  };
  let { needle, live, inTune, flash }: Props = $props();

  const CX = 160;
  const CY = 170;
  const R = 138;
  const SPAN = 68; // degrees for ±50 cents

  const ticks = Array.from({ length: 21 }, (_, i) => {
    const c = -50 + i * 5;
    const a = ((c / 50) * SPAN * Math.PI) / 180;
    const major = c % 25 === 0;
    const r1 = R - (major ? 18 : 10);
    return {
      c,
      major,
      x1: CX + Math.sin(a) * r1,
      y1: CY - Math.cos(a) * r1,
      x2: CX + Math.sin(a) * R,
      y2: CY - Math.cos(a) * R,
    };
  });

  function arc(fromDeg: number, toDeg: number, r: number) {
    const a0 = (fromDeg * Math.PI) / 180;
    const a1 = (toDeg * Math.PI) / 180;
    const x0 = CX + Math.sin(a0) * r;
    const y0 = CY - Math.cos(a0) * r;
    const x1 = CX + Math.sin(a1) * r;
    const y1 = CY - Math.cos(a1) * r;
    return `M ${x0} ${y0} A ${r} ${r} 0 0 1 ${x1} ${y1}`;
  }

  const zoneDeg = (5 / 50) * SPAN;
  const angle = $derived((Math.max(-50, Math.min(50, needle)) / 50) * SPAN);
</script>

<svg class="dial" class:live class:in-tune={inTune} viewBox="0 0 320 190" role="img" aria-label="Wskaźnik odchyłki w centach">
  <defs>
    <!-- userSpaceOnUse: a perfectly vertical needle has a zero-width bbox,
         which makes an objectBoundingBox filter region empty (needle vanishes). -->
    <filter id="glow" filterUnits="userSpaceOnUse" x="0" y="0" width="320" height="190">
      <feGaussianBlur stdDeviation="3.2" result="b" />
      <feMerge>
        <feMergeNode in="b" />
        <feMergeNode in="SourceGraphic" />
      </feMerge>
    </filter>
  </defs>

  <path class="track" d={arc(-SPAN, SPAN, R + 8)} />
  <path class="zone" d={arc(-zoneDeg, zoneDeg, R + 8)} />

  {#each ticks as t (t.c)}
    <line class="tick" class:major={t.major} x1={t.x1} y1={t.y1} x2={t.x2} y2={t.y2} />
  {/each}

  <text class="scale" x={CX - 128} y={CY + 14} text-anchor="middle">−50</text>
  <text class="scale" x={CX + 128} y={CY + 14} text-anchor="middle">+50</text>

  {#key flash}
    {#if flash > 0}
      <circle class="flash" cx={CX} cy={CY - R - 8} r="14" />
    {/if}
  {/key}

  <g class="needle" style:transform="rotate({angle}deg)" style:transform-origin="{CX}px {CY}px">
    <!-- Pointer only on the outer part of the radius: the note letter sits over the pivot. -->
    <line x1={CX} y1={CY - R * 0.58} x2={CX} y2={CY - R + 4} filter="url(#glow)" />
  </g>
</svg>

<style>
  .dial {
    width: 100%;
    height: auto;
    display: block;
    overflow: visible;
  }

  .track {
    fill: none;
    stroke: var(--c-panel);
    stroke-width: 6;
    stroke-linecap: round;
  }

  .zone {
    fill: none;
    stroke: var(--c-ok);
    stroke-width: 6;
    stroke-linecap: round;
    opacity: 0.35;
    transition: opacity var(--dur-med) var(--ease-out);
  }
  .in-tune .zone {
    opacity: 1;
    filter: drop-shadow(0 0 6px var(--c-ok-glow));
  }

  .tick {
    stroke: var(--c-text-faint);
    stroke-width: 1.5;
  }
  .tick.major {
    stroke: var(--c-text-dim);
    stroke-width: 2.2;
  }

  .scale {
    font-family: var(--f-display);
    font-size: 13px;
    fill: var(--c-text-faint);
  }

  .needle line {
    stroke: var(--c-text-faint);
    stroke-width: 3.2;
    stroke-linecap: round;
    transition: stroke var(--dur-med) var(--ease-out);
  }
  .live .needle line {
    stroke: var(--c-led);
  }
  .live.in-tune .needle line {
    stroke: var(--c-ok);
  }

  .flash {
    fill: var(--c-ok);
    opacity: 0;
    animation: flash 700ms var(--ease-out);
  }

  @keyframes flash {
    0% {
      opacity: 0.9;
      transform: scale(0.4);
    }
    100% {
      opacity: 0;
      transform: scale(3.2);
    }
  }
  .flash {
    transform-box: fill-box;
    transform-origin: center;
  }

  @media (prefers-reduced-motion: reduce) {
    @keyframes flash {
      0% {
        opacity: 0.7;
      }
      100% {
        opacity: 0;
      }
    }
  }
</style>
