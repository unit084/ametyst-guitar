import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { load, remove, save } from "./storage";

function memoryStorage(): Storage {
  const data = new Map<string, string>();
  return {
    get length() {
      return data.size;
    },
    clear: () => data.clear(),
    getItem: (k) => (data.has(k) ? data.get(k)! : null),
    key: (i) => [...data.keys()][i] ?? null,
    removeItem: (k) => void data.delete(k),
    setItem: (k, v) => void data.set(k, String(v)),
  };
}

function throwingStorage(): Storage {
  const err = () => {
    throw new DOMException("blocked", "SecurityError");
  };
  return {
    length: 0,
    clear: err,
    getItem: err,
    key: err,
    removeItem: err,
    setItem: err,
  };
}

const isNum = (v: unknown): v is number => typeof v === "number";

describe("storage", () => {
  beforeEach(() => vi.stubGlobal("localStorage", memoryStorage()));
  afterEach(() => vi.unstubAllGlobals());

  it("returns fallback when the key is missing", () => {
    expect(load("missing", 7)).toBe(7);
  });

  it("returns fallback for broken JSON", () => {
    localStorage.setItem("gitara:v1:bad", "{nie-json");
    expect(load("bad", { a: 1 })).toEqual({ a: 1 });
  });

  it("returns fallback when validate rejects the value", () => {
    localStorage.setItem("gitara:v1:n", JSON.stringify("tekst"));
    expect(load("n", 3, isNum)).toBe(3);
  });

  it("returns fallback / false when localStorage throws", () => {
    vi.stubGlobal("localStorage", throwingStorage());
    expect(load("x", "fb")).toBe("fb");
    expect(save("x", 1)).toBe(false);
    expect(() => remove("x")).not.toThrow();
  });

  it("returns fallback / false when localStorage is undefined", () => {
    vi.stubGlobal("localStorage", undefined);
    expect(load("x", "fb")).toBe("fb");
    expect(save("x", 1)).toBe(false);
  });

  it("round-trips an object under the gitara:v1: prefix", () => {
    const obj = { tab: "tuner", list: [1, 2, 3] };
    expect(save("obj", obj)).toBe(true);
    expect(localStorage.getItem("gitara:v1:obj")).not.toBeNull();
    expect(load("obj", null)).toEqual(obj);
    remove("obj");
    expect(load("obj", null)).toBeNull();
  });
});
