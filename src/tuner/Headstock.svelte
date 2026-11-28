<script lang="ts">
  import { midiToName } from "../audio/notes";

  /**
   * String buttons beside a six-in-line headstock, laid out like tablature:
   * string 1 on top. Each button sits level with its tuning peg. A tap plays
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
  }: {
    strings: number[]; // MIDI, string 6 → 1
    active: number | null; // index currently heard or selected
    ringing: boolean;
    tuned: Set<number>;
    selectable: boolean;
    playing: { index: number; tap: number } | null; // tap restarts the animation
    onselect: (index: number) => void;
  } = $props();

  const ROW = 44;
  const GAP = 2;
  const NUT = 276;
  const HEIGHT = 298;

  // Top row is string 1 (index 5). Its string runs to the rightmost nut slot, so none cross.
  const rows = $derived(
    strings
      .map((midi, index) => ({ midi, index }))
      .reverse()
      .map((s, row) => ({
        ...s,
        y: row * (ROW + GAP) + ROW / 2,
        slot: 150 - row * 14,
        gauge: 0.8 + row * 0.35,
        letter: midiToName(s.midi).replace(/-?\d+$/, ""),
      })),
  );
</script>

<div class="head">
  <div class="column" role={selectable ? "radiogroup" : "group"} aria-label="Struny, dotknij, by usłyszeć wzorzec">
    {#each rows as s (s.index)}
      <button
        class="str"
        class:active={active === s.index}
        class:tuned={tuned.has(s.index)}
        class:playing={playing?.index === s.index}
        role={selectable ? "radio" : undefined}
        aria-checked={selectable ? active === s.index : undefined}
        aria-label="Struna {6 - s.index}: {midiToName(s.midi)}{tuned.has(s.index) ? ', nastrojona' : ''}"
        onclick={() => onselect(s.index)}
      >
        {s.letter}
        {#if playing?.index === s.index}
          {#key playing.tap}<span class="wave" aria-hidden="true"></span>{/key}
        {/if}
      </button>
    {/each}
  </div>

  <svg width="200" height={HEIGHT} viewBox="0 0 200 {HEIGHT}" aria-hidden="true">
    <!-- neck below the nut -->
    <rect class="neck" x="72" y={NUT} width="86" height={HEIGHT - NUT} />
    <path
      class="face"
      d="M72 {NUT}C72 262 40 260 36 236V30C36 8 58 0 88 2C140 4 188 18 188 58C188 86 160 90 150 112C140 134 158 220 158 {NUT}Z"
    />
    <rect class="nut" x="70" y={NUT - 3} width="90" height="6" rx="2" />

    <g transform="translate(166 62)">
      <path class="gem" d="M0 20C-5 15-13 3-13-5C-13-11-7-14 0-14S13-11 13-5C13 3 5 15 0 20Z" />
    </g>
    <text class="brand" transform="translate(150 150) rotate(-90)">Ametyst</text>

    {#each rows as s (s.index)}
      <g class="peg" class:active={active === s.index} class:tuned={tuned.has(s.index)}>
        <rect class="shaft" x="14" y={s.y - 2.5} width="34" height="5" />
        <rect class="key" x="2" y={s.y - 12} width="18" height="24" rx="8" />
        <circle class="bushing" cx="52" cy={s.y} r="8" />
        <circle class="post" cx="52" cy={s.y} r="3.5" />
      </g>
      <path
        class="string"
        class:active={active === s.index}
        class:vibrating={playing ? playing.index === s.index : ringing && active === s.index}
        stroke-width={s.gauge}
        d="M52 {s.y}L{s.slot} {NUT}V{HEIGHT}"
      />
    {/each}
  </svg>
</div>

<style>
  .head {
    display: flex;
    justify-content: center;
    gap: var(--sp-3);
  }
  .column {
    display: flex;
    flex-direction: column;
    gap: 2px;
  }
  .str {
    position: relative;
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
