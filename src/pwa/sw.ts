/**
 * Offline support: everything except Claude works without a network.
 *
 * `serviceWorker` is written out with toString() into dist/sw.js (see
 * plugin.ts), so it must not reference anything outside its own body.
 *
 * Page loads go to the network first (a new deploy shows up at once) and fall
 * back to the cached page; hashed assets come from the cache first.
 */
export const PUBLIC_FILES = [
  "manifest.webmanifest",
  "icons/icon.svg",
  "icons/apple-touch-icon.png",
  "icons/icon-192.png",
  "icons/icon-512.png",
  "icons/maskable-512.png",
];

type Worker = {
  registration: { scope: string };
  clients: { claim(): Promise<void> };
  addEventListener(type: string, listener: (event: any) => void): void;
};
type Store = {
  addAll(requests: Request[]): Promise<void>;
  match(request: Request | string, options?: { ignoreVary?: boolean }): Promise<Response | undefined>;
};
type Caches = { open(name: string): Promise<Store>; keys(): Promise<string[]>; delete(name: string): Promise<boolean> };

export function serviceWorker(
  self: Worker,
  caches: Caches,
  fetch: (request: Request) => Promise<Response>,
  version: string,
  files: string[],
): void {
  const PREFIX = "ametyst-"; // the origin is shared: touch only our caches
  const NAME = PREFIX + version;
  const scope = self.registration.scope;

  self.addEventListener("install", (event) => {
    event.waitUntil(
      caches
        .open(NAME)
        .then((cache) => cache.addAll(files.map((f) => new Request(new URL(f, scope), { cache: "reload" })))),
    );
  });

  self.addEventListener("activate", (event) => {
    event.waitUntil(
      caches
        .keys()
        .then((keys) => Promise.all(keys.filter((k) => k.startsWith(PREFIX) && k !== NAME).map((k) => caches.delete(k))))
        .then(() => self.clients.claim()),
    );
  });

  async function page(request: Request): Promise<Response> {
    const network = fetch(request);
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const slow = new Promise<never>((_, reject) => (timer = setTimeout(() => reject(new Error("slow")), 3500)));
      return await Promise.race([network, slow]);
    } catch {
      const cache = await caches.open(NAME);
      return (await cache.match(new URL("./", scope).href, { ignoreVary: true })) ?? network;
    } finally {
      clearTimeout(timer);
    }
  }

  async function asset(request: Request): Promise<Response> {
    const cache = await caches.open(NAME);
    return (await cache.match(request, { ignoreVary: true })) ?? fetch(request);
  }

  self.addEventListener("fetch", (event) => {
    const request: Request = event.request;
    if (request.method !== "GET" || !request.url.startsWith(scope)) return;
    event.respondWith(request.mode === "navigate" ? page(request) : asset(request));
  });
}
