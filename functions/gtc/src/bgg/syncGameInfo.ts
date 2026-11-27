import { TAXONOMY_TYPES, type Game } from "@omnium/schemas";
import type { Store } from "../store.ts";
import type { GamePageData } from "./gameInfo.ts";

export type FetchGameInfo = (gameId: string) => Promise<GamePageData>;
type Logger = (message: string) => void;

const STAT_KEYS = [
  "minPlayers",
  "maxPlayers",
  "minPlaytime",
  "maxPlaytime",
  "rating",
  "adjustedRating",
  "weight",
] as const;

/**
 * Fills in only what a game is missing: credits (taxonomy ids), stats and the cached
 * cover image. Returns whether anything was fetched. Port of the legacy syncGameInfo.
 */
export async function syncGameInfoIfMissing(
  store: Store,
  game: Game,
  fetchGameInfo: FetchGameInfo,
  logError: Logger,
): Promise<boolean> {
  const missingCredits = game.infoSyncedAt === null;
  const missingStats = STAT_KEYS.some((key) => game[key] === null);
  const missingImageUrl = game.imageUrl === null;
  const missingStoredImage = game.imageUrl !== null && game.imageFileId === null;
  if (!missingCredits && !missingStats && !missingImageUrl && !missingStoredImage) return false;

  let imageUrl = game.imageUrl;
  if (missingCredits || missingStats || missingImageUrl) {
    const info = await fetchGameInfo(game.$id);
    const update: Partial<Game> = {};
    // Like the legacy COALESCE update: a missing BGG value never clears a known one.
    for (const key of STAT_KEYS) update[key] = info.stats[key] ?? game[key];
    if (missingCredits) {
      await store.upsertTaxonomy(
        TAXONOMY_TYPES.flatMap((type) => info.credits[type].map((record) => ({ type, ...record }))),
      );
      update.categoryIds = info.credits.category.map((record) => record.bggId);
      update.mechanicIds = info.credits.mechanic.map((record) => record.bggId);
      update.designerIds = info.credits.designer.map((record) => record.bggId);
      update.publisherIds = info.credits.publisher.map((record) => record.bggId);
      update.artistIds = info.credits.artist.map((record) => record.bggId);
      update.infoSyncedAt = new Date().toISOString();
    }
    if (missingImageUrl && info.imageUrl) {
      update.imageUrl = info.imageUrl;
      imageUrl = info.imageUrl;
    }
    await store.updateGame(game.$id, update);
  }

  if (imageUrl && game.imageFileId === null) {
    try {
      const imageFileId = await store.storeGameImage(game.$id, imageUrl);
      await store.updateGame(game.$id, { imageFileId });
    } catch (error) {
      logError(`Unable to store BGG image for game ${game.$id}: ${String(error)}`);
    }
  }
  return true;
}
