/**
 * ToneDB (tonedb.co) index and matching. No imports on purpose: the same file
 * runs in the browser (lazy, with the Brzmienie tab) and in Node from
 * scripts/tonedb-index.ts (type stripping).
 *
 * Tone pages: /tones/{artist-slug}/{song-slug}/{instrument}[-{detail}]-{id}.
 * Slugs turn punctuation into dashes ("guns-n--roses", "it-s-a-long-way",
 * "ac-dc", "joan-jett---the-blackhearts"), so names can only be rebuilt
 * approximately; matching works on normalised tokens instead.
 */
export type ToneDbPart = "lead" | "rhythm" | "acoustic" | "guitar";
export type ToneDbEntry = { artist: string; song: string; part: ToneDbPart; url: string; detail?: string };
export type ToneDbCandidate = ToneDbEntry & { score: number };

const TONE_URL = /^https:\/\/(?:www\.)?tonedb\.co\/tones\/([a-z0-9-]+)\/([a-z0-9-]+)\/([a-z0-9-]+)$/;
const SMALL = new Set(["a", "an", "and", "at", "by", "for", "in", "of", "on", "the", "to", "with"]);
const STOP = new Set(["the"]);

/** Only https tone pages on tonedb.co / www.tonedb.co (links in the UI, sources from the model). */
export function isToneDbUrl(url: string): boolean {
  return TONE_URL.test(url);
}

function words(slug: string): string[] {
  return slug.split("-").filter(Boolean);
}

function title(slug: string): string {
  return words(slug)
    .map((w, i) => (i > 0 && SMALL.has(w) ? w : w[0].toUpperCase() + w.slice(1)))
    .join(" ");
}

function partOf(instrument: string): { part: ToneDbPart; detail?: string } | null {
  const m = /^(lead|rhythm|acoustic)?-?guitar(?:-(.+))?$/.exec(instrument);
  if (!m || instrument.startsWith("bass")) return null;
  const part = (m[1] as ToneDbPart | undefined) ?? "guitar";
  return m[2] ? { part, detail: words(m[2]).join(" ") } : { part };
}

/** Guitar tone entries from tonedb.co/sitemap.xml (bass, drums, keys and other pages are left out). */
export function parseSitemap(xml: string): ToneDbEntry[] {
  const out = new Map<string, ToneDbEntry>();
  for (const m of xml.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/g)) {
    const url = m[1].replaceAll("&amp;", "&").replace(/^http:/, "https:");
    const t = TONE_URL.exec(url);
    if (!t) continue;
    const instrument = t[3].replace(/-[0-9a-f]{4}$/, "");
    const p = partOf(instrument);
    if (!p) continue;
    out.set(url, { artist: title(t[1]), song: title(t[2]), ...p, url });
  }
  return [...out.values()].sort(
    (a, b) => a.artist.localeCompare(b.artist) || a.song.localeCompare(b.song) || a.part.localeCompare(b.part) || a.url.localeCompare(b.url),
  );
}

/** Lowercase ASCII tokens: diacritics folded, punctuation and apostrophes split, "the" dropped. */
export function normalizeTokens(s: string): string[] {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/ø/gi, "o")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w && !STOP.has(w));
}

/** The Brzmienie tab's parts → ToneDB parts. */
export function partForUi(part: string | null | undefined): "lead" | "rhythm" | undefined {
  if (!part) return undefined;
  return part === "Solo" ? "lead" : "rhythm";
}

// Equal, or one is a prefix of the other for longer words ("livin" / "living").
const same = (a: string, b: string) => a === b || (Math.min(a.length, b.length) >= 4 && (a.startsWith(b) || b.startsWith(a)));

/**
 * Up to 3 ToneDB entries for a song query, best first. The whole title has to
 * be there (most of it for titles of 4+ words), and nearly every query word
 * must be explained by the title or the artist: "Smoke" or "Metallica" alone
 * give nothing — Claude then asks which song.
 */
export function findToneDb(query: string, uiPart: string | null | undefined, index: ToneDbEntry[]): ToneDbCandidate[] {
  const q = normalizeTokens(query);
  if (q.length === 0) return [];
  const joined = q.join("");
  const want = partForUi(uiPart);

  const found: ToneDbCandidate[] = [];
  for (const e of index) {
    const songT = normalizeTokens(e.song);
    const artistT = normalizeTokens(e.artist);
    if (songT.length === 0) continue;
    const inQ = (t: string) => q.some((w) => same(w, t));
    const songCov = songT.filter(inQ).length / songT.length;
    if (!(songCov === 1 || (songT.length >= 4 && songCov >= 0.75))) continue;
    const artistJoined = artistT.join("");
    const artistCov = artistT.length === 0 ? 0 : joined.includes(artistJoined) ? 1 : artistT.filter(inQ).length / artistT.length;
    const explained = q.filter((w) => songT.some((t) => same(w, t)) || artistT.some((t) => same(w, t)) || w === artistJoined).length / q.length;
    if (explained < 0.75) continue;
    const score = Math.round((0.55 * songCov + 0.3 * artistCov + 0.15 * explained) * 100) / 100;
    found.push({ ...e, score });
  }

  const rank = (c: ToneDbCandidate) => (want && c.part === want ? 0 : c.part === "guitar" ? 1 : 2);
  return found.sort((a, b) => b.score - a.score || rank(a) - rank(b)).slice(0, 3);
}

/** A fresh index replaces the snapshot only if it looks complete (≥ 100 and ≥ half of the old one). */
export function acceptIndex(next: ToneDbEntry[], prev: ToneDbEntry[]): ToneDbEntry[] | null {
  return next.length >= 100 && next.length >= prev.length / 2 ? next : null;
}
