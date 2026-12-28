import {
  AppwriteException,
  Channel,
  ExecutionMethod,
  ID,
  ImageFormat,
  ImageGravity,
  Permission,
  Query,
  Role,
} from "appwrite";
import {
  FILTER_OPTIONS_ROW_ID,
  GAME_SEARCH_DEFAULT_LIMIT,
  GTC_ADMIN_TEAM_ID,
  GTC_BUCKETS,
  GTC_DATABASE_ID,
  GTC_FUNCTION_ID,
  GTC_RANKS_FUNCTION_ID,
  GTC_TABLES,
  rankImportSchema,
  type RankImport,
  type RankImportRequest,
  bggAccountSchema,
  conversationPairKey,
  conversationSchema,
  displayNameSchema,
  filterOptionsSchema,
  gameSearchResultSchema,
  gtcActionResultSchema,
  listingImageSchema,
  listingSchema,
  messageSchema,
  metaSchema,
  offerMessageId,
  profilePictureFileId,
  profileSchema,
  rankGameSearch,
  shopSchema,
  signInCodeSchema,
  type Conversation,
  type FilterOptions,
  type GameSearchResult,
  type GtcAction,
  type GtcActionResult,
  type Listing,
  type ListingFilters,
  type ListingImage,
  type Message,
  type Profile,
  type Shop,
  type ShopInput,
  type SignInCode,
  type BggAccount,
} from "@omnium/schemas";
import { appwrite } from "./client.ts";
import { stripPhotoMetadata } from "./photoMetadata.ts";

export { PhotoMetadataError } from "./photoMetadata.ts";

const databaseId = GTC_DATABASE_ID;
type Parser<T> = { parse: (value: unknown) => T };
const PAGE = 100;

// ---------------------------------------------------------------- auth

export type GtcUser = {
  id: string;
  email: string;
  name: string | null;
  avatarUrl: string | null;
  isAdmin: boolean;
};

let profileEnsured: Promise<unknown> | undefined;

/** Turns Appwrite's auth errors into messages a member can act on. */
function authError(error: unknown, invalid: string): unknown {
  if (!(error instanceof AppwriteException)) return error;
  if (error.type === "general_smtp_disabled") {
    return new Error("Email sign-in isn't available right now. Please try again later.");
  }
  if (error.code === 429) return new Error("Too many attempts. Wait a few minutes and try again.");
  if (error.code === 400 || error.code === 401) return new Error(invalid);
  return error;
}

/**
 * Emails a one-time sign-in code. Appwrite creates the account if the email is new; otherwise it
 * returns the existing account's id, so the returned `userId` is always the one to verify.
 */
export async function sendSignInCode(email: string): Promise<SignInCode> {
  try {
    const token = await appwrite().account.createEmailToken({
      userId: ID.unique(),
      email,
      phrase: true,
    });
    return signInCodeSchema.parse(token);
  } catch (error) {
    throw authError(error, "Enter a valid email address.");
  }
}

/** Exchanges the emailed code for a session. */
export async function verifySignInCode(userId: string, code: string): Promise<void> {
  try {
    await appwrite().account.createSession({ userId, secret: code });
  } catch (error) {
    throw authError(error, "That code is incorrect or has expired.");
  }
  profileEnsured = undefined;
}

/**
 * Sets the signed-in member's display name and copies it onto their public profile. Throws an
 * error with a message to show if either step fails; saving again repeats both.
 */
export async function setDisplayName(name: string): Promise<void> {
  let result: GtcActionResult;
  try {
    await appwrite().account.updateName({ name: displayNameSchema.parse(name) });
    // If the copy fails, the next `getCurrentUser` tries it again.
    profileEnsured = undefined;
    result = await runGtcAction({ action: "ensureProfile" });
  } catch (cause) {
    const code = cause instanceof AppwriteException ? cause.code : 0;
    const message =
      code === 401
        ? "You're signed out. Sign in again to change your name."
        : code === 429
          ? "Too many attempts. Wait a few minutes and try again."
          : "Your name didn't save. Check your connection and try again.";
    throw new Error(message, { cause });
  }
  if (!result.ok) throw new Error(`Your name didn't save. ${result.message}`);
  profileEnsured = Promise.resolve();
}

