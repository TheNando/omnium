import {
  ALLOWED_IMAGE_TYPES,
  MAX_LISTING_IMAGES,
  conversationPairKey,
  type Conversation,
  type Game,
  type GtcActionResult,
  type Listing,
  type ParsedGtcAction,
} from "@omnium/schemas";
import {
  BggNotReadyError,
  BggUserNotFoundError,
  summarize,
  tradeItems,
  type CollectionItem,
} from "./bgg/collection.ts";
import type { GamePageData } from "./bgg/gameInfo.ts";
import type { FetchGameInfo } from "./bgg/syncGameInfo.ts";
import { syncGameInfoIfMissing } from "./bgg/syncGameInfo.ts";
import {
  LAST_MESSAGE_PREVIEW_LENGTH,
  done,
  fail,
  loadOwnConversation,
  ownListing,
  readTimeKey,
  refreshHasUnread,
  type Deps,
  type Failure,
} from "./common.ts";
import {
  answerOffer,
  cancelDeal,
  changeOffer,
  completeListing,
  makeOffer,
  reopenListing,
  withdrawOffer,
} from "./offers.ts";
import { ConflictError, type Data, type Store } from "./store.ts";

export type { Deps } from "./common.ts";

/** Game fields copied onto a listing so catalog filters run as one query. */
function gameCopy(game: Game) {
  return {
    gameId: game.$id,
    gameName: game.name,
    gameYear: game.year,
    gameImageFileId: game.imageFileId,
    minPlayers: game.minPlayers,
    maxPlayers: game.maxPlayers,
    minPlaytime: game.minPlaytime,
    maxPlaytime: game.maxPlaytime,
    weight: game.weight,
    rating: game.rating,
    adjustedRating: game.adjustedRating,
    categoryIds: game.categoryIds,
    mechanicIds: game.mechanicIds,
  };
}

/**
 * Creates a game the ranks CSV did not include (unranked or new on BGG), from BGG's own data so
 * the client never decides a game's name. Returns null when BGG doesn't know the game.
 */
async function createGameFromBgg(
  { store, logError }: Deps,
  gameId: string,
  fetchGameInfo: FetchGameInfo,
) {
  try {
    const { identity } = await fetchGameInfo(gameId);
    if (!identity.name) return null;
    await store.createGame(gameId, {
      name: identity.name,
      year: identity.year,
      isExpansion: identity.isExpansion,
      minPlayers: null,
      maxPlayers: null,
      minPlaytime: null,
      maxPlaytime: null,
      rating: null,
      adjustedRating: null,
      weight: null,
      imageUrl: null,
      imageFileId: null,
      infoSyncedAt: null,
      categoryIds: [],
      mechanicIds: [],
      designerIds: [],
      publisherIds: [],
      artistIds: [],
    });
    return await store.getGame(gameId);
  } catch (error) {
    logError(`Unable to create game ${gameId} from BGG: ${String(error)}`);
    return null;
  }
}

/**
 * Loads the game, creating it from BGG if the catalog lacks it, and enriches it from BGG.
 * Enrichment is best-effort and never fails the action.
 */
async function loadSyncedGame(deps: Deps, gameId: string) {
  const { store, logError } = deps;
  // A game created here is synced from the same BGG response instead of a second request.
  let fetched: Promise<GamePageData> | undefined;
  const fetchGameInfo: FetchGameInfo = (id) => (fetched ??= deps.fetchGameInfo(id));
  const game =
    (await store.getGame(gameId)) ?? (await createGameFromBgg(deps, gameId, fetchGameInfo));
  if (!game) return null;
  try {
    if (await syncGameInfoIfMissing(store, game, fetchGameInfo, logError)) {
      return (await store.getGame(gameId)) ?? game;
    }
  } catch (error) {
    logError(`Unable to sync game info for game ${gameId}: ${String(error)}`);
  }
  return game;
}

async function checkShop(store: Store, shopId: string | null | undefined): Promise<Failure | null> {
  if (!shopId) return null;
  return (await store.getShop(shopId)) ? null : fail("invalid_request", "Shop not found");
}

/** Appends a message. Sending also marks the conversation read for the sender. */
async function appendMessage(deps: Deps, conversation: Conversation, userId: string, text: string) {
  const { store } = deps;
  await store.createMessage({
    conversationId: conversation.$id,
    senderId: userId,
    text,
    participantIds: [conversation.senderId, conversation.recipientId],
  });
  const now = deps.now().toISOString();
  await store.updateConversation(conversation.$id, {
    lastMessageText: text.slice(0, LAST_MESSAGE_PREVIEW_LENGTH),
    lastMessageAt: now,
    lastSenderId: userId,
    [readTimeKey(conversation, userId)]: now,
  });
  await refreshHasUnread(store, conversation.listingId);
}

