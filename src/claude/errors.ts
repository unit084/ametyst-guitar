import Anthropic from "@anthropic-ai/sdk";

export type ErrorKind = "no_key" | "bad_key" | "limit" | "rate" | "offline" | "refusal" | "other";

/** Errors raised by our own code (no key, local budget exhausted, refusal…). */
export class AppError extends Error {
  constructor(
    readonly kind: ErrorKind,
    message?: string,
  ) {
    super(message ?? kind);
    this.name = "AppError";
  }
}

const SPEND_400 = /credit|spend|billing|limit/i;
const SPEND_429 = /usage limits?|spend|credit|billing/i;

export function classifyError(e: unknown): ErrorKind {
  if (e instanceof AppError) return e.kind;
  // Connection errors first: APIConnectionError extends APIError.
  if (e instanceof Anthropic.APIConnectionError) return "offline";
  if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError) return "bad_key";
  if (e instanceof Anthropic.PaymentRequiredError) return "limit";
  if (e instanceof Anthropic.APIError && e.type === "billing_error") return "limit";
  if (e instanceof Anthropic.RateLimitError) return SPEND_429.test(messageOf(e)) ? "limit" : "rate";
  if (e instanceof Anthropic.BadRequestError) return SPEND_400.test(messageOf(e)) ? "limit" : "other";
  return "other";
}

function messageOf(e: InstanceType<typeof Anthropic.APIError>): string {
  return e.apiMessage ?? e.message;
}

export const ERROR_COPY: Record<ErrorKind, string> = {
  no_key: "Brak klucza API. Rodzic wkleja go raz w Ustawieniach (ikona w prawym górnym rogu).",
  bad_key: "Klucz API jest nieprawidłowy albo został unieważniony. Sprawdź go w Ustawieniach.",
  limit: "Limit na ten miesiąc wykorzystany. Wraca 1‑go. Stroik i ćwiczenia działają dalej.",
  rate: "Za dużo zapytań naraz. Odczekaj chwilę i spróbuj ponownie.",
  offline: "Brak połączenia z internetem. Claude potrzebuje sieci — stroik i ćwiczenia działają offline.",
  refusal: "Claude nie odpowie na to pytanie. Zapytaj o gitarę, sprzęt albo brzmienie.",
  other: "Coś poszło nie tak po stronie Claude. Spróbuj ponownie za chwilę.",
};
