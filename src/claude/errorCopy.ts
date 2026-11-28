/** SDK-free part of the error mapping: safe to import at startup. */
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

export const ERROR_COPY: Record<ErrorKind, string> = {
  no_key: "Brak klucza API. Rodzic wkleja go raz w Ustawieniach (ikona w prawym górnym rogu).",
  bad_key: "Klucz API jest nieprawidłowy albo został unieważniony. Sprawdź go w Ustawieniach.",
  limit: "Limit na ten miesiąc wykorzystany. Wraca 1‑go. Stroik i ćwiczenia działają dalej.",
  rate: "Za dużo zapytań naraz. Odczekaj chwilę i spróbuj ponownie.",
  offline: "Brak połączenia z internetem. Claude potrzebuje sieci — stroik i ćwiczenia działają offline.",
  refusal: "Claude nie odpowie na to zapytanie — spróbuj sformułować je inaczej.",
  other: "Coś poszło nie tak po stronie Claude. Spróbuj ponownie za chwilę.",
};

/** A refused chat message may be about something that hurts, so it names where to turn. */
export const CHAT_REFUSAL_COPY =
  "Claude nie odpowie na to pytanie. Jeśli dzieje się coś trudnego, porozmawiaj z rodzicem albo zaufanym dorosłym, możesz też zadzwonić pod 116\u00a0111 (bezpłatnie, całą dobę). O gitarze pogadamy zawsze.";

export function chatErrorCopy(kind: ErrorKind): string {
  return kind === "refusal" ? CHAT_REFUSAL_COPY : ERROR_COPY[kind];
}