export async function signOut(): Promise<void> {
  await appwrite().account.deleteSession({ sessionId: "current" });
  profileEnsured = undefined;
}

export async function isAdmin(): Promise<boolean> {
  const { teams } = await appwrite().teams.list({
    queries: [Query.equal("$id", [GTC_ADMIN_TEAM_ID])],
  });
  return teams.some((team) => team.$id === GTC_ADMIN_TEAM_ID);
}

/** A message to show when a profile picture couldn't be sent or removed. */
function pictureErrorMessage(error: unknown, removing: boolean): string {
  const { code, type } =
    error instanceof AppwriteException ? error : { code: undefined, type: undefined };
  if (code === 401) return "You're signed out. Sign in again to change your picture.";
  if (code === 429) return "Too many attempts. Wait a few minutes and try again.";
  if (type === "storage_invalid_file_size") return "That picture is too large. Try a smaller one.";
  if (type === "storage_file_type_unsupported") return "Pictures must be JPG, PNG or WebP.";
  return `Your picture ${removing ? "wasn't removed" : "didn't upload"}. Check your connection and try again.`;
}

/**
 * Replaces the signed-in member's profile picture, or removes it when `file` is null. Throws an
 * error with a message to show if that fails; the upload is then deleted. `onProgress` only runs
 * for files large enough to be sent in parts.
 */
export async function setProfilePicture(
  file: File | null,
  userId: string,
  onProgress?: (progress: UploadProgress) => void,
): Promise<void> {
  const bucketId = GTC_BUCKETS.profilePictures;
  const fileId = file && ID.unique();
  const cleaned = file && (await stripPhotoMetadata(file));
  // Refused once the picture is in use, so this can't break one that was saved after all.
  const discard = async () => {
    if (fileId)
      await appwrite()
        .storage.deleteFile({ bucketId, fileId })
        .catch(() => {});
  };
  let result: GtcActionResult;
  try {
    if (fileId && cleaned) await uploadOwnImage(bucketId, fileId, cleaned, userId, onProgress);
    result = await runGtcAction({ action: "setProfilePicture", fileId });
  } catch (cause) {
    await discard();
    throw new Error(pictureErrorMessage(cause, !file), { cause });
  }
  if (!result.ok) {
    await discard();
    throw new Error(`Your picture ${file ? "didn't save" : "wasn't removed"}. ${result.message}`);
  }
}

/** The signed-in user, or null for visitors. Creates their public profile on first sight. */
export async function getCurrentUser(): Promise<GtcUser | null> {
  let user;
  try {
    user = await appwrite().account.get();
  } catch (error) {
    if (error instanceof AppwriteException && error.code === 401) return null;
    throw error;
  }
  profileEnsured ??= runGtcAction({ action: "ensureProfile" });
  await profileEnsured;
  const [profile, admin] = await Promise.all([getProfile(user.$id), isAdmin().catch(() => false)]);
  return {
    id: user.$id,
    email: user.email,
    name: profile?.name ?? (user.name || null),
    avatarUrl: profile?.avatarUrl ?? null,
    isAdmin: admin,
  };
}

// ---------------------------------------------------------------- function calls

/** Sends one action to the `gtc` Function, which owns every listing, image and message write. */
export async function runGtcAction(action: GtcAction): Promise<GtcActionResult> {
  const execution = await appwrite().functions.createExecution({
    functionId: GTC_FUNCTION_ID,
    body: JSON.stringify(action),
    async: false,
    method: ExecutionMethod.POST,
  });
  const parsed = gtcActionResultSchema.safeParse(safeJson(execution.responseBody));
  return parsed.success
    ? parsed.data
    : { ok: false, error: "internal", message: "The server did not answer. Try again." };
}

function safeJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

/**
 * Uploads one photo without its location and other hidden metadata, or throws a
 * `PhotoMetadataError` and uploads nothing. Listing photos are public, so every upload has to go
 * through here. The caller then attaches the file with `addListingImage`.
 */
export async function uploadListingImage(file: File, userId: string): Promise<string> {
  const cleaned = await stripPhotoMetadata(file);
  return uploadOwnImage(GTC_BUCKETS.listingImages, ID.unique(), cleaned, userId);
}

