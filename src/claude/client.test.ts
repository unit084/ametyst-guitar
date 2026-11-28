import Anthropic from "@anthropic-ai/sdk";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { saveSettings } from "../settings/settings";
import { memoryStorage } from "../test/memoryStorage";
import { MODEL, getClient, requireClient, testKey } from "./client";
import { AppError } from "./errors";
import { recordUsage } from "./usage";

beforeEach(() => vi.stubGlobal("localStorage", memoryStorage()));
afterEach(() => vi.unstubAllGlobals());

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

describe("getClient / requireClient", () => {
  it("returns null / no_key without a saved key", () => {
    expect(getClient()).toBeNull();
    expect(() => requireClient()).toThrow(AppError);
    try {
      requireClient();
    } catch (e) {
      expect((e as AppError).kind).toBe("no_key");
    }
  });

  it("refuses to spend once the monthly budget is used up", () => {
    saveSettings({ apiKey: "sk-ant-test", chatEnabled: true });
    const now = new Date(2026, 10, 28);
    expect(requireClient(now)).toBeInstanceOf(Anthropic);
    recordUsage({ input_tokens: 0, output_tokens: 500_000 }, now); // 5 USD
    try {
      requireClient(now);
      expect.unreachable();
    } catch (e) {
      expect((e as AppError).kind).toBe("limit");
    }
  });

  it("reuses the client until the key changes", () => {
    saveSettings({ apiKey: "sk-ant-a", chatEnabled: true });
    const a = getClient();
    expect(getClient()).toBe(a);
    saveSettings({ apiKey: "sk-ant-b", chatEnabled: true });
    expect(getClient()).not.toBe(a);
  });
});

describe("testKey", () => {
  it("rejects an empty key without a request", async () => {
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    expect(await testKey("   ")).toBe("no_key");
    expect(fetch).not.toHaveBeenCalled();
  });

  it("calls the free Models endpoint and reports ok", async () => {
    const fetch = vi.fn(async () => json(200, { type: "model", id: MODEL, display_name: "Sonnet", created_at: "2026-01-01T00:00:00Z" }));
    vi.stubGlobal("fetch", fetch);
    expect(await testKey("sk-ant-good")).toBe("ok");
    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(String(url)).toContain(`/v1/models/${MODEL}`);
    expect(new Headers(init.headers).get("anthropic-dangerous-direct-browser-access")).toBe("true");
  });

  it("maps 401 to bad_key", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => json(401, { type: "error", error: { type: "authentication_error", message: "invalid x-api-key" } })));
    expect(await testKey("sk-ant-bad")).toBe("bad_key");
  });

  it("maps a network failure to offline", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("Failed to fetch"); }));
    expect(await testKey("sk-ant-x")).toBe("offline");
  });
});
