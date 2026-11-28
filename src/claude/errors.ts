import Anthropic from "@anthropic-ai/sdk";
import { AppError, type ErrorKind } from "./errorCopy";

export * from "./errorCopy";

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