/** Uploads a file only the caller can delete, which is how the Function knows whose it is. */
async function uploadOwnImage(
  bucketId: string,
  fileId: string,
  cleaned: File,
  userId: string,
  onProgress?: (progress: UploadProgress) => void,
): Promise<string> {
  const created = await appwrite().storage.createFile({
    bucketId,
    fileId,
    file: cleaned,
    permissions: [Permission.read(Role.user(userId)), Permission.delete(Role.user(userId))],
    onProgress: reportBytes(cleaned, onProgress),
  });
  return created.$id;
}

/** Deletes a file the caller uploaded. Refused once the `gtc` Function has attached it. */
export async function deleteUploadedImage(fileId: string): Promise<void> {
  await appwrite().storage.deleteFile({ bucketId: GTC_BUCKETS.listingImages, fileId });
}

// ---------------------------------------------------------------- reads

async function getRow<T>(tableId: string, rowId: string, schema: Parser<T>): Promise<T | null> {
  try {
    return schema.parse(await appwrite().tables.getRow({ databaseId, tableId, rowId }));
  } catch (error) {
    if (error instanceof AppwriteException && error.code === 404) return null;
    throw error;
  }
}

async function listRows<T>(tableId: string, queries: string[], schema: Parser<T>): Promise<T[]> {
  const { rows } = await appwrite().tables.listRows({ databaseId, tableId, queries });
  return rows.map((row) => schema.parse(row));
}

/** Rows with these ids, in no particular order. Missing ones are left out. */
async function listRowsById<T>(tableId: string, ids: string[], schema: Parser<T>): Promise<T[]> {
  const unique = [...new Set(ids)];
  const pages: Promise<T[]>[] = [];
  for (let start = 0; start < unique.length; start += PAGE) {
    const page = unique.slice(start, start + PAGE);
    pages.push(listRows(tableId, [Query.equal("$id", page), Query.limit(page.length)], schema));
  }
  return (await Promise.all(pages)).flat();
}

async function listAllRows<T>(tableId: string, queries: string[], schema: Parser<T>): Promise<T[]> {
  const result: T[] = [];
  let cursor: string | undefined;
  for (;;) {
    const page = [...queries, Query.limit(PAGE), ...(cursor ? [Query.cursorAfter(cursor)] : [])];
    const { rows } = await appwrite().tables.listRows({ databaseId, tableId, queries: page });
    result.push(...rows.map((row) => schema.parse(row)));
    if (rows.length < PAGE) return result;
    cursor = rows[rows.length - 1]!.$id;
  }
}

/** Profiles as the app uses them: `avatarUrl` is an address the browser can load. */
const shownProfileSchema: Parser<Profile> = {
  parse: (row) => {
    const profile = profileSchema.parse(row);
    const fileId = profilePictureFileId(profile.avatarUrl);
    return fileId ? { ...profile, avatarUrl: profilePictureUrl(fileId) } : profile;
  },
};

export const getProfile = (userId: string): Promise<Profile | null> =>
  getRow(GTC_TABLES.profiles, userId, shownProfileSchema);

/**
 * The member's linked BoardGameGeek account with its last synced counts, or null when none is
 * linked. Rows are readable only by their member, so this is only useful for the signed-in user.
 */
export const getBggAccount = (userId: string): Promise<BggAccount | null> =>
  getRow(GTC_TABLES.bggAccounts, userId, bggAccountSchema);

export async function getProfiles(userIds: string[]): Promise<Map<string, Profile>> {
  const unique = [...new Set(userIds)];
  if (unique.length === 0) return new Map();
  const rows = await listRows(
    GTC_TABLES.profiles,
    [Query.equal("$id", unique), Query.limit(unique.length)],
    shownProfileSchema,
  );
  return new Map(rows.map((row) => [row.$id, row]));
}

/** Game search: substring match ranked like the legacy SQL (exact, prefix, then by name). */
export async function searchGames(
  query: string,
  limit = GAME_SEARCH_DEFAULT_LIMIT,
): Promise<GameSearchResult[]> {
  const q = query.trim();
  if (!q) return [];
  const select = Query.select(Object.keys(gameSearchResultSchema.shape));
  // The prefix query is indexed and guarantees exact/prefix hits survive the limit.
  const [prefix, anywhere] = await Promise.all([
    listRows(
      GTC_TABLES.games,
      [select, Query.startsWith("name", q), Query.limit(100)],
      gameSearchResultSchema,
    ),
    listRows(
      GTC_TABLES.games,
      [select, Query.contains("name", q), Query.limit(100)],
      gameSearchResultSchema,
    ),
  ]);
  const byId = new Map([...prefix, ...anywhere].map((game) => [game.$id, game]));
  return rankGameSearch([...byId.values()], q, limit);
}

