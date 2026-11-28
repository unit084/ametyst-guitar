<script lang="ts">
  import { onMount } from "svelte";
  import type { ToneResult } from "../claude/toneSchema";

  /** ring: the % dial; details: per-area breakdown and upgrades. */
  let { accuracy, show }: { accuracy: ToneResult["accuracy"]; show: "ring" | "details" } = $props();

  const AREA_LABEL: Record<string, string> = {
    wzmacniacz: "Wzmacniacz",
    przester: "Przester",
    efekty: "Efekty",
    gitara: "Gitara",
  };
  const ORDER = ["wzmacniacz", "przester", "efekty", "gitara"];

  const R = 54;
  const C = 2 * Math.PI * R;
  const ARC = 0.75; // 270° sweep, like a knob's travel

  let shown = $state(0);
  let animating = $state(true);
  const target = $derived(accuracy.overall);
  const breakdown = $derived([...accuracy.breakdown].sort((a, b) => ORDER.indexOf(a.area) - ORDER.indexOf(b.area)));

  onMount(() => {
    if (show !== "ring") {
      animating = false;
      return;
    }
    const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced) {
      animating = false;
      return;
    }
    const start = performance.now();
    const DUR = 1100;
    let raf = requestAnimationFrame(function step(now) {
      const t = Math.min(1, (now - start) / DUR);
      shown = Math.round(target * (1 - Math.pow(1 - t, 3)));
      if (t < 1) raf = requestAnimationFrame(step);
      else animating = false;
    });
    return () => cancelAnimationFrame(raf);
  });

  // After the intro, follow the score directly (e.g. after a refinement).
  $effect(() => {
    const t = target;
    if (!animating) shown = t;
  });

  const dash = $derived(`${(shown / 100) * C * ARC} ${C}`);
  const track = `${C * ARC} ${C}`;
  const SEGS = 10;
</script>

<section class="meter" aria-label={show === "ring" ? "Dokładność względem oryginału" : "Rozbicie dokładności"}>
  {#if show === "ring"}
  <div class="ring-wrap">
    <svg viewBox="0 0 140 140" class="ring" role="img" aria-label="{target} procent, szacunek">
      <g transform="rotate(135 70 70)">
        <circle class="track" cx="70" cy="70" r={R} stroke-dasharray={track} />
        <circle class="value" cx="70" cy="70" r={R} stroke-dasharray={dash} />
      </g>
    </svg>
    <div class="readout" aria-hidden="true">
      <span class="pct">{shown}<span class="sign">%</span></span>
      <span class="est">szacunek</span>
    </div>
  </div>
  {:else}

  {#if breakdown.length}
    <ul class="areas">
      {#each breakdown as b (b.area)}
        <li>
          <div class="area-head">
            <span>{AREA_LABEL[b.area]}</span>
            <span class="score">{b.score}%</span>
          </div>
          <div class="leds" aria-hidden="true">
            {#each Array.from({ length: SEGS }, (_, i) => i) as i (i)}
              <span class:lit={i < Math.round(b.score / 10)}></span>
            {/each}
          </div>
          {#if b.why}<p class="why">{b.why}</p>{/if}
        </li>
      {/each}
    </ul>
  {/if}

  {#if accuracy.upgrades.length}
    <div class="upgrades">
      <h3>Co podniesie wynik</h3>
      <ul>
        {#each accuracy.upgrades as u (u.gear)}
          <li>
            <span class="gear">{u.gear}</span>
            <span class="new">do {u.newScore}%</span>
            {#if u.why}<p class="why">{u.why}</p>{/if}
          </li>
        {/each}
      </ul>
    </div>
  {/if}
  {/if}
</section>

<style>
  .meter {
    display: flex;
    flex-direction: column;
    gap: var(--sp-4);
  }

  .ring-wrap {
    position: relative;
    width: 188px;
    margin: 0 auto;
  }
  .ring {
    display: block;
    width: 100%;
    height: auto;
  }
  .track,
  .value {
    fill: none;
    stroke-width: 9;
    stroke-linecap: round;
  }
  .track {
    stroke: var(--c-panel);
  }
  .value {
    stroke: var(--c-led);
    filter: drop-shadow(0 0 6px var(--c-led-glow));
  }

  .readout {
    position: absolute;
    inset: 0;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
  }
  .pct {
    font-family: var(--f-display);
    font-weight: 600;
    font-size: 3.4rem;
    line-height: 1;
    font-variant-numeric: tabular-nums;
  }
  .sign {
    font-size: var(--fs-xl);
    color: var(--c-text-dim);
    margin-left: 2px;
  }
  .est {
    margin-top: 2px;
    font-size: var(--fs-sm);
    color: var(--c-text-dim);
  }

  .areas,
  .upgrades ul {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: var(--sp-3);
  }

  .area-head {
    display: flex;
    justify-content: space-between;
    font-family: var(--f-display);
    font-weight: 500;
  }
  .score {
    font-variant-numeric: tabular-nums;
    color: var(--c-text-dim);
  }

  .leds {
    display: grid;
    grid-template-columns: repeat(10, 1fr);
    gap: 4px;
    margin-top: 4px;
  }
  .leds span {
    height: 6px;
    border-radius: 2px;
    background: var(--c-panel);
  }
  .leds span.lit {
    background: var(--c-led);
    box-shadow: 0 0 6px var(--c-led-glow);
  }

  .why {
    margin: 4px 0 0;
    font-size: var(--fs-sm);
    color: var(--c-text-dim);
  }

  .upgrades h3 {
    margin: 0 0 var(--sp-2);
    font-family: var(--f-display);
    font-weight: 600;
    font-size: var(--fs-md);
  }
  .upgrades li {
    display: grid;
    grid-template-columns: 1fr auto;
    column-gap: var(--sp-3);
    padding: var(--sp-3);
    border: 1px solid var(--c-line);
    border-radius: var(--r-md);
  }
  .upgrades .why {
    grid-column: 1 / -1;
  }
  .gear {
    font-weight: 600;
  }
  .new {
    font-family: var(--f-display);
    font-weight: 600;
    color: var(--c-led);
    font-variant-numeric: tabular-nums;
  }
</style>
