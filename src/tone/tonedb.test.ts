import { describe, expect, it } from "vitest";
import { acceptIndex, findToneDb, isToneDbUrl, normalizeTokens, parseSitemap, partForUi, type ToneDbEntry } from "./tonedb";

// Real URLs from tonedb.co/sitemap.xml (2026-11-28).
const URLS = [
  "https://tonedb.co/tones/deep-purple/smoke-on-the-water/lead-guitar-965a",
  "https://tonedb.co/tones/deep-purple/smoke-on-the-water/rhythm-guitar-5065",
  "https://tonedb.co/tones/guns-n--roses/sweet-child-o--mine/lead-guitar-0fe2",
  "https://tonedb.co/tones/metallica/enter-sandman/lead-guitar-5d81",
  "https://tonedb.co/tones/metallica/enter-sandman/rhythm-guitar-8e6a",
  "https://tonedb.co/tones/metallica/master-of-puppets/lead-guitar-abcf",
  "https://tonedb.co/tones/nirvana/smells-like-teen-spirit/rhythm-guitar-909a",
  "https://tonedb.co/tones/nirvana/smells-like-teen-spirit/lead-guitar-bd30",
  "https://tonedb.co/tones/ac-dc/it-s-a-long-way-to-the-top--if-you-wanna-rock--n--roll/rhythm-guitar-c3b4",
  "https://tonedb.co/tones/joan-jett---the-blackhearts/i-love-rock--n--roll/lead-guitar-0598",
  "https://tonedb.co/tones/bon-jovi/livin--on-a-prayer/lead-guitar-the-talk-box-intro-riff-b987",
  "https://tonedb.co/tones/howlin--wolf/smokestack-lightnin/lead-guitar-c283",
  "https://tonedb.co/tones/the-who/the-real-me/drums-bd06",
  "https://tonedb.co/tones/deep-purple/smoke-on-the-water/bass-guitar-1a2b",
];

const xml = `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
<url><loc>https://tonedb.co</loc></url><url><loc>https://tonedb.co/artists/deep-purple</loc></url>
${URLS.map((u) => `<url><loc>${u}</loc><lastmod>2026-11-06</lastmod></url>`).join("\n")}</urlset>`;

const index: ToneDbEntry[] = parseSitemap(xml);
const urls = (q: string, p?: string) => findToneDb(q, p, index).map((c) => c.url);

describe("parseSitemap", () => {
  it("keeps guitar tones only (no bass, drums or other pages)", () => {
    expect(index).toHaveLength(12);
    expect(index.some((e) => e.url.includes("bass-guitar") || e.url.includes("drums"))).toBe(false);
  });

  it("rebuilds readable names and the part from the slug", () => {
    const smoke = index.find((e) => e.url.endsWith("rhythm-guitar-5065"))!;
    expect(smoke).toMatchObject({ artist: "Deep Purple", song: "Smoke on the Water", part: "rhythm" });
    const gnr = index.find((e) => e.url.endsWith("lead-guitar-0fe2"))!;
    expect(gnr).toMatchObject({ artist: "Guns N Roses", song: "Sweet Child O Mine", part: "lead" });
    const bj = index.find((e) => e.url.endsWith("b987"))!;
    expect(bj).toMatchObject({ part: "lead", detail: "the talk box intro riff" });
  });

  it("returns nothing for garbage", () => {
    expect(parseSitemap("<html>nope</html>")).toEqual([]);
  });
});

describe("normalizeTokens", () => {
  it("folds diacritics, case, punctuation, apostrophes and 'the'", () => {
    expect(normalizeTokens("Motörhead — The Ace of Spades!")).toEqual(["motorhead", "ace", "of", "spades"]);
    expect(normalizeTokens("Guns N' Roses")).toEqual(["guns", "n", "roses"]);
    expect(normalizeTokens("AC/DC")).toEqual(["ac", "dc"]);
    expect(normalizeTokens("It's a Long Way")).toEqual(["it", "s", "a", "long", "way"]);
  });
});

