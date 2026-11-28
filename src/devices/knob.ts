/** Pure geometry and formatting for the drawn devices. */

const SWEEP = 135; // degrees either side of 12 o'clock

export function valueToAngle(v: number, min: number, max: number): number {
  const t = Math.min(1, Math.max(0, (v - min) / (max - min)));
  return -SWEEP + t * SWEEP * 2;
}

export function formatValue(v: number): string {
  return String(Math.round(v * 10) / 10);
}

/** Centres (x) and tops (y) of `n` cells in rows of `cols`; the last row is centred. */
export function layoutCells(n: number, cols: number, width: number, rowHeight: number): { x: number; y: number }[] {
  const cell = width / cols;
  return Array.from({ length: n }, (_, i) => {
    const row = Math.floor(i / cols);
    const inRow = Math.min(cols, n - row * cols);
    return { x: (width - inRow * cell) / 2 + ((i % cols) + 0.5) * cell, y: row * rowHeight };
  });
}

/** Which pickups a selector option from the guitar catalog switches on. */
export function activePickups(option: string): { neck: boolean; middle: boolean; bridge: boolean } {
  const o = option.toLowerCase();
  const both = o === "oba";
  return {
    neck: both || o.includes("gryf"),
    middle: o.includes("środek"),
    bridge: both || o.includes("mostek"),
  };
}