async function createListing(
  deps: Deps,
  input: Extract<ParsedGtcAction, { action: "createListing" }>["listing"],
  userId: string,
): Promise<GtcActionResult> {
  const { store } = deps;
  const shopError = await checkShop(store, input.preferredShopId);
  if (shopError) return shopError;
  const game = await loadSyncedGame(deps, input.gameId);
  if (!game) return fail("invalid_request", "Game not found");

  const listingId = deps.newId();
  const data: Data<Listing> = {
    userId,
    description: input.description,
    condition: input.condition,
    price: input.price,
    status: input.status,
    preferredShopId: input.preferredShopId,
    ...gameCopy(game),
    coverImageId: null,
    imageCount: 0,
    hasUnread: false,
  };
  await store.createListing(listingId, data);
  await store.refreshFilterOptions();
  return done(listingId, true);
}

async function updateListing(
  deps: Deps,
  action: Extract<ParsedGtcAction, { action: "updateListing" }>,
  userId: string,
): Promise<GtcActionResult> {
  const { store } = deps;
  const listing = await ownListing(store, action.listingId, userId);
  if (!listing) return fail("not_found", "Listing not found");
  const input = action.listing;
  const shopError = await checkShop(store, input.preferredShopId);
  if (shopError) return shopError;

  // Legacy semantics: omitted (or emptied) fields keep their value; preferredShopId can be cleared.
  const data: Partial<Data<Listing>> = {};
  if (input.description != null) data.description = input.description;
  if (input.condition !== undefined) data.condition = input.condition;
  if (input.price !== undefined) data.price = input.price;
  if (input.status !== undefined) data.status = input.status;
  if (input.preferredShopId !== undefined) data.preferredShopId = input.preferredShopId;
  const gameChanged = input.gameId !== undefined && input.gameId !== listing.gameId;
  if (gameChanged) {
    const game = await loadSyncedGame(deps, input.gameId!);
    if (!game) return fail("invalid_request", "Game not found");
    Object.assign(data, gameCopy(game));
  }
  if (Object.keys(data).length > 0) await store.updateListing(listing.$id, data);
  if (gameChanged) await store.refreshFilterOptions();
  return done(listing.$id);
}

/**
 * Claims the listing's deal row before deleting, so an offer can't be accepted while the listing
 * goes away. The marker stays behind; a delete that stopped halfway can be run again.
 */
async function blockAccepts(deps: Deps, listing: Listing): Promise<Failure | null> {
  const { store } = deps;
  const accepted = fail(
    "conflict",
    "An offer on this game was just accepted, so it wasn't deleted.",
  );
  const existing = await store.getDeal(listing.$id);
  if (existing) return existing.kind === "offer" && listing.status === "open" ? accepted : null;
  try {
    await store.commit([
      {
        create: "listingDeals",
        id: listing.$id,
        data: {
          kind: "deleted",
          sellerId: listing.userId,
          buyerId: null,
          conversationId: null,
          offerVersion: null,
          amount: null,
          completedAt: null,
        },
        readers: [listing.userId],
      },
    ]);
    return null;
  } catch (error) {
    if (!(error instanceof ConflictError)) throw error;
    const deal = await store.getDeal(listing.$id);
    if (deal?.kind === "deleted") return null;
    if (deal?.kind === "offer") return accepted;
    deps.logError(`Unable to delete listing ${listing.$id}: ${String(error)}`);
    return fail("conflict", "This listing changed. Reload it and try again.");
  }
}

async function deleteListing(deps: Deps, listingId: string, userId: string) {
  const { store } = deps;
  const listing = await ownListing(store, listingId, userId);
  if (!listing) return fail("not_found", "Listing not found");
  const blocked = await blockAccepts(deps, listing);
  if (blocked) return blocked;
  const images = await store.listListingImages(listing.$id);
  await store.deleteListingImages(listing.$id);
  for (const image of images) {
    try {
      await store.deleteFile(image.fileId);
    } catch (error) {
      deps.logError(`Unable to delete file ${image.fileId}: ${String(error)}`);
    }
  }
  // Conversations about the listing stay, detached from it (legacy ON DELETE SET NULL).
  for (const conversation of await store.listListingConversations(listing.$id)) {
    await store.updateConversation(conversation.$id, { listingId: null });
  }
  await store.deleteListing(listing.$id);
  await store.refreshFilterOptions();
  return done(listing.$id);
}