/** Order queries per sort: at most two, so filters keep room under Appwrite's query limit. */
function sortQueries(sort: ListingFilters["sort"]): string[] {
  const newest = Query.orderDesc("$createdAt");
  switch (sort) {
    case "price_asc":
      return [Query.orderAsc("price"), newest];
    case "price_desc":
      return [Query.orderDesc("price"), newest];
    case "rating":
      return [Query.orderDesc("rating"), newest];
    default:
      return [newest];
  }
}

/** Catalog query. Filters run against the game fields copied onto each listing. */
export function listingQueries(filters: ListingFilters): string[] {
  const queries = sortQueries(filters.sort);
  if (filters.userId) queries.push(Query.equal("userId", [filters.userId]));
  if (filters.status) queries.push(Query.equal("status", [filters.status]));
  if (filters.available) queries.push(Query.equal("status", ["open", "pending"]));
  if (filters.preferredShopId)
    queries.push(Query.equal("preferredShopId", [filters.preferredShopId]));
  if (filters.q) {
    queries.push(
      Query.or([Query.contains("gameName", filters.q), Query.contains("description", filters.q)]),
    );
  }
  if (filters.conditions?.length) queries.push(Query.equal("condition", filters.conditions));
  if (filters.priceMin !== undefined)
    queries.push(Query.greaterThanEqual("price", filters.priceMin));
  if (filters.priceMax !== undefined) queries.push(Query.lessThanEqual("price", filters.priceMax));
  if (filters.yearMin !== undefined)
    queries.push(Query.greaterThanEqual("gameYear", filters.yearMin));
  if (filters.yearMax !== undefined) queries.push(Query.lessThanEqual("gameYear", filters.yearMax));
  if (filters.players !== undefined) {
    queries.push(Query.lessThanEqual("minPlayers", filters.players));
    queries.push(Query.greaterThanEqual("maxPlayers", filters.players));
  }
  if (filters.maxPlayersAtLeast !== undefined)
    queries.push(Query.greaterThanEqual("maxPlayers", filters.maxPlayersAtLeast));
  if (filters.playtime !== undefined) {
    queries.push(Query.lessThanEqual("minPlaytime", filters.playtime));
    queries.push(Query.greaterThanEqual("maxPlaytime", filters.playtime));
  }
  if (filters.minPlaytimeAtMost !== undefined)
    queries.push(Query.lessThanEqual("minPlaytime", filters.minPlaytimeAtMost));
  if (filters.maxPlaytimeAtMost !== undefined)
    queries.push(Query.lessThanEqual("maxPlaytime", filters.maxPlaytimeAtMost));
  if (filters.maxPlaytimeAtLeast !== undefined)
    queries.push(Query.greaterThanEqual("maxPlaytime", filters.maxPlaytimeAtLeast));
  if (filters.categoryIds?.length) queries.push(Query.contains("categoryIds", filters.categoryIds));
  if (filters.mechanicIds?.length) queries.push(Query.contains("mechanicIds", filters.mechanicIds));
  if (filters.weightMin !== undefined)
    queries.push(Query.greaterThanEqual("weight", filters.weightMin));
  if (filters.weightMax !== undefined)
    queries.push(Query.lessThanEqual("weight", filters.weightMax));
  if (filters.weightAbove !== undefined)
    queries.push(Query.greaterThan("weight", filters.weightAbove));
  if (filters.weightBelow !== undefined)
    queries.push(Query.lessThan("weight", filters.weightBelow));
  if (filters.minRating !== undefined) {
    const column = filters.ratingType === "adjusted" ? "adjustedRating" : "rating";
    queries.push(Query.greaterThanEqual(column, filters.minRating));
  }
  return queries;
}

export async function listListings(filters: ListingFilters): Promise<Listing[]> {
  const rows = await listAllRows(GTC_TABLES.listings, listingQueries(filters), listingSchema);
  const ordered = filters.sort === "rating" ? unratedLast(rows) : rows;
  return ordered;
}

