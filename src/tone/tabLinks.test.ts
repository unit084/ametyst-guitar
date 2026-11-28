import { describe, expect, it } from "vitest";
import { songsterrSearchUrl, ultimateGuitarSearchUrl } from "./tabLinks";

describe("tab search links", () => {
  it("builds the Ultimate Guitar search for title and artist", () => {
    const u = new URL(ultimateGuitarSearchUrl("Smoke on the Water", "Deep Purple"));
    expect(u.origin + u.pathname).toBe("https://www.ultimate-guitar.com/search.php");
    expect(u.searchParams.get("search_type")).toBe("title");
    expect(u.searchParams.get("value")).toBe("Deep Purple Smoke on the Water");
  });

  it("builds the Songsterr search", () => {
    const u = new URL(songsterrSearchUrl("Sweet Child O' Mine", "Guns N' Roses"));
    expect(u.origin + u.pathname).toBe("https://www.songsterr.com/");
    expect(u.searchParams.get("pattern")).toBe("Guns N' Roses Sweet Child O' Mine");
  });

  it("keeps special and Polish characters inside the query", () => {
    for (const [song, artist] of [
      ["Whisky moja żono", "Dżem"],
      ["It's a Long Way to the Top (If You Wanna Rock 'n' Roll)", "AC/DC"],
      ["Rock & Roll?#x=1", "Led Zeppelin"],
    ]) {
      const ug = new URL(ultimateGuitarSearchUrl(song, artist));
      expect(ug.host).toBe("www.ultimate-guitar.com");
      expect(ug.hash).toBe("");
      expect(ug.searchParams.get("value")).toBe(`${artist} ${song}`);
      const ss = new URL(songsterrSearchUrl(song, artist));
      expect(ss.host).toBe("www.songsterr.com");
      expect(ss.searchParams.get("pattern")).toBe(`${artist} ${song}`);
    }
    expect(ultimateGuitarSearchUrl("Whisky moja żono", "Dżem")).toContain("D%C5%BCem");
  });

  it("works with only a title", () => {
    expect(new URL(ultimateGuitarSearchUrl("Smoke on the Water", "")).searchParams.get("value")).toBe("Smoke on the Water");
  });
});
