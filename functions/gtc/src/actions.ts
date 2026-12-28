import {
  ALLOWED_IMAGE_TYPES,
  MAX_LISTING_IMAGES,
  conversationPairKey,
  profilePictureFileId,
  profilePictureRef,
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
  NEVER_READ,
  done,
  fail,
  loadOwnConversation,
  ownListing,
  readTimeKey,
  type Deps,
  type Failure,
} from "./common.ts";
import {
  BUSY,
  answerOffer,
  cancelDeal,
  changeOffer,
  closeThreads,
  completeListing,
  makeOffer,
  priceChangeWrites,
  reopenListing,
  save,
  withdrawOffer,
} from "./offers.ts";
import {
  ConflictError,
  MAX_WRITES,
  type Data,
  type FileInfo,
  type Store,
  type Write,
} from "./store.ts";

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

type Thread = { conversation: Conversation; isNew: boolean };

/**
 * The message and what it changes on its conversation, saved together so a thread's preview never
 * disagrees with its messages. Sending also marks the conversation read for the sender.
 */
function messageWrites(
  deps: Deps,
  { conversation, isNew }: Thread,
  messageId: string,
  userId: string,
  text: string,
): Write[] {
  const now = deps.now().toISOString();
  const readers = [conversation.senderId, conversation.recipientId];
  const changes = {
    lastMessageText: text.slice(0, LAST_MESSAGE_PREVIEW_LENGTH),
    lastMessageAt: now,
    lastSenderId: userId,
    [readTimeKey(conversation, userId)]: now,
  };
  const { $id, $createdAt: _created, $updatedAt: _updated, ...data } = conversation;
  return [
    {
      create: "messages",
      id: messageId,
      data: { conversationId: $id, senderId: userId, text, kind: "text" },
      readers,
    },
    isNew
      ? { create: "conversations", id: $id, data: { ...data, ...changes }, readers }
      : { update: "conversations", id: $id, data: changes },
  ];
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
  const input = action.listing;
  let game: Game | null = null;
  let gameChanged = false;
  let otherThreads: Write[][] = [];
  const { result } = await save(deps, async () => {
    const listing = await ownListing(store, action.listingId, userId);
    if (!listing) return fail("not_found", "Listing not found");
    const shopError = await checkShop(store, input.preferredShopId);
    if (shopError) return shopError;

    // Omitted fields keep their value. An emptied description or shop arrives as null and clears it.
    const data: Partial<Data<Listing>> = {};
    if (input.description !== undefined) data.description = input.description;
    if (input.condition !== undefined) data.condition = input.condition;
    if (input.price !== undefined) data.price = input.price;
    if (input.preferredShopId !== undefined) data.preferredShopId = input.preferredShopId;

    // The edit form sends every field, so only a different value counts as a change.
    const priceChanged = input.price !== undefined && input.price !== listing.price;
    const conditionChanged = input.condition !== undefined && input.condition !== listing.condition;
    gameChanged = input.gameId !== undefined && input.gameId !== listing.gameId;
    if (listing.status === "pending" && (priceChanged || conditionChanged || gameChanged)) {
      return fail(
        "conflict",
        "The price, condition and game can't change while a deal is pending.",
      );
    }
    if (gameChanged) {
      if (await hasHadOffer(store, listing.$id)) {
        return fail("conflict", "This listing has had an offer, so its game can't change.");
      }
      game ??= await loadSyncedGame(deps, input.gameId!);
      if (!game) return fail("invalid_request", "Game not found");
      Object.assign(data, gameCopy(game));
    }
    if (Object.keys(data).length === 0) return done(listing.$id);

    // Running offers keep their amount; their threads record the old and new price.
    const threads =
      priceChanged && listing.status === "open"
        ? await priceChangeWrites(deps, listing, input.price!)
        : [];
    const perCommit = Math.floor((MAX_WRITES - 1) / 2);
    otherThreads = threads.slice(perCommit);
    return {
      id: listing.$id,
      writes: [
        { update: "listings", id: listing.$id, data },
        ...threads.slice(0, perCommit).flat(),
      ],
    };
  });
  if (!result.ok) return result;
  // The price is already saved, so a thread that can't record it doesn't fail the edit.
  for (const writes of otherThreads) {
    try {
      await store.commit(writes);
    } catch (error) {
      deps.logError(`Unable to record a price change on ${action.listingId}: ${String(error)}`);
    }
  }
  if (gameChanged) await store.refreshFilterOptions();
  return result;
}

