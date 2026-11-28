import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { memoryStorage } from "../test/memoryStorage";
import { loadSettings, saveSettings } from "./settings";

beforeEach(() => vi.stubGlobal("localStorage", memoryStorage()));
afterEach(() => vi.unstubAllGlobals());

describe("settings", () => {
  it("defaults to no key and chat enabled", () => {
    expect(loadSettings()).toEqual({ apiKey: null, chatEnabled: true });
  });

  it("round-trips and trims the key", () => {
    saveSettings({ apiKey: "  sk-ant-test  ", chatEnabled: false });
    expect(loadSettings()).toEqual({ apiKey: "sk-ant-test", chatEnabled: false });
    expect(localStorage.getItem("gitara:v1:settings")).not.toBeNull();
  });

  it("stores an empty key as null", () => {
    saveSettings({ apiKey: "   ", chatEnabled: true });
    expect(loadSettings().apiKey).toBeNull();
  });

  it("repairs malformed stored values", () => {
    localStorage.setItem("gitara:v1:settings", JSON.stringify({ apiKey: 42, chatEnabled: "yes" }));
    expect(loadSettings()).toEqual({ apiKey: null, chatEnabled: true });
  });
});