async function addListingImage(
  deps: Deps,
  { listingId, fileId }: { listingId: string; fileId: string },
  userId: string,
): Promise<GtcActionResult> {
  const { store } = deps;
  const file = await store.getFile(fileId);
  const listing = await ownListing(store, listingId, userId);
  // A file the caller did not upload is never touched, so it cannot be deleted by mistake.
  if (!file || !file.$permissions.some((permission) => permission.includes(`user:${userId}`))) {
    return fail("not_found", "Image not found");
  }
  const discard = async (failure: Failure) => {
    await store.deleteFile(fileId).catch(() => {});
    return failure;
  };
  if (!listing) return discard(fail("not_found", "Listing not found"));
  if (!(ALLOWED_IMAGE_TYPES as readonly string[]).includes(file.mimeType)) {
    return discard(fail("invalid_request", "Images must be webp, png, or jpg."));
  }
  if (!(await store.reserveImageSlot(listing.$id, MAX_LISTING_IMAGES))) {
    return discard(fail("conflict", `You can upload up to ${MAX_LISTING_IMAGES} images.`));
  }
  try {
    await store.lockFile(fileId);
    const image = await store.createListingImage({
      listingId: listing.$id,
      ownerId: userId,
      fileId,
      width: null,
      height: null,
      mimeType: file.mimeType,
    });
    // The cover is the oldest image, which also settles two first uploads racing.
    const [first] = await store.listListingImages(listing.$id);
    const coverImageId = first?.fileId ?? fileId;
    if (coverImageId !== listing.coverImageId) {
      await store.updateListing(listing.$id, { coverImageId });
    }
    return done(image.$id, true);
  } catch (error) {
    deps.logError(`Unable to save image ${fileId}: ${String(error)}`);
    await store.releaseImageSlot(listing.$id).catch(() => {});
    return discard(fail("internal", "Unable to save image"));
  }
}

async function startConversation(
  deps: Deps,
  action: Extract<ParsedGtcAction, { action: "startConversation" }>,
  userId: string,
): Promise<GtcActionResult> {
  const { store } = deps;
  const { recipientId, listingId, text } = action;
  if (recipientId === userId) {
    return fail("invalid_request", "Cannot start a conversation with yourself");
  }
  if (!(await store.getUser(recipientId))) return fail("invalid_request", "recipient not found");
  let listingGameName: string | null = null;
  if (listingId) {
    const listing = await store.getListing(listingId);
    if (!listing || listing.userId !== recipientId) {
      return fail("invalid_request", "listing does not belong to the recipient");
    }
    listingGameName = listing.gameName;
  }

  const pairKey = conversationPairKey(userId, recipientId, listingId);
  let conversation = await store.findConversationByPairKey(pairKey);
  let created = false;
  if (!conversation) {
    const now = deps.now().toISOString();
    try {
      conversation = await store.createConversation({
        participantIds: [userId, recipientId],
        senderId: userId,
        recipientId,
        listingId,
        listingGameName,
        pairKey,
        lastMessageText: null,
        lastMessageAt: null,
        lastSenderId: null,
        senderLastReadAt: now,
        recipientLastReadAt: now,
      });
      created = true;
    } catch (error) {
      // Someone created the same conversation at the same time: append to theirs.
      if (!(error instanceof ConflictError)) throw error;
      conversation = await store.findConversationByPairKey(pairKey);
      if (!conversation) throw error;
    }
  }
  await appendMessage(deps, conversation, userId, text);
  return done(conversation.$id, created);
}

async function ensureProfile({ store }: Deps, userId: string): Promise<GtcActionResult> {
  const user = await store.getUser(userId);
  if (!user) return fail("unauthorized", "Sign in first.");
  const existing = await store.getProfile(userId);
  const name = user.name || existing?.name || null;
  if (!existing || existing.name !== name) {
    await store.upsertProfile(userId, { name, avatarUrl: existing?.avatarUrl ?? null });
  }
  return done(userId, !existing);
}

// ---------------------------------------------------------------- BoardGameGeek collection

/** Collection counts are refetched at most this often, however often the profile is opened. */
export const BGG_REFRESH_INTERVAL_MS = 60 * 1000;

/** Fetches a collection, turning BGG's answers into results the member can act on. */
async function loadCollection(deps: Deps, username: string): Promise<CollectionItem[] | Failure> {
  try {
    return await deps.fetchCollection(username);
  } catch (error) {
    if (error instanceof BggUserNotFoundError) return fail("not_found", error.message);
    if (error instanceof BggNotReadyError) return fail("conflict", error.message);
    deps.logError(`BGG collection request for ${username} failed: ${String(error)}`);
    return fail("internal", "BoardGameGeek isn't answering right now. Try again later.");
  }
}

