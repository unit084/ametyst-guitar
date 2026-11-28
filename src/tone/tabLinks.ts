/**
 * Links to tab search on Ultimate Guitar and Songsterr (Task 24). Only links:
 * both are closed services without an API, and UG's terms forbid scraping —
 * nothing is fetched from them. The query goes through URLSearchParams, so
 * any characters stay inside the parameter.
 */
const query = (song: string, artist: string) => `${artist} ${song}`.trim();

export function ultimateGuitarSearchUrl(song: string, artist: string): string {
  const u = new URL("https://www.ultimate-guitar.com/search.php");
  u.search = new URLSearchParams({ search_type: "title", value: query(song, artist) }).toString();
  return u.toString();
}

export function songsterrSearchUrl(song: string, artist: string): string {
  const u = new URL("https://www.songsterr.com/");
  u.search = new URLSearchParams({ pattern: query(song, artist) }).toString();
  return u.toString();
}
