import { expect, test, vi } from "vite-plus/test";
import {
  BggNotReadyError,
  BggUserNotFoundError,
  RETRY_DELAYS_MS,
  fetchCollection,
  parseCollectionXml,
  summarize,
  tradeItems,
} from "../src/bgg/collection.ts";

const xml = `<?xml version="1.0" encoding="utf-8" standalone="yes"?>
<items totalitems="4" termsofuse="https://boardgamegeek.com/xmlapi/termsofuse">
  <item objecttype="thing" objectid="13" subtype="boardgame" collid="1">
    <name sortindex="1">Catan</name>
    <yearpublished>1995</yearpublished>
    <image>https://cf.geekdo-images.com/catan.jpg</image>
    <thumbnail>https://cf.geekdo-images.com/catan_t.jpg</thumbnail>
    <status own="1" prevowned="0" fortrade="1" want="0" wanttoplay="0" wanttobuy="0" wishlist="0" preordered="0" lastmodified="2024-01-01 10:00:00" />
    <numplays>3</numplays>
    <comment>Sleeved &amp; complete</comment>
  </item>
  <item objecttype="thing" objectid="13" subtype="boardgame" collid="2">
    <name sortindex="1">Catan</name>
    <status own="1" prevowned="0" fortrade="1" want="0" wanttoplay="0" wanttobuy="0" wishlist="0" preordered="0" lastmodified="2024-01-01 10:00:00" />
  </item>
  <item objecttype="thing" objectid="926" subtype="boardgame" collid="3">
    <name sortindex="5">Catan: Seafarers</name>
    <status own="1" prevowned="0" fortrade="0" want="0" wanttoplay="0" wanttobuy="0" wishlist="0" preordered="0" lastmodified="2024-01-01 10:00:00" />
  </item>
  <item objecttype="thing" objectid="822" subtype="boardgame" collid="4">
    <name sortindex="1">Carcassonne</name>
    <yearpublished>2000</yearpublished>
    <status own="0" prevowned="0" fortrade="0" want="0" wanttoplay="0" wanttobuy="0" wishlist="1" preordered="0" lastmodified="2024-01-01 10:00:00" />
  </item>
</items>`;

const ok = () => new Response(xml);
const queued = () =>
  new Response("<message>Your request has been accepted.</message>", { status: 202 });

test("parses items, flags, entities and missing fields", () => {
  const items = parseCollectionXml(xml);
  expect(items).toHaveLength(4);
  expect(items[0]).toEqual({
    gameId: "13",
    name: "Catan",
    year: 1995,
    imageUrl: "https://cf.geekdo-images.com/catan_t.jpg",
    comment: "Sleeved & complete",
    own: true,
    forTrade: true,
  });
  expect(items[2]).toMatchObject({ gameId: "926", year: null, imageUrl: null, comment: null });
  expect(items[3]).toMatchObject({ own: false, forTrade: false });
});

test("counts copies and lists each For Trade game once", () => {
  const items = parseCollectionXml(xml);
  expect(summarize(items)).toEqual({ ownedCount: 3, forTradeCount: 2 });
  expect(tradeItems(items).map((item) => item.gameId)).toEqual(["13"]);
});

test("sends the bearer token and encodes the username", async () => {
  const fetchFn = vi.fn(async () => ok());
  await fetchCollection("Jane Doe", { fetchFn, token: "t" });
  expect(fetchFn).toHaveBeenCalledWith(
    "https://boardgamegeek.com/xmlapi2/collection?username=Jane%20Doe&subtype=boardgame",
    { headers: { Authorization: "Bearer t" } },
  );
});

test("retries while BGG queues the collection", async () => {
  const fetchFn = vi.fn().mockResolvedValueOnce(queued()).mockResolvedValueOnce(ok());
  const sleep = vi.fn(async () => {});
  const items = await fetchCollection("jane", { fetchFn, sleep });
  expect(items).toHaveLength(4);
  expect(sleep).toHaveBeenCalledWith(RETRY_DELAYS_MS[0]);
});

test("gives up after the retry budget", async () => {
  const fetchFn = vi.fn(async () => queued());
  const sleep = vi.fn(async () => {});
  await expect(fetchCollection("jane", { fetchFn, sleep })).rejects.toBeInstanceOf(
    BggNotReadyError,
  );
  expect(sleep).toHaveBeenCalledTimes(RETRY_DELAYS_MS.length);
});

test("maps an invalid username", async () => {
  const fetchFn = async () =>
    new Response(
      `<?xml version="1.0"?><errors><error><message>Invalid username specified</message></error></errors>`,
    );
  await expect(fetchCollection("nobody", { fetchFn })).rejects.toBeInstanceOf(BggUserNotFoundError);
});

test("throws on other HTTP errors", async () => {
  const fetchFn = async () => new Response("", { status: 500 });
  await expect(fetchCollection("jane", { fetchFn })).rejects.toThrow("(500)");
});