describe("partForUi", () => {
  it("maps the tab's parts", () => {
    expect(partForUi("Solo")).toBe("lead");
    for (const p of ["Riff", "Zwrotka", "Refren", "Intro"]) expect(partForUi(p)).toBe("rhythm");
    expect(partForUi(undefined)).toBeUndefined();
  });
});

describe("findToneDb", () => {
  it("finds a song by title, with or without the artist, in any order", () => {
    expect(urls("Smoke on the Water")).toHaveLength(2);
    expect(urls("smoke on the water deep purple")[0]).toContain("deep-purple/smoke-on-the-water");
    expect(urls("Smoke on the Water — Deep Purple")[0]).toContain("deep-purple/smoke-on-the-water");
    expect(urls("Deep Purple - Smoke On The Water")).toHaveLength(2);
  });

  it("puts the right part first and maps Riff to rhythm, Solo to lead", () => {
    expect(urls("Smoke on the Water", "Riff")[0]).toMatch(/rhythm-guitar-5065$/);
    expect(urls("Smoke on the Water", "Solo")[0]).toMatch(/lead-guitar-965a$/);
    expect(urls("Enter Sandman metallica", "Zwrotka")[0]).toMatch(/rhythm-guitar-8e6a$/);
  });

  it("copes with apostrophes, slashes and dropped letters", () => {
    expect(urls("Sweet Child O' Mine")[0]).toMatch(/0fe2$/);
    expect(urls("sweet child o mine guns n roses")[0]).toMatch(/0fe2$/);
    expect(urls("Living on a Prayer Bon Jovi")[0]).toMatch(/b987$/);
    expect(urls("AC/DC It's a Long Way to the Top (If You Wanna Rock 'n' Roll)")[0]).toMatch(/c3b4$/);
    expect(urls("Smells Like Teen Spirit")).toHaveLength(2);
  });

  it("does not guess from a partial or artist-only query", () => {
    expect(urls("Smoke")).toEqual([]); // ambiguous on purpose — Claude asks
    expect(urls("Metallica")).toEqual([]);
    expect(urls("Stairway to Heaven")).toEqual([]);
    expect(urls("")).toEqual([]);
  });

  it("returns at most 3 candidates with a score in (0, 1]", () => {
    const c = findToneDb("rock n roll", undefined, index);
    expect(c.length).toBeLessThanOrEqual(3);
    for (const x of findToneDb("Enter Sandman", undefined, index)) {
      expect(x.score).toBeGreaterThan(0);
      expect(x.score).toBeLessThanOrEqual(1);
    }
  });
});

describe("isToneDbUrl", () => {
  it("accepts only https tone pages on tonedb.co", () => {
    expect(isToneDbUrl("https://tonedb.co/tones/deep-purple/smoke-on-the-water/lead-guitar-965a")).toBe(true);
    expect(isToneDbUrl("https://www.tonedb.co/tones/a/b/lead-guitar-1234")).toBe(true);
    expect(isToneDbUrl("http://tonedb.co/tones/a/b/lead-guitar-1234")).toBe(false);
    expect(isToneDbUrl("https://tonedb.co.evil.com/tones/a/b/c")).toBe(false);
    expect(isToneDbUrl("javascript:alert(1)")).toBe(false);
    expect(isToneDbUrl("https://tonedb.co/admin")).toBe(false);
  });
});

describe("acceptIndex", () => {
  const many = (n: number) => Array.from({ length: n }, (_, i) => ({ ...index[0], url: `${index[0].url}${i}` }));
  it("takes a plausible new index", () => {
    expect(acceptIndex(many(520), many(500))).toHaveLength(520);
    expect(acceptIndex(many(300), [])).toHaveLength(300);
  });
  it("keeps the snapshot when the new one looks broken or truncated", () => {
    expect(acceptIndex([], many(500))).toBeNull();
    expect(acceptIndex(many(80), [])).toBeNull();
    expect(acceptIndex(many(200), many(500))).toBeNull();
  });
});