async function hasHadOffer(store: Store, listingId: string): Promise<boolean> {
  const conversations = await store.listListingConversations(listingId);
  if (conversations.length === 0) return false;
  return (await store.listOfferMessages(conversations.map(({ $id }) => $id))).length > 0;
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
  if (listing.status === "pending") {
    return fail("conflict", "Cancel the accepted deal before deleting this listing.");
  }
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
  if (!(await closeThreads(deps, listing))) return BUSY;
  await deleteImages(deps, listing.$id);
  await store.deleteListing(listing.$id);
  // Again, for a photo added meanwhile. One added after this finds the listing gone.
  await deleteImages(deps, listing.$id);
  await store.refreshFilterOptions();
  return done(listing.$id);
}

async function deleteImages(deps: Deps, listingId: string) {
  const images = await deps.store.listListingImages(listingId);
  if (images.length === 0) return;
  await deps.store.deleteListingImages(listingId);
  for (const image of images) await tryDeleteFile(deps, image.fileId);
}

/**
 * Whether this member uploaded the file and it isn't in use yet. Appwrite lets people grant rights
 * only to themselves, and this Function takes this one away once it uses the file.
 */
const isUploader = (file: FileInfo, userId: string) =>
  file.$permissions.includes(`delete("user:${userId}")`);

/** A file left behind is logged; it never fails the action. */
async function tryDeleteFile({ store, logError }: Deps, fileId: string) {
  try {
    await store.deleteFile(fileId);
  } catch (error) {
    logError(`Unable to delete file ${fileId}: ${String(error)}`);
  }
}

/** A slot that stays taken is logged; it never fails the action. */
async function tryReleaseSlot({ store, logError }: Deps, listingId: string) {
  try {
    await store.releaseImageSlot(listingId);
  } catch (error) {
    logError(`Unable to free an image slot on ${listingId}: ${String(error)}`);
  }
}

/**
 * Makes the oldest image the cover. It checks again after each write, so when several requests
 * change the images at once, the last one to write leaves the right cover. False when the listing
 * is gone.
 */
async function syncCover(store: Store, listingId: string): Promise<boolean> {
  for (let check = 0; check < 5; check++) {
    const [first] = await store.listListingImages(listingId);
    const listing = await store.getListing(listingId);
    if (!listing) return false;
    const coverImageId = first?.fileId ?? null;
    if (listing.coverImageId === coverImageId) return true;
    await store.updateListing(listingId, { coverImageId });
  }
  return true;
}

/** For when the photo itself is already settled: a wrong cover is logged. */
async function trySyncCover({ store, logError }: Deps, listingId: string) {
  try {
    await syncCover(store, listingId);
  } catch (error) {
    logError(`Unable to update the cover of ${listingId}: ${String(error)}`);
  }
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
    await tryDeleteFile(deps, fileId);
    return failure;
  };
  if (!listing) return discard(fail("not_found", "Listing not found"));
  if (!(ALLOWED_IMAGE_TYPES as readonly string[]).includes(file.mimeType)) {
    return discard(fail("invalid_request", "Images must be webp, png, or jpg."));
  }
  try {
    if (!(await store.reserveImageSlot(listing.$id, MAX_LISTING_IMAGES))) {
      return discard(fail("conflict", `You can upload up to ${MAX_LISTING_IMAGES} images.`));
    }
  } catch (error) {
    deps.logError(`Unable to reserve an image slot on ${listing.$id}: ${String(error)}`);
    return discard(fail("internal", "Unable to save image"));
  }
  // Chosen here, so a row whose creation answered with an error can still be removed.
  const imageId = deps.newId();
  const undo = async (failure: Failure) => {
    try {
      await store.deleteListingImage(imageId);
    } catch (error) {
      // The photo is still on the listing, so it keeps its file and its slot.
      deps.logError(`Unable to undo image ${imageId}: ${String(error)}`);
      return failure;
    }
    await trySyncCover(deps, listing.$id);
    await tryReleaseSlot(deps, listing.$id);
    return discard(failure);
  };
  try {
    await store.lockFile(fileId);
    await store.createListingImage(imageId, {
      listingId: listing.$id,
      ownerId: userId,
      fileId,
      width: null,
      height: null,
      mimeType: file.mimeType,
    });
    if (!(await syncCover(store, listing.$id))) {
      return await undo(fail("not_found", "Listing not found"));
    }
    return done(imageId, true);
  } catch (error) {
    deps.logError(`Unable to save image ${fileId}: ${String(error)}`);
    return undo(fail("internal", "Unable to save image"));
  }
}

