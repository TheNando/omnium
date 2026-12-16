import { expect, test, vi } from "vite-plus/test";
import { decodeXmlEntities, fetchGameInfo, parseGameXml } from "../src/bgg/gameInfo.ts";

const xml = `<?xml version="1.0"?><items><item type="boardgame" id="13">
  <image>https://cf.geekdo-images.com/catan.jpg</image>
  <minplayers value="3" /><maxplayers value="4" />
  <minplaytime value="60" /><maxplaytime value="120" />
  <link type="boardgamecategory" id="1021" value="Economic" />
  <link type="boardgamecategory" id="1021" value="Economic" />
  <link type="boardgamemechanic" id="2072" value="Dice Rolling" />
  <link type="boardgamedesigner" id="11" value="Klaus Teuber" />
  <link type="boardgamepublisher" id="37" value="KOSMOS &amp; Co" />
  <statistics><ratings>
    <average value="7.1" /><bayesaverage value="6.9" /><averageweight value="2.3" />
  </ratings></statistics>
</item></items>`;

test("parses stats, credits and image", () => {
  const info = parseGameXml(xml);
  expect(info.imageUrl).toBe("https://cf.geekdo-images.com/catan.jpg");
  expect(info.stats).toEqual({
    minPlayers: 3,
    maxPlayers: 4,
    minPlaytime: 60,
    maxPlaytime: 120,
    rating: 7.1,
    adjustedRating: 6.9,
    weight: 2.3,
  });
  expect(info.credits.category).toEqual([{ bggId: 1021, name: "Economic", description: null }]);
  expect(info.credits.publisher[0]!.name).toBe("KOSMOS & Co");
  expect(info.credits.artist).toEqual([]);
});

test("parses the primary name, year and expansion flag", () => {
  expect(parseGameXml(xml).identity).toEqual({ name: null, year: null, isExpansion: false });
  const expansion = `<items><item type="boardgameexpansion" id="926">
    <name type="alternate" sortindex="1" value="Seefahrer" />
    <name type="primary" sortindex="5" value="The Settlers &amp; Seafarers" />
    <yearpublished value="1997" />
  </item></items>`;
  expect(parseGameXml(expansion).identity).toEqual({
    name: "The Settlers & Seafarers",
    year: 1997,
    isExpansion: true,
  });
});

test("throws without an item", () => {
  expect(() => parseGameXml("<items></items>")).toThrow();
});

test("decodes entities", () => {
  expect(decodeXmlEntities("&#233;&#x41;&lt;&bogus;")).toBe("éA<&bogus;");
});

test("sends the bearer token and maps 404", async () => {
  const fetchFn = vi.fn(async () => new Response(xml));
  await fetchGameInfo("13", { fetchFn, token: "t" });
  expect(fetchFn).toHaveBeenCalledWith("https://boardgamegeek.com/xmlapi2/thing?id=13&stats=1", {
    headers: { Authorization: "Bearer t" },
  });
  await expect(
    fetchGameInfo("1", { fetchFn: async () => new Response("", { status: 404 }) }),
  ).rejects.toThrow("Game not found on BGG");
});
