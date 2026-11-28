/**
 * Refreshes src/tone/tonedb-index.json from tonedb.co/sitemap.xml: one request,
 * no crawling of tone pages. Run before the build (npm run tonedb:index).
 * Never fails the build: on any problem the committed snapshot stays.
 * Node 24 runs this file directly (type stripping).
 */
import { readFile, writeFile } from "node:fs/promises";
import { acceptIndex, parseSitemap, type ToneDbEntry } from "../src/tone/tonedb.ts";

const SITEMAP = "https://tonedb.co/sitemap.xml";
const OUT = new URL("../src/tone/tonedb-index.json", import.meta.url);

function format(entries: ToneDbEntry[]): string {
  return `[\n${entries.map((e) => JSON.stringify(e)).join(",\n")}\n]\n`;
}

async function main(): Promise<void> {
  let prev: ToneDbEntry[] = [];
  try {
    prev = JSON.parse(await readFile(OUT, "utf8")) as ToneDbEntry[];
  } catch {
    // no snapshot yet
  }
  try {
    const res = await fetch(SITEMAP, {
      headers: { "user-agent": "Mozilla/5.0 (compatible; tone-index/1.0)" },
      signal: AbortSignal.timeout(20_000),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const next = acceptIndex(parseSitemap(await res.text()), prev);
    if (!next) throw new Error("sitemap looks incomplete");
    const text = format(next);
    if (prev.length && format(prev) === text) {
      console.log(`tonedb-index: unchanged (${next.length} guitar tones)`);
      return;
    }
    await writeFile(OUT, text);
    console.log(`tonedb-index: ${next.length} guitar tones (was ${prev.length})`);
  } catch (e) {
    console.warn(`tonedb-index: keeping the snapshot (${prev.length} tones): ${(e as Error).message}`);
  }
}

await main();