async function removeListingImage(
  deps: Deps,
  { listingId, imageId }: { listingId: string; imageId: string },
  userId: string,
): Promise<GtcActionResult> {
  const { store } = deps;
  const listing = await ownListing(store, listingId, userId);
  if (!listing) return fail("not_found", "Listing not found");
  const images = await store.listListingImages(listing.$id);
  const image = images.find(({ $id }) => $id === imageId);
  if (!image) return fail("not_found", "This photo was already removed.");

  // The next cover goes first: if a later step fails, the cover still points to a photo that exists.
  if (listing.coverImageId === image.fileId) {
    const next = images.find(({ $id }) => $id !== imageId);
    await store.updateListing(listing.$id, { coverImageId: next?.fileId ?? null });
  }
  let removed: boolean;
  try {
    removed = await store.deleteListingImage(imageId);
  } finally {
    // Puts the cover back if the photo stayed, and settles photos added or removed meanwhile.
    await trySyncCover(deps, listing.$id);
  }
  if (removed) {
    await tryReleaseSlot(deps, listing.$id);
    await tryDeleteFile(deps, image.fileId);
  }
  return done(imageId);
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

  const pairKey = conversationPairKey(userId, recipientId, listingId);
  const messageId = deps.newId();
  const newId = deps.newId();
  const { result } = await save(deps, async () => {
    const listing = listingId ? await store.getListing(listingId) : null;
    if (listingId && (!listing || listing.userId !== recipientId)) {
      return fail("invalid_request", "listing does not belong to the recipient");
    }
    // Someone may have created it at the same time: a refused save then appends to theirs.
    let conversation = await store.findConversationByPairKey(pairKey);
    const isNew = !conversation;
    if (!conversation) {
      // Threads that already exist stay open, so people can sort out a problem.
      if (listing?.status === "complete") {
        return fail("conflict", "This game was already traded.");
      }
      if (listing && (await store.getDeal(listing.$id))?.kind === "deleted") {
        return fail("conflict", "The seller is deleting this listing.");
      }
      const now = deps.now().toISOString();
      conversation = {
        $id: newId,
        $createdAt: now,
        $updatedAt: now,
        participantIds: [userId, recipientId],
        senderId: userId,
        recipientId,
        listingId,
        listingGameName: listing?.gameName ?? null,
        pairKey,
        lastMessageText: null,
        lastMessageAt: null,
        lastSenderId: null,
        senderLastReadAt: now,
        recipientLastReadAt: NEVER_READ,
      };
    }
    return {
      id: conversation.$id,
      created: isNew,
      writes: messageWrites(deps, { conversation, isNew }, messageId, userId, text),
    };
  });
  return result;
}

async function sendMessage(
  deps: Deps,
  action: Extract<ParsedGtcAction, { action: "sendMessage" }>,
  userId: string,
): Promise<GtcActionResult> {
  const messageId = deps.newId();
  const { result } = await save(deps, async () => {
    const conversation = await loadOwnConversation(deps.store, action.conversationId, userId);
    if ("ok" in conversation) return conversation;
    const thread = { conversation, isNew: false };
    return {
      id: conversation.$id,
      writes: messageWrites(deps, thread, messageId, userId, action.text),
    };
  });
  return result;
}

async function ensureProfile({ store }: Deps, userId: string): Promise<GtcActionResult> {
  const user = await store.getUser(userId);
  if (!user) return fail("unauthorized", "Sign in first.");
  const existing = await store.getProfile(userId);
  const name = user.name || existing?.name || null;
  // Only the name, so this can't put back a picture that is being changed at the same time.
  if (!existing) await store.createProfile(userId, { name, avatarUrl: null });
  else if (existing.name !== name) await store.updateProfileName(userId, name);
  return done(userId, !existing);
}

// ---------------------------------------------------------------- profile pictures

/** A picture left behind is logged; it never fails the action. */
async function tryDeletePicture({ store, logError }: Deps, fileId: string) {
  try {
    await store.deletePicture(fileId);
  } catch (error) {
    logError(`Unable to delete picture ${fileId}: ${String(error)}`);
  }
}

/** Deletes the file behind a replaced `avatarUrl`, if it is an upload of this member's. */
async function deleteOldPicture(deps: Deps, avatarUrl: string | null, userId: string) {
  const fileId = profilePictureFileId(avatarUrl);
  if (!fileId) return;
  try {
    const file = await deps.store.getPicture(fileId);
    if (!file) return;
    if (file.$permissions.includes(`read("user:${userId}")`)) {
      await deps.store.deletePicture(fileId);
    } else {
      deps.logError(`Picture ${fileId} was not deleted: it isn't ${userId}'s`);
    }
  } catch (error) {
    deps.logError(`Unable to delete picture ${fileId}: ${String(error)}`);
  }
}

/**
 * Points the profile at an uploaded picture, or at none. The old file is deleted only after the
 * profile has let go of it, so a profile never points at a deleted file.
 */
