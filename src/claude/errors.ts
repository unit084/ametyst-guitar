import Anthropic from "@anthropic-ai/sdk";
import { AppError, type ErrorKind } from "./errorCopy";

export * from "./errorCopy";

/** Spend-limit and credit messages. Not a bare "limit": "prompt … exceeds the limit" is an ordinary 400. */
const SPEND = /usage limits?|spend|credit|billing/i;

export function classifyError(e: unknown): ErrorKind {
  if (e instanceof AppError) return e.kind;
  // Connection errors first: APIConnectionError extends APIError.
  if (e instanceof Anthropic.APIConnectionError) return "offline";
  if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError) return "bad_key";
  if (e instanceof Anthropic.PaymentRequiredError) return "limit";
  if (e instanceof Anthropic.APIError && e.type === "billing_error") return "limit";
  if (e instanceof Anthropic.RateLimitError) return SPEND.test(messageOf(e)) ? "limit" : "rate";
  if (e instanceof Anthropic.BadRequestError) return SPEND.test(messageOf(e)) ? "limit" : "other";
  return "other";
}

function messageOf(e: InstanceType<typeof Anthropic.APIError>): string {
  return e.apiMessage ?? e.message;
}
