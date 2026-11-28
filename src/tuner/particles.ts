/**
 * Short spark burst drawn on a canvas overlay when a string hits pitch.
 * No-op under prefers-reduced-motion. Runs its own short rAF loop and
 * clears the canvas when done, so it never competes with the tuner loop
 * for longer than ~0.9 s.
 */
type P = { x: number; y: number; vx: number; vy: number; life: number; size: number };

const active = new WeakMap<HTMLCanvasElement, P[]>();

function reducedMotion(): boolean {
  return globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
}

export function burst(canvas: HTMLCanvasElement, x: number, y: number, color: string): void {
  if (reducedMotion()) return;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  const dpr = Math.min(globalThis.devicePixelRatio || 1, 3);
  const w = canvas.clientWidth;
  const h = canvas.clientHeight;
  if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
  }

  const running = active.get(canvas);
  const list = running ?? [];
  for (let i = 0; i < 34; i++) {
    const a = Math.random() * Math.PI * 2;
    const speed = 1.5 + Math.random() * 4.5;
    list.push({ x, y, vx: Math.cos(a) * speed, vy: Math.sin(a) * speed - 1.5, life: 1, size: 1 + Math.random() * 2.2 });
  }
  if (running) return;
  active.set(canvas, list);

  let last = performance.now();
  const step = (now: number) => {
    const dt = Math.min((now - last) / 16.7, 3);
    last = now;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    ctx.globalCompositeOperation = "lighter";
    for (let i = list.length - 1; i >= 0; i--) {
      const p = list[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 0.12 * dt;
      p.vx *= 0.97;
      p.life -= 0.022 * dt;
      if (p.life <= 0) {
        list.splice(i, 1);
        continue;
      }
      ctx.globalAlpha = p.life;
      ctx.fillStyle = color;
      ctx.shadowColor = color;
      ctx.shadowBlur = 8;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size * (0.5 + p.life * 0.5), 0, Math.PI * 2);
      ctx.fill();
    }
    if (list.length) {
      requestAnimationFrame(step);
    } else {
      ctx.clearRect(0, 0, w, h);
      active.delete(canvas);
    }
  };
  requestAnimationFrame(step);
}