/**
 * Moves listings without a usable rating (null or non-finite) after the rated ones, keeping the
 * order within each group. Where the database puts NULLs under `orderDesc` is not relied on.
 */
export function unratedLast<T extends { rating: number | null }>(rows: T[]): T[] {
  const rated = (row: T) => row.rating !== null && Number.isFinite(row.rating);
  return [...rows.filter(rated), ...rows.filter((row) => !rated(row))];
}

export type ListingDetail = Listing & {
  images: ListingImage[];
  seller: Profile | null;
  preferredShop: Shop | null;
};

export async function getListingDetail(listingId: string): Promise<ListingDetail | null> {
  const listing = await getRow(GTC_TABLES.listings, listingId, listingSchema);
  if (!listing) return null;
  const [images, seller, preferredShop] = await Promise.all([
    listRows(
      GTC_TABLES.listingImages,
      // The same order as the Function, which makes the first one the cover.
      [
        Query.equal("listingId", [listingId]),
        Query.orderAsc("$createdAt"),
        Query.orderAsc("$id"),
        Query.limit(10),
      ],
      listingImageSchema,
    ),
    getProfile(listing.userId),
    listing.preferredShopId ? getRow(GTC_TABLES.shops, listing.preferredShopId, shopSchema) : null,
  ]);
  return { ...listing, images, seller, preferredShop };
}

export type HeroListing = Listing & { seller: Profile | null; preferredShop: Shop | null };

/** The newest open listings with their sellers and shops, for the landing page. */
export async function listHeroListings(limit = 6): Promise<HeroListing[]> {
  const listings = await listRows(
    GTC_TABLES.listings,
    [Query.equal("status", ["open"]), Query.orderDesc("$createdAt"), Query.limit(limit)],
    listingSchema,
  );
  if (listings.length === 0) return [];
  const shopIds = [
    ...new Set(listings.flatMap((l) => (l.preferredShopId ? [l.preferredShopId] : []))),
  ];
  const [profiles, shops] = await Promise.all([
    getProfiles(listings.map((l) => l.userId)),
    shopIds.length
      ? listRows(
          GTC_TABLES.shops,
          [Query.equal("$id", shopIds), Query.limit(shopIds.length)],
          shopSchema,
        )
      : [],
  ]);
  const shopById = new Map(shops.map((shop) => [shop.$id, shop]));
  return listings.map((listing) => ({
    ...listing,
    seller: profiles.get(listing.userId) ?? null,
    preferredShop: listing.preferredShopId ? (shopById.get(listing.preferredShopId) ?? null) : null,
  }));
}

export async function getFilterOptions(): Promise<FilterOptions> {
  const row = await getRow(GTC_TABLES.meta, FILTER_OPTIONS_ROW_ID, metaSchema);
  if (!row) return { categories: [], mechanics: [] };
  const parsed = filterOptionsSchema.safeParse(safeJson(row.data));
  return parsed.success ? parsed.data : { categories: [], mechanics: [] };
}

export async function listShops(): Promise<Shop[]> {
  const shops = await listAllRows(GTC_TABLES.shops, [], shopSchema);
  return shops.sort((a, b) => a.city.localeCompare(b.city) || a.name.localeCompare(b.name));
}

// ---------------------------------------------------------------- shops (admins write directly)

export async function createShop(input: ShopInput): Promise<Shop> {
  return shopSchema.parse(
    await appwrite().tables.createRow({
      databaseId,
      tableId: GTC_TABLES.shops,
      rowId: ID.unique(),
      data: input,
    }),
  );
}

/** Replaces every field, like the legacy PATCH. */
export async function updateShop(shopId: string, input: ShopInput): Promise<Shop> {
  return shopSchema.parse(
    await appwrite().tables.updateRow({
      databaseId,
      tableId: GTC_TABLES.shops,
      rowId: shopId,
      data: input,
    }),
  );
}

// ---------------------------------------------------------------- rank imports (admins)

export type UploadProgress = { loaded: number; total: number };

/** Adapts `onProgress` to the SDK, which counts whole parts and can pass the end of the file. */
const reportBytes = (file: File, onProgress?: (progress: UploadProgress) => void) =>
  onProgress &&
  (({ sizeUploaded }: { sizeUploaded: number }) =>
    onProgress({ loaded: Math.min(sizeUploaded, file.size), total: file.size }));

