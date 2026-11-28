<script lang="ts">
  import { instruction, type Tone } from "./trace";

  /** Pitch history scrolling downwards: newest at the top, x = cents (±50). */
  /** held: cents of a note that has rung out — drawn as a dimmed dot at the top. */
  let {
    points,
    windowMs = 3000,
    held = null,
  }: { points: { ageMs: number; cents: number | null }[]; windowMs?: number; held?: number | null } = $props();

  let canvas = $state<HTMLCanvasElement>();

  $effect(() => {
    const el = canvas;
    const ctx = el?.getContext("2d");
    if (!el || !ctx) return;
    const dpr = Math.min(devicePixelRatio || 1, 3);
    const w = el.clientWidth;
    const h = el.clientHeight;
    if (el.width !== Math.round(w * dpr) || el.height !== Math.round(h * dpr)) {
      el.width = Math.round(w * dpr);
      el.height = Math.round(h * dpr);
    }
    const css = getComputedStyle(el);
    const token = (name: string) => css.getPropertyValue(name).trim();
    const colour: Record<Tone, string> = { ok: token("--c-ok"), near: token("--c-led"), far: token("--c-warn") };
    const x = (cents: number) => w / 2 + (Math.max(-50, Math.min(50, cents)) / 50) * (w / 2 - 14);
    const y = (ageMs: number) => 4 + (ageMs / windowMs) * (h - 4);

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    // The in-tune corridor and its centre guide.
    ctx.fillStyle = token("--c-ok");
    ctx.globalAlpha = 0.09;
    ctx.fillRect(x(-5), 0, x(5) - x(-5), h);
    ctx.globalAlpha = 0.5;
    ctx.fillStyle = token("--c-line");
    ctx.fillRect(w / 2 - 1, 0, 2, h);

    ctx.lineWidth = 3.5;
    ctx.lineCap = "round";
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1];
      const b = points[i];
      if (a.cents === null || b.cents === null) continue;
      ctx.globalAlpha = Math.max(0.15, 1 - b.ageMs / windowMs);
      ctx.strokeStyle = colour[instruction(b.cents).tone!];
      ctx.beginPath();
      ctx.moveTo(x(a.cents), y(a.ageMs));
      ctx.lineTo(x(b.cents), y(b.ageMs));
      ctx.stroke();
    }

    const head = points.at(-1);
    if (held != null && !(head && head.cents !== null)) {
      ctx.globalAlpha = 0.4;
      ctx.fillStyle = colour[instruction(held).tone!];
      ctx.beginPath();
      ctx.arc(x(held), y(0), 6, 0, Math.PI * 2);
      ctx.fill();
    }
    if (head && head.cents !== null) {
      ctx.globalAlpha = 1;
      ctx.fillStyle = colour[instruction(head.cents).tone!];
      ctx.beginPath();
      ctx.arc(x(head.cents), y(head.ageMs), 6, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  });
</script>

<canvas bind:this={canvas} aria-hidden="true"></canvas>

<style>
  canvas {
    display: block;
    width: 100%;
    height: 100%;
  }
</style>