async function saveCounts(deps: Deps, userId: string, username: string, items: CollectionItem[]) {
  await deps.store.upsertBggAccount(userId, {
    username,
    ...summarize(items),
    syncedAt: deps.now().toISOString(),
  });
}

async function setBggUsername(
  deps: Deps,
  username: string | null,
  userId: string,
): Promise<GtcActionResult> {
  if (username === null) {
    await deps.store.deleteBggAccount(userId);
    return done(userId);
  }
  const items = await loadCollection(deps, username);
  if (!Array.isArray(items)) return items;
  await saveCounts(deps, userId, username, items);
  return done(userId);
}

async function refreshBggCollection(deps: Deps, userId: string): Promise<GtcActionResult> {
  const account = await deps.store.getBggAccount(userId);
  if (!account) return fail("not_found", "Link your BoardGameGeek account first.");
  const syncedAt = account.syncedAt ? new Date(account.syncedAt).getTime() : 0;
  if (deps.now().getTime() - syncedAt < BGG_REFRESH_INTERVAL_MS) return done(userId);
  const items = await loadCollection(deps, account.username);
  if (!Array.isArray(items)) return items;
  await saveCounts(deps, userId, account.username, items);
  return done(userId);
}

async function listBggTrades(deps: Deps, userId: string): Promise<GtcActionResult> {
  const account = await deps.store.getBggAccount(userId);
  if (!account) return fail("not_found", "Link your BoardGameGeek account first.");
  const items = await loadCollection(deps, account.username);
  if (!Array.isArray(items)) return items;
  await saveCounts(deps, userId, account.username, items);
  const listed = await deps.store.listActiveListingGameIds(userId);
  const trades = tradeItems(items)
    .map((item) => ({
      gameId: item.gameId,
      name: item.name,
      year: item.year,
      imageUrl: item.imageUrl,
      comment: item.comment,
      alreadyListed: listed.has(item.gameId),
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
  return { ok: true, id: userId, trades };
}

export async function runAction(
  deps: Deps,
  action: ParsedGtcAction,
  userId: string,
): Promise<GtcActionResult> {
  const { store } = deps;
  switch (action.action) {
    case "ensureProfile":
      return ensureProfile(deps, userId);
    case "createListing":
      return createListing(deps, action.listing, userId);
    case "updateListing":
      return updateListing(deps, action, userId);
    case "deleteListing":
      return deleteListing(deps, action.listingId, userId);
    case "addListingImage":
      return addListingImage(deps, action, userId);
    case "startConversation":
      return startConversation(deps, action, userId);
    case "sendMessage": {
      const conversation = await loadOwnConversation(store, action.conversationId, userId);
      if ("ok" in conversation) return conversation;
      await appendMessage(deps, conversation, userId, action.text);
      return done(conversation.$id);
    }
    case "markRead": {
      const conversation = await loadOwnConversation(store, action.conversationId, userId);
      if ("ok" in conversation) return conversation;
      await store.updateConversation(conversation.$id, {
        [readTimeKey(conversation, userId)]: deps.now().toISOString(),
      });
      await refreshHasUnread(store, conversation.listingId);
      return done(conversation.$id);
    }
    case "makeOffer":
      return makeOffer(deps, action, userId);
    case "changeOffer":
      return changeOffer(deps, action, userId);
    case "answerOffer":
      return answerOffer(deps, action, userId);
    case "withdrawOffer":
      return withdrawOffer(deps, action, userId);
    case "cancelDeal":
      return cancelDeal(deps, action, userId);
    case "completeListing":
      return completeListing(deps, action, userId);
    case "reopenListing":
      return reopenListing(deps, action.listingId, userId);
    case "setBggUsername":
      return setBggUsername(deps, action.username, userId);
    case "refreshBggCollection":
      return refreshBggCollection(deps, userId);
    case "listBggTrades":
      return listBggTrades(deps, userId);
    case "deleteShop": {
      // Non-admins get 404, not 403, like the legacy requireAdmin.
      if (!(await store.isAdmin(userId))) return fail("not_found", "Not found");
      if (!(await store.getShop(action.shopId))) return fail("not_found", "Shop not found");
      await store.clearPreferredShop(action.shopId);
      await store.deleteShop(action.shopId);
      return done(action.shopId);
    }
  }
}