/** Uploads a ranks CSV (chunked for large files) and returns the file id. */
export async function uploadRanksCsv(
  file: File,
  onProgress?: (progress: UploadProgress) => void,
): Promise<string> {
  const created = await appwrite().storage.createFile({
    bucketId: GTC_BUCKETS.ranksUploads,
    fileId: ID.unique(),
    file,
    onProgress: reportBytes(file, onProgress),
  });
  return created.$id;
}

/** Deletes an uploaded ranks CSV, e.g. when its import could not be started. */
export async function deleteRanksCsv(fileId: string): Promise<void> {
  await appwrite().storage.deleteFile({ bucketId: GTC_BUCKETS.ranksUploads, fileId });
}

/** Starts the import asynchronously. Track it with `getRankImport(fileId)`. */
export async function startRankImport(fileId: string): Promise<void> {
  await appwrite().functions.createExecution({
    functionId: GTC_RANKS_FUNCTION_ID,
    body: JSON.stringify({ fileId } satisfies RankImportRequest),
    async: true,
    method: ExecutionMethod.POST,
  });
}

export const listRankImports = (limit = 20): Promise<RankImport[]> =>
  listRows(
    GTC_TABLES.rankImports,
    [Query.orderDesc("$createdAt"), Query.limit(limit)],
    rankImportSchema,
  );

export const getRankImport = (id: string): Promise<RankImport | null> =>
  getRow(GTC_TABLES.rankImports, id, rankImportSchema);

// ---------------------------------------------------------------- conversations

export type ConversationItem = Conversation & { otherUserId: string; otherUser: Profile | null };

const otherUserId = (conversation: Conversation, userId: string) =>
  conversation.senderId === userId ? conversation.recipientId : conversation.senderId;

/** Conversations matching `query` (row permissions hide everyone else's), newest activity first. */
async function queryConversations(userId: string, query: string): Promise<ConversationItem[]> {
  const conversations = await listAllRows(GTC_TABLES.conversations, [query], conversationSchema);
  const profiles = await getProfiles(conversations.map((c) => otherUserId(c, userId)));
  return conversations
    .map((conversation) => {
      const other = otherUserId(conversation, userId);
      return { ...conversation, otherUserId: other, otherUser: profiles.get(other) ?? null };
    })
    .sort((a, b) =>
      (b.lastMessageAt ?? b.$createdAt).localeCompare(a.lastMessageAt ?? a.$createdAt),
    );
}

/** All of the caller's conversations. */
export const listConversations = (userId: string): Promise<ConversationItem[]> =>
  queryConversations(userId, Query.contains("participantIds", [userId]));

export type ListingThread = ConversationItem & {
  /** The amount a live offer replaced; null when it is the first one, or no longer live. */
  offerPreviousAmount: number | null;
  /** The message that recorded the offer's current version: when it got there, and who did it. */
  offerMessage: Message | null;
};

/** Adds each offer's newest message, which holds what the conversation has no copy of. */
async function withOfferMessages(threads: ConversationItem[]): Promise<ListingThread[]> {
  const offerIds = threads.flatMap((thread) =>
    thread.offerVersion != null ? [offerMessageId(thread.$id, thread.offerVersion)] : [],
  );
  const messages = await listRowsById(GTC_TABLES.messages, offerIds, messageSchema);
  const newest = new Map(messages.map((message) => [message.conversationId, message]));
  return threads.map((thread) => {
    const offerMessage = newest.get(thread.$id) ?? null;
    const previous = thread.offerState === "live" ? offerMessage?.offerPreviousAmount : null;
    return { ...thread, offerPreviousAmount: previous ?? null, offerMessage };
  });
}

/**
 * The caller's threads on a listing: a buyer gets at most their own, the seller one per buyer.
 * Row permissions do the filtering.
 */
export async function listListingThreads(
  listingId: string,
  userId: string,
): Promise<ListingThread[]> {
  return withOfferMessages(await queryConversations(userId, Query.equal("listingId", [listingId])));
}

export type InboxThread = ListingThread & {
  /** Null when there is none or it was deleted, undefined when the listings didn't load. */
  listing: Listing | null | undefined;
};

