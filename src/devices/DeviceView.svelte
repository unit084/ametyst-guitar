<script lang="ts">
  import type { Control, DeviceDef } from "../gear/catalog";
  import Knob from "./Knob.svelte";
  import Switch from "./Switch.svelte";
  import { activePickups, formatValue, layoutCells } from "./knob";

  /** settings null = no tone yet: knobs rest at 12 o'clock, without readouts. */
  let {
    def,
    settings,
    enabled,
    animate,
  }: {
    def: DeviceDef;
    settings: Record<string, number | string> | null;
    enabled: boolean;
    animate: boolean;
  } = $props();

  const uid = $props.id();
  const ROW = 90;

  const style = $derived(def.look.style);
  const count = $derived(def.controls.length);
  const width = $derived(style === "amp" || style === "guitar" ? 340 : 220);
  const cols = $derived(
    style === "amp"
      ? count <= 4 ? count : count <= 6 ? 3 : 4
      : style === "guitar"
        ? Math.min(count, 4)
        : count === 4 ? 2 : Math.min(count, 3),
  );
  const rows = $derived(Math.ceil(count / cols));
  const panelH = $derived(rows * ROW + 6);

  // Vertical offsets per style: where the control panel starts and the total height.
  const panelY = $derived(style === "guitar" ? 180 : style === "amp" ? 10 : 30);
  const height = $derived(
    style === "guitar" ? panelY + panelH + 6 : style === "amp" ? panelH + 112 : panelH + 160,
  );
  const cells = $derived(layoutCells(count, cols, width - 16, ROW));

  // Brand text must stay readable on both white and black enclosures.
  const ink = $derived.by(() => {
    const n = parseInt(def.look.color.slice(1), 16);
    const lum = 0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255);
    return lum > 140 ? "#141414" : "#f4f1ea";
  });

  const num = (c: Control) => {
    const v = settings?.[c.id];
    return typeof v === "number" ? v : null;
  };
  const str = (c: Control) => {
    const v = settings?.[c.id];
    return typeof v === "string" ? v : null;
  };

  const description = $derived(
    [
      `${def.brand} ${def.model}${enabled ? "" : ", wyłączony"}`,
      ...(settings
        ? def.controls.flatMap((c) => {
            const v = settings[c.id];
            return v === undefined ? [] : [`${c.label}: ${typeof v === "number" ? formatValue(v) : v}`];
          })
        : []),
    ].join(", "),
  );

  // Pickup layout of the generic guitars, from neck to bridge. S = single coil, H = humbucker.
  const LAYOUTS: Record<string, ("S" | "H")[]> = {
    "generic-electric": ["S", "S", "S"],
    "generic-hss": ["S", "S", "H"],
    "generic-hh": ["H", "H"],
    "generic-ss": ["S", "S"],
  };
  const pickups = $derived.by(() => {
    const layout = LAYOUTS[def.id] ?? [];
    const sel = settings?.pickup;
    const on = activePickups(typeof sel === "string" ? sel : "");
    return layout.map((type, i) => {
      const place = i === 0 ? "neck" : i === layout.length - 1 ? "bridge" : "middle";
      return { type, active: on[place], x: layout.length === 3 ? [150, 192, 234][i] : [156, 230][i] };
    });
  });
</script>