async function setProfilePicture(
  deps: Deps,
  fileId: string | null,
  userId: string,
): Promise<GtcActionResult> {
  const { store } = deps;
  const discard = async (failure: Failure) => {
    if (fileId) await tryDeletePicture(deps, fileId);
    return failure;
  };
  if (fileId) {
    const file = await store.getPicture(fileId);
    // Any other file is left alone.
    if (!file || !isUploader(file, userId)) {
      return fail("not_found", "We couldn't find the picture you uploaded.");
    }
    if (!(ALLOWED_IMAGE_TYPES as readonly string[]).includes(file.mimeType)) {
      return discard(fail("invalid_request", "Pictures must be JPG, PNG or WebP."));
    }
  }

  const next = fileId && profilePictureRef(fileId);
  let previous: string | null = null;
  try {
    const ensured = await ensureProfile(deps, userId);
    if (!ensured.ok) return await discard(ensured);
    if (fileId) await store.claimPicture(fileId, userId);
    // Another tab may be changing it too. Each request deletes only the picture it replaced.
    for (let attempt = 0; attempt < 5; attempt++) {
      previous = (await store.getProfile(userId))?.avatarUrl ?? null;
      if (previous === next) return done(userId);
      if (await store.replaceAvatarUrl(userId, previous, next)) {
        await deleteOldPicture(deps, previous, userId);
        return done(userId);
      }
    }
    return await discard(fail("conflict", "It was also changed somewhere else. Try again."));
  } catch (error) {
    deps.logError(`Unable to set the picture of ${userId}: ${String(error)}`);
  }

  // The change may have been saved even though the answer was an error.
  const failure = fail("internal", "Something went wrong. Try again.");
  let current: string | null;
  try {
    current = (await store.getProfile(userId))?.avatarUrl ?? null;
  } catch (error) {
    // The profile may be using the new file, so it stays.
    deps.logError(`Unable to check the picture of ${userId} (${next}): ${String(error)}`);
    return failure;
  }
  if (current !== next) return discard(failure);
  if (previous !== next) await deleteOldPicture(deps, previous, userId);
  return done(userId);
}

// ---------------------------------------------------------------- BoardGameGeek collection

/** Collection counts are refetched at most this often, however often the profile is opened. */
export const BGG_REFRESH_INTERVAL_MS = 60 * 1000;
const NOT_LINKED = "Link your BoardGameGeek account first.";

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

const countsOf = (deps: Deps, items: CollectionItem[]) => ({
  ...summarize(items),
  syncedAt: deps.now().toISOString(),
});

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
  await deps.store.upsertBggAccount(userId, { username, ...countsOf(deps, items) });
  return done(userId);
}

async function refreshBggCollection(deps: Deps, userId: string): Promise<GtcActionResult> {
  const account = await deps.store.getBggAccount(userId);
  if (!account) return fail("not_found", NOT_LINKED);
  const syncedAt = account.syncedAt ? new Date(account.syncedAt).getTime() : 0;
  if (deps.now().getTime() - syncedAt < BGG_REFRESH_INTERVAL_MS) return done(userId);
  const items = await loadCollection(deps, account.username);
  if (!Array.isArray(items)) return items;
  // Not saved when they linked another account or unlinked meanwhile. That isn't a failure: there
  // is nothing left to refresh, and the app reloads the link after a success.
  await deps.store.updateBggCounts(userId, account.username, countsOf(deps, items));
  return done(userId);
}

async function listBggTrades(deps: Deps, userId: string): Promise<GtcActionResult> {
  const account = await deps.store.getBggAccount(userId);
  if (!account) return fail("not_found", NOT_LINKED);
  const items = await loadCollection(deps, account.username);
  if (!Array.isArray(items)) return items;
  if (!(await deps.store.updateBggCounts(userId, account.username, countsOf(deps, items)))) {
    // These are no longer the member's games, so don't offer them for listing.
    return (await deps.store.getBggAccount(userId))
      ? fail("conflict", "Your linked BoardGameGeek account changed. Try again to get its games.")
      : fail("not_found", NOT_LINKED);
  }
  const listed = await deps.store.listActiveListingIds(userId);
  const trades = tradeItems(items)
    .map((item) => ({
      gameId: item.gameId,
      name: item.name,
      year: item.year,
      imageUrl: item.imageUrl,
      comment: item.comment,
      alreadyListed: listed.has(item.gameId),
      listingId: listed.get(item.gameId) ?? null,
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
    case "setProfilePicture":
      return setProfilePicture(deps, action.fileId, userId);
    case "createListing":
      return createListing(deps, action.listing, userId);
    case "updateListing":
      return updateListing(deps, action, userId);
    case "deleteListing":
      return deleteListing(deps, action.listingId, userId);
    case "addListingImage":
      return addListingImage(deps, action, userId);
    case "removeListingImage":
      return removeListingImage(deps, action, userId);
    case "startConversation":
      return startConversation(deps, action, userId);
    case "sendMessage":
      return sendMessage(deps, action, userId);
    case "markRead": {
      const conversation = await loadOwnConversation(store, action.conversationId, userId);
      if ("ok" in conversation) return conversation;
      await store.updateConversation(conversation.$id, {
        [readTimeKey(conversation, userId)]: deps.now().toISOString(),
      });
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
