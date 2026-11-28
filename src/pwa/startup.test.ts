/// <reference types="vite/client" />
import { describe, expect, it } from "vitest";

/**
 * The tuner must start without waiting for the Claude SDK: nothing reachable
 * from main.ts through static imports may pull it (or zod) in.
 */
const sources = import.meta.glob<string>(["../**/*.ts", "../**/*.svelte", "!../**/*.test.ts"], {
  query: "?raw",
  import: "default",
  eager: true,
});

// Keys are relative to this folder ("../main.ts", "./x.ts"); work with paths from src/.
const files = new Map(
  Object.entries(sources).map(([key, code]) => [key.startsWith("./") ? `pwa/${key.slice(2)}` : key.slice(3), code]),
);

const STATIC_IMPORT = /^\s*(?:import|export)\s+(?!type\b)(?:[^;'"]*?\sfrom\s+)?["']([^"']+)["']/gm;

function resolve(from: string, spec: string): string {
  const parts = from.split("/").slice(0, -1);
  for (const p of spec.split("/")) {
    if (p === "..") parts.pop();
    else if (p !== ".") parts.push(p);
  }
  const base = parts.join("/");
  return files.has(base) ? base : `${base}.ts`;
}

/** Package names reached from `entry`, each with the file that imports it. */
function staticPackages(entry: string): Map<string, string> {
  const seen = new Set<string>();
  const packages = new Map<string, string>();
  const queue = [entry];
  while (queue.length) {
    const file = queue.pop()!;
    if (seen.has(file)) continue;
    seen.add(file);
    const code = files.get(file);
    if (code === undefined) continue; // css and other assets
    for (const [, spec] of code.matchAll(STATIC_IMPORT)) {
      if (spec.startsWith(".")) queue.push(resolve(file, spec));
      else packages.set(spec, file);
    }
  }
  return packages;
}

describe("startup bundle", () => {
  it("is actually walked", () => {
    expect(staticPackages("main.ts").has("svelte")).toBe(true);
    expect(staticPackages("claude/client.ts").has("@anthropic-ai/sdk")).toBe(true);
  });

  it("contains neither the Claude SDK nor zod", () => {
    const heavy = [...staticPackages("main.ts")].filter(([name]) => /^(@anthropic-ai\/sdk|zod)(\/|$)/.test(name));
    expect(heavy).toEqual([]);
  });
});
