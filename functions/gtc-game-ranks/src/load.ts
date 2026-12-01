import { Query } from "node-appwrite";
import type { RunDeps } from "./run.ts";

type RunDb = RunDeps["db"];
import { GTC_DATABASE_ID, GTC_TABLES, gameSchema, listingSchema } from "@omnium/schemas";
import { BATCH_SIZE, parseGameRanksCsv, type RankedGame } from "./ranks.ts";

const databaseId = GTC_DATABASE_ID;
const CONCURRENCY = 4;

/** Row data for an upsert. Null ratings are left out so a missing value never clears a known one. */
export function toGameRow(game: RankedGame): Record<string, unknown> {
  const row: Record<string, unknown> = {
    $id: game.id,
    name: game.name,
    year: game.year,
    isExpansion: game.isExpansion,
  };
  if (game.rating !== null) row["rating"] = game.rating;
  if (game.adjustedRating !== null) row["adjustedRating"] = game.adjustedRating;
  return row;
}

/** Upserts every game (CSV text is validated first) in batches of 50, a few batches at a time. */
export async function loadGameRanks(
  db: Pick<RunDb, "upsertRows">,
  input: string | RankedGame[],
  log: (message: string) => void,
): Promise<number> {
  const games = typeof input === "string" ? parseGameRanksCsv(input) : input;
  const batches: RankedGame[][] = [];
  for (let start = 0; start < games.length; start += BATCH_SIZE) {
    batches.push(games.slice(start, start + BATCH_SIZE));
  }
  let next = 0;
  let done = 0;
  let lastPercent = 0;
  const worker = async () => {
    while (next < batches.length) {
      const batch = batches[next++]!;
      await db.upsertRows({ databaseId, tableId: GTC_TABLES.games, rows: batch.map(toGameRow) });
      done += batch.length;
      const percent = Math.floor((done / games.length) * 20) * 5;
      if (percent > lastPercent) {
        lastPercent = percent;
        log(`${percent}% complete (${done}/${games.length})`);
      }
    }
  };
  await Promise.all(Array.from({ length: CONCURRENCY }, worker));
  return games.length;
}

/** Re-copies refreshed game fields onto listings, which hold denormalized copies. */
export async function resyncListings(
  db: Pick<RunDb, "listRows" | "getRow" | "updateRow">,
): Promise<number> {
  let updated = 0;
  let cursor: string | undefined;
  const games = new Map<string, ReturnType<typeof gameSchema.parse> | null>();
  for (;;) {
    const { rows } = await db.listRows({
      databaseId,
      tableId: GTC_TABLES.listings,
      queries: [Query.limit(100), ...(cursor ? [Query.cursorAfter(cursor)] : [])],
    });
    for (const raw of rows) {
      const listing = listingSchema.parse(raw);
      if (!games.has(listing.gameId)) {
        const row = await db
          .getRow({ databaseId, tableId: GTC_TABLES.games, rowId: listing.gameId })
          .catch(() => null);
        games.set(listing.gameId, row ? gameSchema.parse(row) : null);
      }
      const game = games.get(listing.gameId);
      if (!game) continue;
      const data = {
        gameName: game.name,
        gameYear: game.year,
        rating: game.rating,
        adjustedRating: game.adjustedRating,
      };
      const changed =
        listing.gameName !== data.gameName ||
        listing.gameYear !== data.gameYear ||
        listing.rating !== data.rating ||
        listing.adjustedRating !== data.adjustedRating;
      if (changed) {
        await db.updateRow({ databaseId, tableId: GTC_TABLES.listings, rowId: listing.$id, data });
        updated++;
      }
    }
    if (rows.length < 100) return updated;
    cursor = rows[rows.length - 1]!.$id;
  }
}
