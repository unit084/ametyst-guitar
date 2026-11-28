import type { ToneResult } from "../claude/toneSchema";

/** Last tone shown in this session — context for the chat (Task 9). Memory only. */
let last: ToneResult | null = null;

export function setLastTone(r: ToneResult): void {
  last = r;
}

export function getLastTone(): ToneResult | null {
  return last;
}
