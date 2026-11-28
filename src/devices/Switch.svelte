<script lang="ts">
  /** SVG group centred at (x, y). value null = no setting. */
  let { x, y, label, options, value }: { x: number; y: number; label: string; options: string[]; value: string | null } =
    $props();

  const selected = $derived(value === null ? -1 : options.indexOf(value));
</script>

<g transform="translate({x} {y})">
  <text class="label" y="-31">{label}</text>
  <rect class="window" x="-34" y="-17" width="68" height="34" rx="5" />
  <text class="option" class:none={selected < 0} y="1">{selected < 0 ? "–" : options[selected]}</text>
  {#each options as _, i}
    <circle class="dot" class:lit={i === selected} cx={(i - (options.length - 1) / 2) * Math.min(7, 60 / options.length)} cy="11" r={options.length > 6 ? 1.6 : 2.2} />
  {/each}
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
  .window {
    fill: #0c0c0d;
    stroke: #55555a;
    stroke-width: 1;
  }
  .option {
    fill: #fff;
    font-size: 13px;
    font-weight: 600;
  }
  .option.none {
    fill: #8d887e;
  }
  .dot {
    fill: #55514a;
  }
  .dot.lit {
    fill: var(--c-led);
  }
</style>
