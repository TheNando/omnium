import type { TaxonomyType } from "@omnium/schemas";

/**
 * BoardGameGeek `thing` API client, ported from the legacy app. The XML is parsed with
 * regular expressions on purpose so the Function needs no XML dependency.
 */
export type CreditRecord = { bggId: number; name: string; description: string | null };
export type GameCredits = Record<TaxonomyType, CreditRecord[]>;
export type GameStats = {
  minPlayers: number | null;
  maxPlayers: number | null;
  minPlaytime: number | null;
  maxPlaytime: number | null;
  rating: number | null;
  adjustedRating: number | null;
  weight: number | null;
};
/** What a game row needs when it is created from BGG instead of the ranks CSV. */
export type GameIdentity = { name: string | null; year: number | null; isExpansion: boolean };
export type GamePageData = {
  identity: GameIdentity;
  credits: GameCredits;
  imageUrl: string | null;
  stats: GameStats;
};
export type FetchFn = (input: string, init?: RequestInit) => Promise<Response>;

const LINK_TYPES: Record<TaxonomyType, string> = {
  artist: "boardgameartist",
  category: "boardgamecategory",
  designer: "boardgamedesigner",
  mechanic: "boardgamemechanic",
  publisher: "boardgamepublisher",
};

function parsePositiveInt(value: string | null): number | null {
  if (!value) return null;
  const parsed = Number.parseInt(value, 10);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : null;
}

function parseFloatField(value: string | null): number | null {
  if (!value) return null;
  const parsed = Number.parseFloat(value);
  return Number.isFinite(parsed) ? parsed : null;
}

const NAMED_ENTITIES: Record<string, string> = {
  amp: "&",
  apos: "'",
  gt: ">",
  lt: "<",
  quot: '"',
};

export function decodeXmlEntities(value: string): string {
  return value.replace(/&(#x[0-9a-fA-F]+|#[0-9]+|[a-zA-Z]+);/g, (_, entity: string) => {
    if (entity.startsWith("#x") || entity.startsWith("#X"))
      return String.fromCodePoint(parseInt(entity.slice(2), 16));
    if (entity.startsWith("#")) return String.fromCodePoint(parseInt(entity.slice(1), 10));
    return NAMED_ENTITIES[entity] ?? `&${entity};`;
  });
}

function extractTagValue(xml: string, tag: string): string | null {
  return xml.match(new RegExp(`<${tag}\\s+value="([^"]*)"\\s*/?>`))?.[1] ?? null;
}

function extractTagText(xml: string, tag: string): string | null {
  const match = xml.match(new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`));
  if (!match?.[1]) return null;
  const value = decodeXmlEntities(match[1]).trim();
  return value === "" ? null : value;
}

function linkRecords(xml: string, type: string): CreditRecord[] {
  const pattern = new RegExp(
    `<link\\s+type="${type}"\\s+id="(\\d+)"\\s+value="([^"]*)"\\s*/?>`,
    "g",
  );
  const records = new Map<number, CreditRecord>();
  for (const match of xml.matchAll(pattern)) {
    const bggId = parseInt(match[1]!, 10);
    const name = decodeXmlEntities(match[2]!).trim();
    if (name && !records.has(bggId)) records.set(bggId, { bggId, name, description: null });
  }
  return [...records.values()];
}

/** Parses a `thing?stats=1` response. Throws when there is no `<item>`. */
export function parseGameXml(xml: string): GamePageData {
  const itemMatch = xml.match(/<item\b([^>]*)>([\s\S]*?)<\/item>/);
  const itemXml = itemMatch?.[2];
  if (itemXml === undefined) throw new Error("XML data doesn't contain an item.");
  const ratingsXml = itemXml.match(/<ratings\b[^>]*>([\s\S]*?)<\/ratings>/)?.[1] ?? "";
  const credits = Object.fromEntries(
    Object.entries(LINK_TYPES).map(([type, link]) => [type, linkRecords(itemXml, link)]),
  ) as GameCredits;
  const primaryName = itemXml.match(/<name\s+type="primary"[^>]*\svalue="([^"]*)"/)?.[1];
  return {
    identity: {
      name: primaryName ? decodeXmlEntities(primaryName).trim() || null : null,
      year: parsePositiveInt(extractTagValue(itemXml, "yearpublished")),
      isExpansion: /\btype="boardgameexpansion"/.test(itemMatch?.[1] ?? ""),
    },
    credits,
    imageUrl: extractTagText(itemXml, "image"),
    stats: {
      minPlayers: parsePositiveInt(extractTagValue(itemXml, "minplayers")),
      maxPlayers: parsePositiveInt(extractTagValue(itemXml, "maxplayers")),
      minPlaytime: parsePositiveInt(extractTagValue(itemXml, "minplaytime")),
      maxPlaytime: parsePositiveInt(extractTagValue(itemXml, "maxplaytime")),
      rating: parseFloatField(extractTagValue(ratingsXml, "average")),
      adjustedRating: parseFloatField(extractTagValue(ratingsXml, "bayesaverage")),
      weight: parseFloatField(extractTagValue(ratingsXml, "averageweight")),
    },
  };
}

/** Fetches and parses enriched game details from BoardGameGeek. */
export async function fetchGameInfo(
  gameId: string,
  {
    fetchFn = fetch,
    token = process.env["BGG_API_TOKEN"],
  }: { fetchFn?: FetchFn; token?: string } = {},
): Promise<GamePageData> {
  const response = await fetchFn(`https://boardgamegeek.com/xmlapi2/thing?id=${gameId}&stats=1`, {
    headers: { Authorization: token ? `Bearer ${token}` : "Bearer" },
  });
  if (response.status === 404) throw new Error("Game not found on BGG");
  if (!response.ok) throw new Error("Failed to fetch BGG page");
  return parseGameXml(await response.text());
}
