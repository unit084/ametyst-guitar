import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { memoryStorage } from "../test/memoryStorage";
import { BUDGET_USD, budgetState, costUsd, monthSpendUsd, recordUsage } from "./usage";

const M = 1_000_000;

beforeEach(() => vi.stubGlobal("localStorage", memoryStorage()));
afterEach(() => vi.unstubAllGlobals());

describe("costUsd", () => {
  it("prices input, output and cache tokens per MTok", () => {
    expect(costUsd({ input_tokens: M, output_tokens: 0 })).toBeCloseTo(2, 10);
    expect(costUsd({ input_tokens: 0, output_tokens: M })).toBeCloseTo(10, 10);
    expect(costUsd({ input_tokens: 0, output_tokens: 0, cache_read_input_tokens: M })).toBeCloseTo(0.1, 10);
    expect(costUsd({ input_tokens: 0, output_tokens: 0, cache_creation_input_tokens: M })).toBeCloseTo(2.5, 10);
  });

  it("treats null cache fields as zero", () => {
    expect(costUsd({ input_tokens: 0, output_tokens: 0, cache_read_input_tokens: null, cache_creation_input_tokens: null })).toBe(0);
  });
});

describe("recordUsage / monthSpendUsd", () => {
  it("keeps separate totals per calendar month", () => {
    const nov = new Date(2026, 10, 28, 12);
    const dec = new Date(2026, 11, 1, 9);
    recordUsage({ input_tokens: M, output_tokens: 0 }, nov); // 2 USD
    recordUsage({ input_tokens: 0, output_tokens: M / 10 }, nov); // 1 USD
    recordUsage({ input_tokens: 0, output_tokens: M / 2 }, dec); // 5 USD
    expect(monthSpendUsd(nov)).toBeCloseTo(3, 10);
    expect(monthSpendUsd(dec)).toBeCloseTo(5, 10);
    expect(localStorage.getItem("gitara:v1:usage:2026-11")).not.toBeNull();
    expect(localStorage.getItem("gitara:v1:usage:2026-12")).not.toBeNull();
  });

  it("starts at zero with corrupted storage", () => {
    localStorage.setItem("gitara:v1:usage:2026-11", "{nie-json");
    expect(monthSpendUsd(new Date(2026, 10, 5))).toBe(0);
  });
});

describe("budgetState", () => {
  const now = new Date(2026, 10, 28);
  const spend = (usd: number) => recordUsage({ input_tokens: 0, output_tokens: (usd / 10) * M }, now);

  it("is ok below 80%", () => {
    spend(1);
    expect(budgetState(now)).toBe("ok");
  });

  it("warns from 80%", () => {
    spend(4);
    expect(budgetState(now)).toBe("warn");
  });

  it("is exhausted at the budget", () => {
    spend(BUDGET_USD);
    expect(budgetState(now)).toBe("exhausted");
  });
});
