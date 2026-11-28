import type { Plugin } from "vite";
import { PUBLIC_FILES, serviceWorker } from "./sw";

function hash(text: string): string {
  let h = 5381;
  for (let i = 0; i < text.length; i++) h = (Math.imul(h, 33) ^ text.charCodeAt(i)) >>> 0;
  return h.toString(36);
}

/** Emits dist/sw.js with the list of files from this build. */
export function serviceWorkerPlugin(): Plugin {
  return {
    name: "ametyst-service-worker",
    apply: "build",
    enforce: "post",
    generateBundle(_options, bundle) {
      // woff is only a fallback for browsers that lack woff2; not Safari.
      const built = Object.keys(bundle).filter((f) => f !== "index.html" && !f.endsWith(".woff"));
      const html = bundle["index.html"];
      const files = ["./", ...built, ...PUBLIC_FILES];
      const version = hash(files.join() + (html?.type === "asset" ? String(html.source) : ""));
      this.emitFile({
        type: "asset",
        fileName: "sw.js",
        source: `(${serviceWorker.toString()})(self, caches, (r) => fetch(r), ${JSON.stringify(version)}, ${JSON.stringify(files)});\n`,
      });
    },
  };
}
