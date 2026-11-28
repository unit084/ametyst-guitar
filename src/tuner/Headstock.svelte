<script lang="ts">
  import type { HeadstockStyle } from "../audio/customTunings";
  import { midiToName } from "../audio/notes";

  /**
   * String buttons beside the headstock; each sits level with its tuning peg.
   * "inline": six pegs on one side, laid out like tablature (string 1 on top).
   * "split": 3+3 as on most acoustics, bass strings on the left. A tap plays
   * the reference tone (the parent decides what else it does).
   */
  let {
    strings,
    active,
    ringing,
    tuned,
    selectable,
    playing,
    onselect,
    layout = "inline",
    warn = new Set<number>(),
  }: {
    strings: number[]; // MIDI, string 6 → 1
    active: number | null; // index currently heard or selected
    ringing: boolean;
    tuned: Set<number>;
    selectable: boolean;
    playing: { index: number; tap: number } | null; // tap restarts the animation
    onselect: (index: number) => void;
    layout?: HeadstockStyle;
    warn?: Set<number>; // strings tuned dangerously high
  } = $props();

  const ROW = 44;
  const GAP = 2;
  const NUT = 276;
  const HEIGHT = 298;

  type Peg = { index: number; midi: number; side: "left" | "right"; y: number; slot: number; gauge: number; letter: string };

  const split = $derived(layout === "split");
  const width = $derived(split ? 220 : 200);
  const post = (side: Peg["side"]) => (side === "left" ? (split ? 62 : 52) : 158);

  const pegs = $derived.by((): Peg[] => {
    const peg = (index: number, side: Peg["side"], y: number, slot: number): Peg => ({
      index,
      midi: strings[index],
      side,
      y,
      slot,
      gauge: 0.8 + (5 - index) * 0.35,
      letter: midiToName(strings[index]).replace(/-?\d+$/, ""),
    });
    if (layout === "split") {
      // Nut slots run E…e from left to right. Left: D, A, E from the top;
      // right: G, B, e — so no strings cross.
      const slot = (index: number) => 80 + index * 13;
      return [
        ...[2, 1, 0].map((index, row) => peg(index, "left", 66 + row * 78, slot(index))),
        ...[3, 4, 5].map((index, row) => peg(index, "right", 66 + row * 78, slot(index))),
      ];
    }
    // Top row is string 1 (index 5). Its string runs to the rightmost slot.
    return [5, 4, 3, 2, 1, 0].map((index, row) => peg(index, "left", row * (ROW + GAP) + ROW / 2, 150 - row * 14));
  });
</script>

