import { readFileSync } from "node:fs";
import type { Plugin } from "vite";
import { PUBLIC_FILES, serviceWorker } from "./sw";

function hash(data: string | Uint8Array): string {
  let h = 5381;
  const bytes = typeof data === "string" ? new TextEncoder().encode(data) : data;
  for (let i = 0; i < bytes.length; i++) h = (Math.imul(h, 33) ^ bytes[i]) >>> 0;
  return h.toString(36);
}

/** Emits dist/sw.js with the list of files from this build. */
export function serviceWorkerPlugin(read: (path: string) => Uint8Array = readFileSync): Plugin {
  let publicDir = "";
  return {
    name: "ametyst-service-worker",
    apply: "build",
    enforce: "post",
    configResolved(config) {
      publicDir = config.publicDir;
    },
    generateBundle(_options, bundle) {
      // woff is only a fallback for browsers that lack woff2; not Safari.
      const built = Object.keys(bundle).filter((f) => f !== "index.html" && !f.endsWith(".woff"));
      const html = bundle["index.html"];
      const files = ["./", ...built, ...PUBLIC_FILES];
      // Built files carry a hash in their name; public/ files don't, so hash
      // their content or a new icon or manifest never reaches installed apps.
      const published = PUBLIC_FILES.map((f) => hash(read(`${publicDir}/${f}`)));
      const version = hash([...files, ...published].join() + (html?.type === "asset" ? String(html.source) : ""));
      this.emitFile({
        type: "asset",
        fileName: "sw.js",
        source: `(${serviceWorker.toString()})(self, caches, (r) => fetch(r), ${JSON.stringify(version)}, ${JSON.stringify(files)});\n`,
      });
    },
  };
}
