/**
 * A question handed to the Claude tab from elsewhere (e.g. "Co dokupić dalej?"
 * in Sprzęt). It only lands in the text field — the user sends it. No imports:
 * App can use it without pulling the Claude SDK into startup.
 */
let pending: string | null = null;

export function prefillChat(text: string): void {
  pending = text;
}

/** The waiting question, once. */
export function takePrefill(): string | null {
  const t = pending;
  pending = null;
  return t;
}
