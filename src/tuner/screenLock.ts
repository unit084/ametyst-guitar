/**
 * Screen Wake Lock (Safari 16.4+), best effort. The system drops the lock when
 * the page is hidden, so refresh() takes it again; a request that resolves
 * after off() is released straight away.
 */
type Sentinel = { release(): Promise<void> };

export function createScreenLock(request: () => Promise<Sentinel> | undefined) {
  let wanted = false;
  let held: Sentinel | null = null;
  let generation = 0;

  const drop = (s: Sentinel | null) => void s?.release().catch(() => {});

  async function acquire() {
    const mine = ++generation;
    try {
      const s = await request();
      if (!s) return;
      if (!wanted || mine !== generation) return drop(s);
      drop(held);
      held = s;
    } catch {
      /* refused (low battery, hidden page): the screen may dim, nothing else */
    }
  }

  return {
    on() {
      wanted = true;
      void acquire();
    },
    off() {
      wanted = false;
      generation++;
      drop(held);
      held = null;
    },
    /** Call when the page becomes visible again. */
    refresh() {
      if (wanted) void acquire();
    },
  };
}
