import Anthropic from "@anthropic-ai/sdk";
import { describe, expect, it } from "vitest";
import { AppError, CHAT_REFUSAL_COPY, ERROR_COPY, chatErrorCopy, classifyError, type ErrorKind } from "./errors";

const api = (status: number, message: string, type = "invalid_request_error") =>
  Anthropic.APIError.generate(status, { type: "error", error: { type, message } }, message, new Headers());

describe("classifyError", () => {
  it("maps SDK error classes", () => {
    expect(classifyError(api(401, "invalid x-api-key", "authentication_error"))).toBe("bad_key");
    expect(classifyError(api(403, "permission", "permission_error"))).toBe("bad_key");
    expect(classifyError(api(429, "Number of requests has exceeded your rate limit", "rate_limit_error"))).toBe("rate");
    expect(classifyError(new Anthropic.APIConnectionError({ message: "Connection error." }))).toBe("offline");
    expect(classifyError(new Anthropic.APIConnectionTimeoutError())).toBe("offline");
  });

  it("recognises spend and credit limits", () => {
    expect(classifyError(api(400, "Your credit balance is too low to access the Anthropic API."))).toBe("limit");
    expect(classifyError(api(400, "You have reached your specified workspace API usage limits."))).toBe("limit");
    expect(classifyError(api(402, "Payment required", "billing_error"))).toBe("limit");
    expect(classifyError(api(429, "You have reached your specified API usage limits.", "rate_limit_error"))).toBe("limit");
  });

  it("keeps ordinary bad requests as other", () => {
    expect(classifyError(api(400, "messages: text content blocks must be non-empty"))).toBe("other");
    expect(classifyError(api(400, "prompt is too long: 1200000 tokens exceeds the limit"))).toBe("other");
    expect(classifyError(api(400, "max_tokens: 200000 > 128000, which exceeds the maximum limit"))).toBe("other");
  });

  it("passes through app errors", () => {
    expect(classifyError(new AppError("no_key"))).toBe("no_key");
    expect(classifyError(new AppError("refusal"))).toBe("refusal");
  });

  it("falls back to other", () => {
    expect(classifyError(new Error("boom"))).toBe("other");
    expect(classifyError("string")).toBe("other");
    expect(classifyError(api(529, "Overloaded", "overloaded_error"))).toBe("other");
  });
});

describe("ERROR_COPY", () => {
  it("has Polish copy for every kind", () => {
    const kinds: ErrorKind[] = ["no_key", "bad_key", "limit", "rate", "offline", "refusal", "other"];
    for (const k of kinds) expect(ERROR_COPY[k].length).toBeGreaterThan(10);
    expect(ERROR_COPY.limit).toBe("Limit na ten miesiąc wykorzystany. Wraca 1‑go. Stroik i ćwiczenia działają dalej.");
  });
});

describe("refusal copy", () => {
  it("is neutral where the request was about a song or a device", () => {
    expect(ERROR_COPY.refusal).toBe("Claude nie odpowie na to zapytanie — spróbuj sformułować je inaczej.");
    expect(ERROR_COPY.refusal).not.toMatch(/116/);
  });

  // The user is 12: a refused chat message may be about something that hurts.
  it("points to an adult and the children's helpline in the chat", () => {
    expect(CHAT_REFUSAL_COPY).toMatch(/rodzicem albo zaufanym dorosłym/);
    expect(CHAT_REFUSAL_COPY).toMatch(/116\s111 \(bezpłatnie, całą dobę\)/);
    expect(chatErrorCopy("refusal")).toBe(CHAT_REFUSAL_COPY);
  });

  it("leaves the other chat errors as everywhere else", () => {
    expect(chatErrorCopy("offline")).toBe(ERROR_COPY.offline);
    expect(chatErrorCopy("limit")).toBe(ERROR_COPY.limit);
  });
});
