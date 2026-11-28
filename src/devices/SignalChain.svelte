<script lang="ts">
  import { findDef } from "../gear/catalog";
  import type { Rig } from "../gear/rig";
  import DeviceView from "./DeviceView.svelte";

  /** settings: per device id; a device without an entry rests at 12 o'clock. */
  let { rig, settings }: { rig: Rig; settings: Map<string, Record<string, number | string>> } = $props();

  const stages = $derived(
    [
      { id: rig.guitarId, enabled: true },
      ...rig.pedals.map((p) => ({ id: p.deviceId, enabled: p.enabled })),
      { id: rig.ampId, enabled: true },
    ].flatMap((s) => {
      const def = findDef(s.id, rig.custom);
      return def ? [{ ...s, def }] : [];
    }),
  );
</script>

<ol class="chain" aria-label="Łańcuch sygnału od gitary do wzmacniacza">
  {#each stages as s, i (s.id)}
    {#if i > 0}
      <li class="cable" aria-hidden="true">
        <span class="pulse" style:animation-delay="{i * -0.35}s"></span>
      </li>
    {/if}
    <li>
      <DeviceView def={s.def} settings={settings.get(s.id) ?? null} enabled={s.enabled} animate={true} />
    </li>
  {/each}
</ol>

<style>
  .chain {
    list-style: none;
    margin: 0;
    padding: 0;
  }

  .cable {
    position: relative;
    width: 6px;
    height: 44px;
    margin: 0 auto;
    overflow: hidden;
    background: #0b0a0c;
    border-inline: 1px solid var(--c-line);
  }

  .pulse {
    position: absolute;
    left: 0;
    right: 0;
    top: -18px;
    height: 18px;
    background: linear-gradient(transparent, var(--c-led));
    box-shadow: 0 0 8px var(--c-led-glow);
    animation: flow 1.05s linear infinite;
  }

  @keyframes flow {
    to {
      transform: translateY(62px);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .pulse {
      display: none;
    }
  }
</style>
