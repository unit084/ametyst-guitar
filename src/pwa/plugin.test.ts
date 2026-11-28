import { describe, expect, it } from "vitest";
import { serviceWorkerPlugin } from "./plugin";
import { PUBLIC_FILES } from "./sw";

const bytes = (s: string) => new TextEncoder().encode(s);

function build(contents: Record<string, string> = {}) {
  const read: string[] = [];
  const plugin = serviceWorkerPlugin((path) => {
    read.push(path);
    return bytes(contents[path.replace("/pub/", "")] ?? "same");
  }) as any;
  plugin.configResolved({ publicDir: "/pub" });
  let source = "";
  plugin.generateBundle.call(
    { emitFile: (f: { source: string }) => (source = f.source) },
    {},
    { "index.html": { type: "asset", source: "<html>" }, "assets/index-a.js": { type: "chunk" } },
  );
  return { source, read, version: /, "([a-z0-9]+)", \[/.exec(source)![1] };
}

describe("serviceWorkerPlugin", () => {
  it("reads every public file", () => {
    expect(build().read).toEqual(PUBLIC_FILES.map((f) => `/pub/${f}`));
  });

  it("changes the version when a public file's content changes", () => {
    const base = build().version;
    expect(build().version).toBe(base);
    expect(build({ "manifest.webmanifest": "new name" }).version).not.toBe(base);
    expect(build({ "icons/icon-512.png": "new art" }).version).not.toBe(base);
  });
});
