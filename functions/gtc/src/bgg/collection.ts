import { decodeXmlEntities, type FetchFn } from "./gameInfo.ts";

/** One `<item>` of a BoardGameGeek `collection` response. A game owned twice appears twice. */
export type CollectionItem = {
  gameId: string;
  name: string;
  year: number | null;
  imageUrl: string | null;
  comment: string | null;
  own: boolean;
  forTrade: boolean;
};

export type CollectionSummary = { ownedCount: number; forTradeCount: number };

/** BGG says the username does not exist. */
export class BggUserNotFoundError extends Error {}
/** BGG is still building the collection (202) or rate limiting (429) after every retry. */
export class BggNotReadyError extends Error {}

/** Waits between retries while BGG queues the collection: about 20 s in total, under the 30 s sync limit. */
export const RETRY_DELAYS_MS = [2_000, 3_000, 5_000, 5_000, 5_000];

const sleepFor = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

function tagText(xml: string, tag: string): string | null {
  const match = xml.match(new RegExp(`<${tag}\\b[^>]*>([\\s\\S]*?)</${tag}>`));
  if (!match?.[1]) return null;
  const value = decodeXmlEntities(match[1]).trim();
  return value === "" ? null : value;
}

const attr = (xml: string, name: string): string | null =>
  xml.match(new RegExp(`\\b${name}="([^"]*)"`))?.[1] ?? null;

/** Parses a `collection` response. Items without a game id or name are skipped. */
export function parseCollectionXml(xml: string): CollectionItem[] {
  const items: CollectionItem[] = [];
  for (const match of xml.matchAll(/<item\b([^>]*)>([\s\S]*?)<\/item>/g)) {
    const [, attributes = "", body = ""] = match;
    const gameId = attr(attributes, "objectid");
    const name = tagText(body, "name");
    if (!gameId || !/^[1-9]\d*$/.test(gameId) || !name) continue;
    const status = body.match(/<status\b[^>]*\/?>/)?.[0] ?? "";
    const year = Number.parseInt(tagText(body, "yearpublished") ?? "", 10);
    items.push({
      gameId,
      name,
      year: Number.isInteger(year) && year > 0 ? year : null,
      imageUrl: tagText(body, "thumbnail") ?? tagText(body, "image"),
      comment: tagText(body, "comment"),
      own: attr(status, "own") === "1",
      forTrade: attr(status, "fortrade") === "1",
    });
  }
  return items;
}

/** Counts every owned copy and every copy marked For Trade, like BGG's collection page. */
export function summarize(items: CollectionItem[]): CollectionSummary {
  return {
    ownedCount: items.filter((item) => item.own).length,
    forTradeCount: items.filter((item) => item.forTrade).length,
  };
}

/** The For Trade games, one entry per game even when several copies are marked. */
export function tradeItems(items: CollectionItem[]): CollectionItem[] {
  const byGame = new Map<string, CollectionItem>();
  for (const item of items) {
    if (item.forTrade && !byGame.has(item.gameId)) byGame.set(item.gameId, item);
  }
  return [...byGame.values()];
}

/**
 * Fetches a member's whole board game collection (expansions included). BGG answers 202 while it
 * prepares a collection it has not cached, so this retries until `RETRY_DELAYS_MS` runs out.
 */
export async function fetchCollection(
  username: string,
  {
    fetchFn = fetch,
    token = process.env["BGG_API_TOKEN"],
    sleep = sleepFor,
  }: { fetchFn?: FetchFn; token?: string; sleep?: (ms: number) => Promise<void> } = {},
): Promise<CollectionItem[]> {
  const url = `https://boardgamegeek.com/xmlapi2/collection?username=${encodeURIComponent(username)}&subtype=boardgame`;
  const init = { headers: { Authorization: token ? `Bearer ${token}` : "Bearer" } };
  for (let attempt = 0; ; attempt++) {
    const response = await fetchFn(url, init);
    if (response.status === 202 || response.status === 429) {
      const delay = RETRY_DELAYS_MS[attempt];
      if (delay === undefined) {
        throw new BggNotReadyError(
          "BoardGameGeek is still preparing your collection. Try again in a minute.",
        );
      }
      await sleep(delay);
      continue;
    }
    if (!response.ok) throw new Error(`BGG collection request failed (${response.status})`);
    const xml = await response.text();
    const error = xml.match(/<errors?\b[\s\S]*?<message>([\s\S]*?)<\/message>/)?.[1];
    if (error) {
      if (/invalid username/i.test(error)) {
        throw new BggUserNotFoundError("BoardGameGeek doesn't know that username.");
      }
      throw new Error(`BGG collection error: ${decodeXmlEntities(error).trim()}`);
    }
    return parseCollectionXml(xml);
  }
}