{#snippet column(side: Peg["side"])}
  <div
    class="column"
    class:split
    style:height="{HEIGHT}px"
    role={selectable ? "radiogroup" : "group"}
    aria-label="Struny, dotknij, by usłyszeć wzorzec"
  >
    {#each pegs.filter((p) => p.side === side) as s (s.index)}
      <!-- type="button": inside the editor form a bare button would save it -->
      <button
        type="button"
        class="str"
        style:top="{s.y - ROW / 2}px"
        class:active={active === s.index}
        class:tuned={tuned.has(s.index)}
        class:warn={warn.has(s.index)}
        class:playing={playing?.index === s.index}
        role={selectable ? "radio" : undefined}
        aria-checked={selectable ? active === s.index : undefined}
        aria-label="Struna {6 - s.index}: {midiToName(s.midi)}{tuned.has(s.index) ? ', nastrojona' : ''}{warn.has(s.index) ? ', ryzyko zerwania' : ''}"
        onclick={() => onselect(s.index)}
      >
        {s.letter}
        {#if playing?.index === s.index}
          {#key playing.tap}<span class="wave" aria-hidden="true"></span>{/key}
        {/if}
      </button>
    {/each}
  </div>
{/snippet}

<div class="head">
  {@render column("left")}

  <svg {width} height={HEIGHT} viewBox="0 0 {width} {HEIGHT}" aria-hidden="true">
    <!-- neck below the nut -->
    <rect class="neck" x="72" y={NUT} width="86" height={HEIGHT - NUT} />
    <path
      class="face"
      d={split
        ? `M74 ${NUT}C74 262 56 250 52 226L44 44C42 22 56 10 76 14C92 18 98 4 110 4S128 18 144 14C164 10 178 22 176 44L168 226C164 250 156 262 156 ${NUT}Z`
        : `M72 ${NUT}C72 262 40 260 36 236V30C36 8 58 0 88 2C140 4 188 18 188 58C188 86 160 90 150 112C140 134 158 220 158 ${NUT}Z`}
    />
    <rect class="nut" x="70" y={NUT - 3} width="90" height="6" rx="2" />

    <g transform={split ? "translate(110 176)" : "translate(166 62)"}>
      <path class="gem" d="M0 20C-5 15-13 3-13-5C-13-11-7-14 0-14S13-11 13-5C13 3 5 15 0 20Z" />
    </g>
    <text class="brand" transform={split ? "translate(110 36)" : "translate(150 150) rotate(-90)"}>Ametyst</text>

    {#each pegs as s (s.index)}
      {@const x = post(s.side)}
      {@const out = s.side === "left" ? -1 : 1}
      <g class="peg" class:active={active === s.index} class:tuned={tuned.has(s.index)}>
        <rect class="shaft" x={out < 0 ? x - (split ? 48 : 38) : x} y={s.y - 2.5} width={split ? 48 : 38} height="5" />
        <rect class="key" x={out < 0 ? 2 : width - 20} y={s.y - 12} width="18" height="24" rx="8" />
        <circle class="bushing" cx={x} cy={s.y} r="8" />
        <circle class="post" cx={x} cy={s.y} r="3.5" />
      </g>
      <path
        class="string"
        class:active={active === s.index}
        class:vibrating={playing ? playing.index === s.index : ringing && active === s.index}
        stroke-width={s.gauge}
        d="M{x} {s.y}L{s.slot} {NUT}V{HEIGHT}"
      />
    {/each}
  </svg>

  {#if split}
    {@render column("right")}
  {/if}
</div>

<style>
  .head {
    display: flex;
    justify-content: center;
    gap: var(--sp-3);
  }
  .column {
    position: relative;
    width: 52px;
    flex: none;
  }
  .str {
    position: absolute;
    left: 0;
    touch-action: manipulation;
    width: 52px;
    height: 44px;
    border: 2px solid var(--c-line);
    border-radius: var(--r-md);
    background: var(--c-surface);
    color: var(--c-text-dim);
    font-family: var(--f-display);
    font-weight: 600;
    font-size: var(--fs-lg);
  }
  .str.active {
    border-color: var(--c-led);
    background: var(--c-led-soft);
    color: var(--c-text);
  }
  .str.tuned {
    border-color: var(--c-ok);
    box-shadow: 0 0 10px var(--c-ok-glow);
    color: var(--c-text);
  }

  .str.warn {
    border-color: var(--c-warn);
    color: var(--c-warn);
  }

  .str.playing {
    background: var(--c-led-soft);
    border-color: var(--c-led);
    color: var(--c-text);
  }
  /* Sound rings leaving the button while the reference plays. */
  .wave {
    position: absolute;
    inset: -2px;
    border: 2px solid var(--c-led);
    border-radius: var(--r-md);
    pointer-events: none;
    animation: wave 660ms var(--ease-out) 3 both;
  }
  @keyframes wave {
    from {
      transform: scale(1);
      opacity: 0.9;
    }
    to {
      transform: scale(1.45);
      opacity: 0;
    }
  }

  svg {
    flex: none;
    display: block;
    overflow: visible;
  }
  .face {
    fill: var(--c-panel);
    stroke: var(--c-led);
    stroke-opacity: 0.55;
    stroke-width: 2;
  }
  .neck {
    fill: var(--c-surface);
    stroke: var(--c-line);
  }
  .nut {
    fill: var(--c-text);
  }
  .gem {
    fill: var(--c-led);
    opacity: 0.85;
  }
  .brand {
    fill: var(--c-text-dim);
    font-family: var(--f-display);
    font-weight: 600;
    font-size: 17px;
    letter-spacing: 0.12em;
    text-anchor: middle;
  }
  .shaft {
    fill: var(--c-text-faint);
  }
  .key,
  .bushing {
    fill: var(--c-text-dim);
  }
  .post {
    fill: var(--c-bg);
  }
  .peg.tuned .bushing {
    fill: var(--c-ok);
  }
  .peg.active .key,
  .peg.active .bushing {
    fill: var(--c-led);
    filter: drop-shadow(0 0 6px var(--c-led));
  }
  .string {
    fill: none;
    stroke: var(--c-text-dim);
  }
  .string.active {
    stroke: var(--c-led);
  }
  .string.vibrating {
    animation: vibrate 90ms linear infinite alternate;
  }
  @keyframes vibrate {
    from {
      transform: translateX(-1.2px);
    }
    to {
      transform: translateX(1.2px);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .string.vibrating,
    .wave {
      animation: none;
    }
    .wave {
      display: none;
    }
  }
</style>
