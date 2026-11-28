import { describe, expect, it } from "vitest";
import { SYSTEM_CHAT } from "./prompts";

/** The user is 12: these instructions must not silently drop out of the prompt. */
describe("SYSTEM_CHAT safety", () => {
  it("handles distress with a trusted adult and the Polish helplines", () => {
    for (const part of ["nękani", "samookalecz", "zaufan", "rodzic", "116 111", "całodobow", "112"]) {
      expect(SYSTEM_CHAT).toContain(part);
    }
    expect(SYSTEM_CHAT).toMatch(/ważniejszy niż zakres/);
  });

  it("never asks for personal data", () => {
    expect(SYSTEM_CHAT).toMatch(/Nie proś o dane osobowe \(adres, szkołę, numer telefonu, spotkania\)/);
  });

  it("warns about mains voltage and capacitors before opening an amp", () => {
    expect(SYSTEM_CHAT).toMatch(/napięci\S* sieciow/);
    expect(SYSTEM_CHAT).toContain("kondensator");
    expect(SYSTEM_CHAT).toContain("serwis");
  });

  it("stays byte-stable: no dates or placeholders", () => {
    expect(SYSTEM_CHAT).not.toMatch(/\b20\d\d\b|\$\{|undefined/);
  });
});