<svg class="device" class:off={!enabled} class:narrow={width === 220} viewBox="0 0 {width} {height}" role="img" aria-label={description}>
  <defs>
    <linearGradient id="{uid}-shine" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#fff" stop-opacity="0.28" />
      <stop offset="0.35" stop-color="#fff" stop-opacity="0" />
      <stop offset="1" stop-color="#000" stop-opacity="0.35" />
    </linearGradient>
    <radialGradient id="{uid}-burst" cx="0.55" cy="0.5" r="0.62">
      <stop offset="0.35" stop-color="#000" stop-opacity="0" />
      <stop offset="1" stop-color="#000" stop-opacity="0.72" />
    </radialGradient>
    <pattern id="{uid}-cloth" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
      <rect width="6" height="6" fill="#17151a" />
      <rect width="2" height="6" fill="#3a3640" />
    </pattern>
  </defs>

  {#if style === "amp"}
    <rect width={width} height={height} rx="14" fill={def.look.color} />
    <rect width={width} height={height} rx="14" fill="url(#{uid}-shine)" opacity="0.6" />
    <rect x="1" y="1" width={width - 2} height={height - 2} rx="13" fill="none" stroke="#6b6670" stroke-opacity="0.6" />
    <rect x="8" y={panelY} width={width - 16} height={panelH} rx="6" class="plate" />
    <rect x="16" y={panelY + panelH + 8} width={width - 32} height="74" rx="6" fill="url(#{uid}-cloth)" stroke="#77727d" />
    <rect x={width / 2 - 92} y={panelY + panelH + 31} width="184" height="28" rx="4" fill="#0e0d10" />
    <text class="brand" x={width / 2} y={panelY + panelH + 50} fill="#f4f1ea">{def.brand} {def.model}</text>
    <circle class="led" cx={width - 30} cy={panelY + panelH + 22} r="4.5" />
  {:else if style === "guitar"}
    <!-- neck to the left, body to the right -->
    <rect x="0" y="62" width="130" height="24" rx="2" fill="#8a5a32" />
    {#each [18, 38, 60, 84, 108] as fx}
      <rect x={fx} y="62" width="1.5" height="24" fill="#d8d2c4" />
    {/each}
    <path
      id="{uid}-body"
      d="M112 40c-6-22 8-34 30-30 22 5 34 18 66 10 40-12 76-6 102 14 24 20 26 62 4 84-24 24-66 28-104 14-28-10-42 2-66 6-26 4-40-12-28-32 6-10 10-18 4-32-4-12-6-22-8-34z"
      fill={def.look.color}
    />
    <use href="#{uid}-body" fill="url(#{uid}-burst)" />
    <path d="M128 46h124c18 0 30 12 26 30-5 24-34 34-70 32l-56-8c-18-4-30-14-30-28s0-26 6-26z" fill="#f1ece0" opacity="0.9" />
    {#each pickups as p, i (i)}
      <g class="pickup" class:active={p.active}>
        <rect x={p.x - (p.type === "H" ? 14 : 7)} y="50" width={p.type === "H" ? 28 : 14} height="50" rx="5" />
        {#each [57, 64, 71, 78, 85, 92] as py}
          <circle class="pole" cx={p.x - (p.type === "H" ? 6 : 0)} cy={py} r="1.8" />
          {#if p.type === "H"}<circle class="pole" cx={p.x + 6} cy={py} r="1.8" />{/if}
        {/each}
      </g>
    {/each}
    <rect x="258" y="54" width="14" height="42" rx="3" fill="#b9bcc0" />
    {#each [65, 69, 73, 77, 81, 85] as sy}
      <line x1="0" x2="262" y1={sy} y2={sy} stroke="#c9ccd1" stroke-width="0.7" />
    {/each}
    <text class="brand" x={width / 2} y="170" fill="var(--c-text-dim)">{def.brand} {def.model}</text>
    <rect x="8" y={panelY} width={width - 16} height={panelH} rx="8" class="plate" />
  {:else}
    <!-- compact pedal / generic box -->
    <rect width={width} height={height} rx="16" fill={def.look.color} />
    <rect width={width} height={height} rx="16" fill="url(#{uid}-shine)" />
    <circle class="led" cx={width / 2} cy="15" r="5" />
    <rect x="8" y={panelY} width={width - 16} height={panelH} rx="8" class="plate" />
    <text class="brand" x={width / 2} y={panelY + panelH + 24} fill={ink}>{def.brand}</text>
    <text class="model" x={width / 2} y={panelY + panelH + 42} fill={ink}>{def.model}</text>
    <!-- footswitch tread -->
    <rect x="14" y={panelY + panelH + 54} width={width - 28} height="66" rx="8" fill="#141416" />
    {#each [0, 1, 2, 3, 4] as i}
      <rect x="30" y={panelY + panelH + 66 + i * 10} width={width - 60} height="3" rx="1.5" fill="#35353a" />
    {/each}
  {/if}

  <g transform="translate(8 {panelY})">
    {#each def.controls as c, i (c.id)}
      {#if c.kind === "knob"}
        <Knob
          x={cells[i].x}
          y={cells[i].y + 44}
          label={c.label}
          min={c.min}
          max={c.max}
          value={num(c)}
          readout={settings !== null}
          {animate}
          delay={i * 90}
        />
      {:else}
        <Switch x={cells[i].x} y={cells[i].y + 44} label={c.label} options={c.options} value={str(c)} />
      {/if}
    {/each}
  </g>
</svg>

<style>
  .device {
    display: block;
    width: 100%;
    max-width: 360px;
    height: auto;
    margin: 0 auto;
    transition:
      opacity var(--dur-med) linear,
      filter var(--dur-med) linear;
  }
  .device.narrow {
    max-width: 250px;
  }
  .device.off {
    opacity: 0.45;
    filter: grayscale(1);
  }
  .plate {
    fill: #121114;
    fill-opacity: 0.93;
  }
  .brand,
  .model {
    font-family: var(--f-display);
    font-weight: 600;
    font-size: 17px;
    text-anchor: middle;
  }
  .model {
    font-weight: 500;
    font-size: 15px;
  }
  .led {
    fill: var(--c-led);
    filter: drop-shadow(0 0 5px var(--c-led)) drop-shadow(0 0 9px var(--c-led-glow));
  }
  .off .led {
    fill: #4a4750;
    filter: none;
  }
  .pickup rect {
    fill: #1b1a1e;
  }
  .pickup .pole {
    fill: #aeb1b6;
  }
  .pickup.active rect {
    stroke: var(--c-led);
    stroke-width: 2.5;
    filter: drop-shadow(0 0 5px var(--c-led));
  }
  .pickup.active .pole {
    fill: var(--c-led);
  }
</style>
