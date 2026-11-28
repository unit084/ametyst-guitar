import { describe, expect, it } from "vitest";
import { prefillChat, takePrefill } from "./prefill";

describe("prefill", () => {
  it("hands a question over once", () => {
    expect(takePrefill()).toBeNull();
    prefillChat("Co dokupić dalej?");
    expect(takePrefill()).toBe("Co dokupić dalej?");
    expect(takePrefill()).toBeNull();
  });
});