/** All of the caller's threads with their listings. Listings that don't load never hide them. */
export async function listInboxThreads(userId: string): Promise<InboxThread[]> {
  const conversations = await listConversations(userId);
  const listingIds = conversations.flatMap((c) => (c.listingId ? [c.listingId] : []));
  const [threads, listings] = await Promise.all([
    withOfferMessages(conversations),
    listRowsById(GTC_TABLES.listings, listingIds, listingSchema).catch(() => null),
  ]);
  const byId = new Map(listings?.map((listing) => [listing.$id, listing]));
  return threads.map((thread) => {
    if (!thread.listingId) return { ...thread, listing: null };
    return { ...thread, listing: listings ? (byId.get(thread.listingId) ?? null) : undefined };
  });
}

export type ThreadMessage = Message & { sender: Profile | null };
export type ConversationThread = { conversation: ConversationItem; messages: ThreadMessage[] };

export async function getConversationThread(
  conversationId: string,
  userId: string,
): Promise<ConversationThread | null> {
  const conversation = await getRow(GTC_TABLES.conversations, conversationId, conversationSchema);
  if (!conversation) return null;
  const messages = await listAllRows(
    GTC_TABLES.messages,
    [Query.equal("conversationId", [conversationId]), Query.orderAsc("$createdAt")],
    messageSchema,
  );
  const other = otherUserId(conversation, userId);
  const profiles = await getProfiles([conversation.senderId, conversation.recipientId]);
  return {
    conversation: { ...conversation, otherUserId: other, otherUser: profiles.get(other) ?? null },
    messages: messages.map((message) => ({
      ...message,
      sender: profiles.get(message.senderId) ?? null,
    })),
  };
}

/** The existing conversation between the caller and another user about a listing, if any. */
export async function findConversation(
  userId: string,
  otherId: string,
  listingId: string | null,
): Promise<Conversation | null> {
  const [row] = await listRows(
    GTC_TABLES.conversations,
    [Query.equal("pairKey", [conversationPairKey(userId, otherId, listingId)]), Query.limit(1)],
    conversationSchema,
  );
  return row ?? null;
}

/** Calls `onChange` whenever one of the caller's conversations or messages changes. */
export function subscribeToConversations(onChange: () => void): () => void {
  const tables = Channel.tablesdb(GTC_DATABASE_ID);
  return appwrite().client.subscribe(
    [tables.table(GTC_TABLES.conversations).row(), tables.table(GTC_TABLES.messages).row()],
    () => onChange(),
  );
}

/** Calls `onChange` when the listing changes, e.g. when it turns Pending or its price drops. */
export function subscribeToListing(listingId: string, onChange: () => void): () => void {
  const listings = Channel.tablesdb(GTC_DATABASE_ID).table(GTC_TABLES.listings);
  return appwrite().client.subscribe(listings.row(listingId), () => onChange());
}

// ---------------------------------------------------------------- storage URLs

/** A 200px webp thumbnail, generated by Appwrite (replaces stored thumbnail files). */
export const listingThumbUrl = (fileId: string): string =>
  appwrite().storage.getFilePreview({
    bucketId: GTC_BUCKETS.listingImages,
    fileId,
    width: 200,
    quality: 78,
    output: ImageFormat.Webp,
  });

/** A square cut from the middle, sharp at the largest size a profile shows it. */
const profilePictureUrl = (fileId: string): string =>
  appwrite().storage.getFilePreview({
    bucketId: GTC_BUCKETS.profilePictures,
    fileId,
    width: 256,
    height: 256,
    gravity: ImageGravity.Center,
    quality: 80,
    output: ImageFormat.Webp,
  });

export const listingImageUrl = (fileId: string): string =>
  appwrite().storage.getFileView({ bucketId: GTC_BUCKETS.listingImages, fileId });

export const gameThumbUrl = (fileId: string): string =>
  appwrite().storage.getFilePreview({
    bucketId: GTC_BUCKETS.gameImages,
    fileId,
    width: 200,
    quality: 78,
    output: ImageFormat.Webp,
  });

export const gameImageUrl = (fileId: string): string =>
  appwrite().storage.getFileView({ bucketId: GTC_BUCKETS.gameImages, fileId });
