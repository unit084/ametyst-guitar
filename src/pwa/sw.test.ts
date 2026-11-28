import { describe, expect, it, vi } from "vitest";
import { PUBLIC_FILES, serviceWorker } from "./sw";

const ORIGIN = "https://x.github.io";
const SCOPE = `${ORIGIN}/ametyst-guitar/`;

function setup(online = true) {
  const stores = new Map<string, Map<string, string>>();
  const url = (r: string | { url: string }) => new URL(typeof r === "string" ? r : r.url, SCOPE).href;
  const open = async (name: string) => {
    const store = stores.get(name) ?? stores.set(name, new Map()).get(name)!;
    return {
      addAll: async (reqs: Request[]) => reqs.forEach((r) => store.set(url(r), "cached")),
      match: async (r: string | Request) => (store.has(url(r)) ? new Response(store.get(url(r))) : undefined),
    };
  };
  const caches = { open, keys: async () => [...stores.keys()], delete: async (n: string) => stores.delete(n) };
  const net = { online };
  const fetch = vi.fn(async () => {
    if (!net.online) throw new TypeError("offline");
    return new Response("network");
  });
  const handlers: Record<string, (e: any) => void> = {};
  const self = {
    registration: { scope: SCOPE },
    location: new URL(SCOPE),
    clients: { claim: vi.fn(async () => {}) },
    addEventListener: (type: string, fn: (e: any) => void) => (handlers[type] = fn),
  };
  serviceWorker(self as never, caches as never, fetch as never, "v2", ["./", "assets/index-a.js"]);

  async function run(type: "install" | "activate") {
    let done: Promise<unknown> = Promise.resolve();
    handlers[type]({ waitUntil: (p: Promise<unknown>) => (done = p) });
    await done;
  }
  /** null = the worker left the request to the browser. */
  async function request(href: string, init: { method?: string; mode?: string } = {}) {
    let answer: Promise<Response> | null = null;
    handlers.fetch({
      request: { url: new URL(href, SCOPE).href, method: init.method ?? "GET", mode: init.mode ?? "cors" },
      respondWith: (p: Promise<Response>) => (answer = p),
    });
    return answer ? await (await (answer as Promise<Response>)).text() : null;
  }
  return { stores, net, fetch, run, request };
}

describe("service worker", () => {
  it("precaches the app on install", async () => {
    const sw = setup();
    await sw.run("install");
    expect([...sw.stores.get("ametyst-v2")!.keys()]).toEqual([SCOPE, `${SCOPE}assets/index-a.js`]);
  });

  it("removes its own old caches only (the origin is shared with other sites)", async () => {
    const sw = setup();
    sw.stores.set("ametyst-v1", new Map()).set("other-project", new Map());
    await sw.run("install");
    await sw.run("activate");
    expect([...sw.stores.keys()].sort()).toEqual(["ametyst-v2", "other-project"]);
  });

  it("serves assets from the cache and works offline", async () => {
    const sw = setup();
    await sw.run("install");
    sw.net.online = false;
    expect(await sw.request("assets/index-a.js")).toBe("cached");
    expect(await sw.request("./", { mode: "navigate" })).toBe("cached");
    expect(await sw.request("?utm=1", { mode: "navigate" })).toBe("cached");
  });

  it("prefers the network for the page, so a new deploy shows up", async () => {
    const sw = setup();
    await sw.run("install");
    expect(await sw.request("./", { mode: "navigate" })).toBe("network");
    expect(await sw.request("assets/index-new.js")).toBe("network");
  });

  it("gives up on a hanging network after a few seconds", async () => {
    vi.useFakeTimers();
    const sw = setup();
    await sw.run("install");
    sw.fetch.mockImplementation(() => new Promise<Response>(() => {}));
    const page = sw.request("./", { mode: "navigate" });
    await vi.advanceTimersByTimeAsync(4000);
    expect(await page).toBe("cached");
    vi.useRealTimers();
  });

  it("never touches Claude, other sites on the origin, or non-GET requests", async () => {
    const sw = setup();
    expect(await sw.request("https://api.anthropic.com/v1/messages")).toBeNull();
    expect(await sw.request(`${ORIGIN}/another-project/app.js`)).toBeNull();
    expect(await sw.request("assets/index-a.js", { method: "POST" })).toBeNull();
  });
});

describe("PWA files", () => {
  const present = Object.keys(import.meta.glob("../../public/**/*", { query: "?url", eager: false })).map((k) =>
    k.replace("../../public/", ""),
  );

  it("precaches exactly what public/ ships", () => {
    expect([...PUBLIC_FILES].sort()).toEqual(present.sort());
  });

  it("has an installable manifest for the Pages base path", async () => {
    const raw = Object.values(
      import.meta.glob<string>("../../public/manifest.webmanifest", { query: "?raw", import: "default", eager: true }),
    )[0];
    const m = JSON.parse(raw);
    expect(m).toMatchObject({
      name: "Ametyst Guitar",
      short_name: "Ametyst",
      display: "standalone",
      start_url: "/ametyst-guitar/",
      scope: "/ametyst-guitar/",
      theme_color: "#121016",
      background_color: "#121016",
      lang: "pl",
    });
    const icons = m.icons.map((i: { sizes: string; purpose?: string; src: string }) => `${i.sizes} ${i.purpose ?? "any"}`);
    expect(icons).toEqual(expect.arrayContaining(["192x192 any", "512x512 any", "512x512 maskable"]));
    for (const i of m.icons) expect(present).toContain(i.src);
  });
});
