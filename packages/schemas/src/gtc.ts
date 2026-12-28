import { z } from "zod";
import { dealKindSchema, messageKindSchema, offerStateSchema } from "./offers.ts";

/** Appwrite ids shared by the client, the Functions and appwrite.config.json. */
export const GTC_DATABASE_ID = "gtc";
export const GTC_FUNCTION_ID = "gtc";
export const GTC_ADMIN_TEAM_ID = "admins";
export const GTC_TABLES = {
  profiles: "profiles",
  games: "games",
  taxonomy: "taxonomy",
  shops: "shops",
  listings: "listings",
  listingImages: "listingImages",
  listingDeals: "listingDeals",
  conversations: "conversations",
  messages: "messages",
  meta: "meta",
  rankImports: "rankImports",
  bggAccounts: "bggAccounts",
} as const;
export const GTC_BUCKETS = {
  listingImages: "listing-images",
  gameImages: "game-images",
  profilePictures: "profile-pictures",
  ranksUploads: "gtc-ranks-uploads",
} as const;
export const GTC_RANKS_FUNCTION_ID = "gtc-game-ranks";
export const MAX_RANKS_CSV_BYTES = 50 * 1024 * 1024;
/** An import still `running` after this long is treated as stalled. */
export const RANK_IMPORT_STALE_MS = 15 * 60 * 1000;
/** Row id in the `meta` table that caches catalog filter options. */
export const FILTER_OPTIONS_ROW_ID = "filterOptions";
/** `pairKey` placeholder for conversations that are not about a listing. */
export const NO_LISTING_KEY = "none";

export const MAX_LISTING_DESCRIPTION_LENGTH = 5_000;
export const MAX_LISTING_PRICE_CENTS = 10_000_000;
export const MAX_MESSAGE_LENGTH = 5_000;
export const MAX_IDENTIFIER_LENGTH = 500;
export const MAX_SHOP_TEXT_LENGTH = 500;
export const MAX_LISTING_IMAGES = 3;
export const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
export const ALLOWED_IMAGE_EXTENSIONS = ["jpg", "jpeg", "png", "webp"] as const;
export const ALLOWED_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;
export const GAME_SEARCH_DEFAULT_LIMIT = 25;
export const GAME_SEARCH_MAX_LIMIT = 100;

export const CONDITION_VALUES = ["new", "like_new", "good", "fair", "poor"] as const;
export const conditionSchema = z.enum(CONDITION_VALUES);
export type ListingCondition = z.infer<typeof conditionSchema>;
export const CONDITION_LABELS: Record<ListingCondition, string> = {
  new: "New",
  like_new: "Like New",
  good: "Good",
  fair: "Fair",
  poor: "Poor",
};
export const CONDITION_OPTIONS = CONDITION_VALUES.map((value) => ({
  value,
  label: CONDITION_LABELS[value],
}));

export const LISTING_STATUS_VALUES = ["open", "pending", "complete"] as const;
export const listingStatusSchema = z.enum(LISTING_STATUS_VALUES);
export type ListingStatus = z.infer<typeof listingStatusSchema>;
export const STATUS_LABELS: Record<ListingStatus, string> = {
  open: "Open",
  pending: "Pending",
  complete: "Traded",
};

/** Formats a price in cents as a dollar amount. */
export function formatPrice(priceCents: number): string {
  const dollars = priceCents / 100;
  return `$${Number.isInteger(dollars) ? dollars : dollars.toFixed(2)}`;
}

export const TAXONOMY_TYPES = ["category", "mechanic", "designer", "publisher", "artist"] as const;
export const taxonomyTypeSchema = z.enum(TAXONOMY_TYPES);
export type TaxonomyType = z.infer<typeof taxonomyTypeSchema>;

/** Whether a file looks like a supported image by MIME type or extension (content is not checked). */
export function isValidImageType(file: { type: string; name: string }): boolean {
  const name = file.name.toLowerCase();
  return (
    (ALLOWED_IMAGE_TYPES as readonly string[]).includes(file.type) ||
    ALLOWED_IMAGE_EXTENSIONS.some((extension) => name.endsWith(`.${extension}`))
  );
}

/** Sorted participant ids plus the listing id: identical for both directions of a conversation. */
export function conversationPairKey(a: string, b: string, listingId: string | null): string {
  return [...[a, b].sort(), listingId ?? NO_LISTING_KEY].join(":");
}

// ---------------------------------------------------------------- input validation

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((value) => value || null)
    .nullable()
    .optional();

const requiredText = (field: string, max: number) =>
  z
    .string({ error: `${field} is required` })
    .trim()
    .min(1, `${field} is required`)
    .max(max);

const intIn = (field: string, min: number, max: number) =>
  z.coerce
    .number({ error: `${field} is required` })
    .int(`${field} must be an integer`)
    .min(min, `${field} must be at least ${min}`)
    .max(max, `${field} must be at most ${max}`);

const coordinate = (field: string, min: number, max: number) =>
  z
    .union([z.number(), z.string()])
    .transform((value, context) => {
      const trimmed = typeof value === "string" ? value.trim() : value;
      if (trimmed === "") return null;
      const parsed = Number(trimmed);
      if (!Number.isFinite(parsed)) {
        context.addIssue({ code: "custom", message: `${field} must be a number` });
        return z.NEVER;
      }
      if (parsed < min || parsed > max) {
        context.addIssue({ code: "custom", message: `${field} must be between ${min} and ${max}` });
        return z.NEVER;
      }
      return parsed;
    })
    .nullable()
    .optional();

/** BGG game id as stored in row ids (a positive integer string). */
export const gameIdSchema = z.coerce
  .string()
  .trim()
  .regex(/^[1-9]\d*$/, "gameId must be a positive integer");

export const createListingInputSchema = z.object({
  description: optionalText(MAX_LISTING_DESCRIPTION_LENGTH).transform((value) => value ?? null),
  gameId: gameIdSchema,
  condition: conditionSchema,
  price: intIn("price", 0, MAX_LISTING_PRICE_CENTS),
  status: listingStatusSchema,
  preferredShopId: optionalText(MAX_IDENTIFIER_LENGTH).transform((value) => value ?? null),
});
export type CreateListingInput = z.infer<typeof createListingInputSchema>;

export const updateListingInputSchema = z
  .object({
    description: optionalText(MAX_LISTING_DESCRIPTION_LENGTH),
    gameId: gameIdSchema.optional(),
    condition: conditionSchema.optional(),
    price: intIn("price", 0, MAX_LISTING_PRICE_CENTS).optional(),
    /** Refused: only the deal actions change a listing's status. */
    status: z.never({ error: "Status is changed by accepting or completing a deal." }).optional(),
    preferredShopId: optionalText(MAX_IDENTIFIER_LENGTH),
  })
  .refine((body) => Object.values(body).some((value) => value !== undefined), {
    message: "At least one listing field is required",
  });
export type UpdateListingInput = z.infer<typeof updateListingInputSchema>;

/** Shop create and full-replacement update (PATCH replaces every field). */
export const shopInputSchema = z
  .object({
    name: requiredText("name", MAX_SHOP_TEXT_LENGTH),
    city: requiredText("city", MAX_SHOP_TEXT_LENGTH),
    state: optionalText(100).transform((value) => value ?? null),
    zip: optionalText(20).transform((value) => value ?? null),
    address: optionalText(MAX_SHOP_TEXT_LENGTH).transform((value) => value ?? null),
    websiteUrl: optionalText(2_000).transform((value) => value ?? null),
    latitude: coordinate("latitude", -90, 90),
    longitude: coordinate("longitude", -180, 180),
  })
  .transform((body, context) => {
    const latitude = body.latitude ?? null;
    const longitude = body.longitude ?? null;
    if ((latitude === null) !== (longitude === null)) {
      context.addIssue({
        code: "custom",
        message: "latitude and longitude must be provided together",
      });
      return z.NEVER;
    }
    return { ...body, latitude, longitude };
  });
export type ShopInput = z.infer<typeof shopInputSchema>;

export const messageTextSchema = requiredText("text", MAX_MESSAGE_LENGTH);
const idSchema = requiredText("id", MAX_IDENTIFIER_LENGTH);
/** Exactly what Appwrite allows, so the id can't be a path to a file in another bucket. */
const fileIdSchema = z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,35}$/, "Invalid file id");

export const gameSearchSchema = z.object({
  q: z.string().trim().max(200).optional().default(""),
  limit: intIn("limit", 1, GAME_SEARCH_MAX_LIMIT).optional().default(GAME_SEARCH_DEFAULT_LIMIT),
});

/** Catalog filters. Numeric BGG taxonomy ids are matched against the listing's copies. */
export const listingFiltersSchema = z.object({
  q: z.string().trim().max(200).optional(),
  userId: z.string().trim().min(1).max(MAX_IDENTIFIER_LENGTH).optional(),
  status: listingStatusSchema.optional(),
  /** Leaves out traded games: only Open and Pending listings. */
  available: z.literal(true).optional(),
  /** Only listings whose seller prefers this pickup shop: `preferredShopId == id`. */
  preferredShopId: z.string().trim().min(1).max(MAX_IDENTIFIER_LENGTH).optional(),
  conditions: z.array(conditionSchema).optional(),
  priceMin: intIn("priceMin", 0, MAX_LISTING_PRICE_CENTS).optional(),
  priceMax: intIn("priceMax", 0, MAX_LISTING_PRICE_CENTS).optional(),
  yearMin: intIn("yearMin", 0, 10_000).optional(),
  yearMax: intIn("yearMax", 0, 10_000).optional(),
  /** Plays with exactly this many: `minPlayers <= players <= maxPlayers`. */
  players: intIn("players", 1, 100).optional(),
  /** Plays with at least this many: `maxPlayers >= n` (the "6+ players" token). */
  maxPlayersAtLeast: intIn("maxPlayersAtLeast", 1, 100).optional(),
  /** Can be played in this many minutes: `minPlaytime <= playtime <= maxPlaytime`. */
  playtime: intIn("playtime", 1, 10_000).optional(),
  /** `minPlaytime <= n`: a short session takes n minutes or less. */
  minPlaytimeAtMost: intIn("minPlaytimeAtMost", 0, 10_000).optional(),
  /** `maxPlaytime <= n`: even the longest session takes n minutes or less. */
  maxPlaytimeAtMost: intIn("maxPlaytimeAtMost", 0, 10_000).optional(),
  /** `maxPlaytime >= n`: a long session takes n minutes or more. */
  maxPlaytimeAtLeast: intIn("maxPlaytimeAtLeast", 0, 10_000).optional(),
  categoryIds: z.array(z.number().int()).optional(),
  mechanicIds: z.array(z.number().int()).optional(),
  /** BGG weight, inclusive: `weight >= n`. */
  weightMin: z.number().finite().min(0).max(5).optional(),
  /** BGG weight, inclusive: `weight <= n`. */
  weightMax: z.number().finite().min(0).max(5).optional(),
  /** BGG weight, exclusive: `weight > n`. `0` leaves out unrated games (BGG weight 0). */
  weightAbove: z.number().finite().min(0).max(5).optional(),
  /** BGG weight, exclusive: `weight < n`, so adjacent complexity bands do not overlap. */
  weightBelow: z.number().finite().min(0).max(5).optional(),
  minRating: z.number().finite().min(0).max(10).optional(),
  ratingType: z.enum(["average", "adjusted"]).optional(),
  /**
   * Result order. Omitted means `"newest"` (most recently listed first). The price sorts and
   * `"rating"` (BGG rating, high to low; unrated listings last) break ties newest first.
   */
  sort: z.enum(["newest", "price_asc", "price_desc", "rating"]).optional(),
});
export type ListingFilters = z.infer<typeof listingFiltersSchema>;

// ---------------------------------------------------------------- rows

const rowBase = { $id: z.string(), $createdAt: z.string(), $updatedAt: z.string() };
const nInt = z.number().int().nullable();
const nNum = z.number().nullable();
const nStr = z.string().nullable();
const intArray = z
  .array(z.number().int())
  .nullable()
  .transform((value) => value ?? []);

/**
 * `avatarUrl` holds a `profilePictureRef`, or a full URL for a picture stored elsewhere. Read
 * profiles with `packages/appwrite`, which turns both into a URL.
 */
export const profileSchema = z.object({ ...rowBase, name: nStr, avatarUrl: nStr });
export type Profile = z.infer<typeof profileSchema>;

const PICTURE_REF_PREFIX = `${GTC_BUCKETS.profilePictures}/`;
/** An uploaded picture as stored in a profile's `avatarUrl`: no address, since that can change. */
export const profilePictureRef = (fileId: string): string => PICTURE_REF_PREFIX + fileId;
/** The file id in a `profilePictureRef`, or null for anything else. */
export const profilePictureFileId = (avatarUrl: string | null): string | null =>
  avatarUrl?.startsWith(PICTURE_REF_PREFIX) ? avatarUrl.slice(PICTURE_REF_PREFIX.length) : null;

/** The name other members see. Stored as the Appwrite account name and copied into `profiles`. */
export const displayNameSchema = z
  .string()
  .trim()
  .min(2, "Use at least 2 characters.")
  .max(50, "Use 50 characters or fewer.");

/** A BoardGameGeek username as BGG accepts them. */
export const bggUsernameSchema = z
  .string()
  .trim()
  .min(1, "Enter your BoardGameGeek username.")
  .max(50, "Use 50 characters or fewer.")
  .regex(/^[\w\- ]+$/, "Use letters, numbers, spaces, - or _.");

/**
 * A member's linked BoardGameGeek account and the collection counts from its last sync.
 * Row id is the user id; only the Function writes it and only that member can read it.
 */
export const bggAccountSchema = z.object({
  ...rowBase,
  username: z.string(),
  ownedCount: nInt,
  forTradeCount: nInt,
  syncedAt: nStr,
});
export type BggAccount = z.infer<typeof bggAccountSchema>;

/** A game marked For Trade in the member's BGG collection, as offered on the import screen. */
export const bggTradeItemSchema = z.object({
  gameId: z.string(),
  name: z.string(),
  year: nInt,
  imageUrl: nStr,
  comment: nStr,
  /** The member already has an open or pending listing for this game. */
  alreadyListed: z.boolean(),
  /** That listing's id. Absent from Functions deployed before it was added. */
  listingId: nStr.optional(),
});
export type BggTradeItem = z.infer<typeof bggTradeItemSchema>;

/** The parts of an email sign-in token the client needs: who to verify, and the security phrase. */
export const signInCodeSchema = z.object({ userId: z.string(), phrase: z.string() });
export type SignInCode = z.infer<typeof signInCodeSchema>;

export const gameSchema = z.object({
  ...rowBase,
  name: z.string(),
  year: nInt,
  isExpansion: z.boolean(),
  minPlayers: nInt,
  maxPlayers: nInt,
  minPlaytime: nInt,
  maxPlaytime: nInt,
  rating: nNum,
  adjustedRating: nNum,
  weight: nNum,
  imageUrl: nStr,
  imageFileId: nStr,
  infoSyncedAt: nStr,
  categoryIds: intArray,
  mechanicIds: intArray,
  designerIds: intArray,
  publisherIds: intArray,
  artistIds: intArray,
});
export type Game = z.infer<typeof gameSchema>;
/** What a search result needs to be shown, box art and card stats included. */
export const gameSearchResultSchema = gameSchema.pick({
  $id: true,
  name: true,
  year: true,
  minPlayers: true,
  maxPlayers: true,
  minPlaytime: true,
  maxPlaytime: true,
  rating: true,
  weight: true,
  imageFileId: true,
});
export type GameSearchResult = z.infer<typeof gameSearchResultSchema>;

export const taxonomySchema = z.object({
  ...rowBase,
  type: taxonomyTypeSchema,
  bggId: z.number().int(),
  name: z.string(),
  description: nStr,
});
export type Taxonomy = z.infer<typeof taxonomySchema>;
export type TaxonomyOption = { id: number; name: string };

export const shopSchema = z.object({
  ...rowBase,
  name: z.string(),
  city: z.string(),
  state: nStr,
  zip: nStr,
  address: nStr,
  websiteUrl: nStr,
  latitude: nNum,
  longitude: nNum,
});
export type Shop = z.infer<typeof shopSchema>;

export const listingSchema = z.object({
  ...rowBase,
  userId: z.string(),
  gameId: z.string(),
  description: nStr,
  condition: conditionSchema,
  price: z.number().int(),
  status: listingStatusSchema,
  preferredShopId: nStr,
  gameName: z.string(),
  gameYear: nInt,
  gameImageFileId: nStr,
  minPlayers: nInt,
  maxPlayers: nInt,
  minPlaytime: nInt,
  maxPlaytime: nInt,
  weight: nNum,
  rating: nNum,
  adjustedRating: nNum,
  categoryIds: intArray,
  mechanicIds: intArray,
  coverImageId: nStr,
  imageCount: z.number().int(),
});
export type Listing = z.infer<typeof listingSchema>;

export const listingImageSchema = z.object({
  ...rowBase,
  listingId: z.string(),
  ownerId: z.string(),
  fileId: z.string(),
  width: nInt,
  height: nInt,
  mimeType: z.string(),
});
export type ListingImage = z.infer<typeof listingImageSchema>;

export const conversationSchema = z.object({
  ...rowBase,
  participantIds: z.array(z.string()),
  senderId: z.string(),
  recipientId: z.string(),
  listingId: nStr,
  listingGameName: nStr,
  pairKey: z.string(),
  lastMessageText: nStr,
  lastMessageAt: nStr,
  lastSenderId: nStr,
  senderLastReadAt: z.string(),
  recipientLastReadAt: z.string(),
  // The conversation's one offer as it stands now. Missing on rows written before offers; read it
  // with `conversationOffer`. Amounts are cents.
  offerAmount: nInt.optional(),
  offerListedPrice: nInt.optional(),
  offerBy: nStr.optional(),
  offerState: offerStateSchema.nullish(),
  offerVersion: nInt.optional(),
  offerExpiresAt: nStr.optional(),
});
export type Conversation = z.infer<typeof conversationSchema>;

export const messageSchema = z.object({
  ...rowBase,
  conversationId: z.string(),
  senderId: z.string(),
  /** Always readable on its own, e.g. "Offered $12", for clients that only know plain messages. */
  text: z.string(),
  kind: messageKindSchema.nullish().transform((kind) => kind ?? "text"),
  offerVersion: nInt.optional(),
  offerAmount: nInt.optional(),
  /** The amount this entry replaced, so a change can be shown without loading older messages. */
  offerPreviousAmount: nInt.optional(),
  /** The optional message sent along with an offer or answer. */
  note: nStr.optional(),
});
export type Message = z.infer<typeof messageSchema>;

/**
 * The one deal on a listing. The row id is the listing id, so a second accept can't save. Only the
 * two people in the deal can read it.
 */
export const listingDealSchema = z.object({
  ...rowBase,
  kind: dealKindSchema,
  sellerId: z.string(),
  /** These four are set when `kind` is `offer`. */
  buyerId: nStr,
  conversationId: nStr,
  offerVersion: nInt,
  amount: nInt,
  /** Null while the listing is Pending. */
  completedAt: nStr,
});
export type ListingDeal = z.infer<typeof listingDealSchema>;

export const filterOptionsSchema = z.object({
  categories: z.array(z.object({ id: z.number(), name: z.string() })),
  mechanics: z.array(z.object({ id: z.number(), name: z.string() })),
});
export type FilterOptions = z.infer<typeof filterOptionsSchema>;

/** The caller's last-read time for a conversation. */
export function myLastReadAt(conversation: Conversation, userId: string): string {
  return conversation.senderId === userId
    ? conversation.senderLastReadAt
    : conversation.recipientLastReadAt;
}

/** A conversation is unread when the other side wrote after the caller last read it. */
export function isConversationUnread(conversation: Conversation, userId: string): boolean {
  // No sender on a newer message means it is unread for both sides.
  if (!conversation.lastMessageAt) return false;
  if (conversation.lastSenderId === userId) return false;
  return (
    new Date(conversation.lastMessageAt).getTime() >
    new Date(myLastReadAt(conversation, userId)).getTime()
  );
}

/** Orders game search hits like the legacy SQL: exact match, then prefix, then the rest, by name. */
export function rankGameSearch<T extends { name: string }>(
  games: T[],
  query: string,
  limit: number,
): T[] {
  const q = query.trim().toLowerCase();
  const rank = (name: string) => {
    const lower = name.toLowerCase();
    return lower === q ? 0 : lower.startsWith(q) ? 1 : 2;
  };
  return games
    .filter((game) => game.name.toLowerCase().includes(q))
    .sort((a, b) => rank(a.name) - rank(b.name) || a.name.localeCompare(b.name))
    .slice(0, limit);
}

// ---------------------------------------------------------------- gtc Function

const listingId = { listingId: idSchema };
const conversationId = { conversationId: idSchema };
/** Cents. Not coerced: null or "" must never turn into a $0 offer. */
const offerAmount = {
  amount: z
    .number({ error: "Enter an amount." })
    .int("Enter an amount.")
    .min(0, "Enter an amount.")
    .max(MAX_LISTING_PRICE_CENTS),
};
/** The optional message sent along with an offer action. */
const note = { note: optionalText(MAX_MESSAGE_LENGTH).transform((value) => value ?? null) };
const offerVersion = z.number().int().min(1);
/** The version the person saw. When given, the action is refused if the offer has changed since. */
const seenVersion = { version: offerVersion.optional() };
/** Answers must say which version they answer, so nobody accepts an amount they didn't see. */
const answer = {
  action: z.literal("answerOffer"),
  ...conversationId,
  version: offerVersion,
  ...note,
};

/** Body of an execution of the `gtc` Function. */
export const gtcActionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("ensureProfile") }),
  // A file the caller uploaded to the profile-pictures bucket, or null to remove the picture.
  z.object({ action: z.literal("setProfilePicture"), fileId: fileIdSchema.nullable() }),
  z.object({ action: z.literal("createListing"), listing: createListingInputSchema }),
  z.object({
    action: z.literal("updateListing"),
    ...listingId,
    listing: updateListingInputSchema,
  }),
  z.object({ action: z.literal("deleteListing"), ...listingId }),
  z.object({ action: z.literal("addListingImage"), ...listingId, fileId: idSchema }),
  z.object({ action: z.literal("removeListingImage"), ...listingId, imageId: idSchema }),
  z.object({
    action: z.literal("startConversation"),
    recipientId: idSchema,
    listingId: optionalText(MAX_IDENTIFIER_LENGTH).transform((value) => value ?? null),
    text: messageTextSchema,
  }),
  z.object({ action: z.literal("sendMessage"), ...conversationId, text: messageTextSchema }),
  z.object({ action: z.literal("markRead"), ...conversationId }),
  // Offers. The rules are in offers.ts.
  z.object({ action: z.literal("makeOffer"), ...listingId, ...offerAmount, ...note }),
  z.object({
    action: z.literal("changeOffer"),
    ...conversationId,
    ...seenVersion,
    ...offerAmount,
    ...note,
  }),
  z.discriminatedUnion("answer", [
    z.object({ ...answer, answer: z.literal("accept") }),
    z.object({ ...answer, answer: z.literal("reject") }),
    z.object({ ...answer, answer: z.literal("counter"), ...offerAmount }),
  ]),
  z.object({ action: z.literal("withdrawOffer"), ...conversationId, ...seenVersion, ...note }),
  z.object({ action: z.literal("cancelDeal"), ...conversationId, ...seenVersion, ...note }),
  z.object({
    action: z.literal("completeListing"),
    ...listingId,
    // The deal the seller is completing, or null for "traded elsewhere". Required, so a listing
    // that got a deal a moment ago can't be completed as something the seller didn't see.
    conversationId: idSchema.nullable(),
  }),
  z.object({ action: z.literal("reopenListing"), ...listingId }),
  // Admin only: also clears `preferredShopId` on listings, which admins cannot write directly.
  z.object({ action: z.literal("deleteShop"), shopId: idSchema }),
  // Links (or with null, unlinks) the caller's BGG account and syncs its collection counts.
  z.object({ action: z.literal("setBggUsername"), username: bggUsernameSchema.nullable() }),
  z.object({ action: z.literal("refreshBggCollection") }),
  // Returns the caller's For Trade games in `trades`.
  z.object({ action: z.literal("listBggTrades") }),
]);
export type GtcAction = z.input<typeof gtcActionSchema>;
export type ParsedGtcAction = z.output<typeof gtcActionSchema>;

export const gtcErrorCodeSchema = z.enum([
  "invalid_request",
  "not_found",
  "forbidden",
  "conflict",
  "unauthorized",
  "internal",
]);
export type GtcErrorCode = z.infer<typeof gtcErrorCodeSchema>;

/** Response body of the `gtc` Function. `id` is the created/affected row id. */
export const gtcActionResultSchema = z.discriminatedUnion("ok", [
  z.object({
    ok: z.literal(true),
    id: z.string(),
    created: z.boolean().optional(),
    trades: z.array(bggTradeItemSchema).optional(),
  }),
  z.object({ ok: z.literal(false), error: gtcErrorCodeSchema, message: z.string() }),
]);
export type GtcActionResult = z.infer<typeof gtcActionResultSchema>;

// ---------------------------------------------------------------- rank imports

export const RANK_IMPORT_STATUS_VALUES = ["pending", "running", "succeeded", "failed"] as const;
export const rankImportStatusSchema = z.enum(RANK_IMPORT_STATUS_VALUES);
export type RankImportStatus = z.infer<typeof rankImportStatusSchema>;

export const rankImportSchema = z.object({
  ...rowBase,
  fileId: z.string(),
  fileName: z.string(),
  fileSize: z.number().int(),
  status: rankImportStatusSchema,
  requestedBy: z.string(),
  rowsTotal: nInt,
  rowsUpserted: nInt,
  listingsRefreshed: nInt,
  error: nStr,
  startedAt: nStr,
  finishedAt: nStr,
});
export type RankImport = z.infer<typeof rankImportSchema>;

/** Body of an execution of the `gtc-game-ranks` Function. */
export const rankImportRequestSchema = z.object({ fileId: idSchema });
export type RankImportRequest = z.infer<typeof rankImportRequestSchema>;

/** Ordered columns required by the BoardGameGeek ranks CSV export. */
export const RANKS_CSV_COLUMNS = [
  "id",
  "name",
  "yearpublished",
  "rank",
  "bayesaverage",
  "average",
  "usersrated",
  "is_expansion",
  "abstracts_rank",
  "cgs_rank",
  "childrensgames_rank",
  "familygames_rank",
  "partygames_rank",
  "strategygames_rank",
  "thematic_rank",
  "wargames_rank",
] as const;
export type RanksCsvColumn = (typeof RANKS_CSV_COLUMNS)[number];

export const ranksCsvHeaderSchema = z.tuple(
  RANKS_CSV_COLUMNS.map((column) => z.literal(column)) as unknown as [
    z.ZodLiteral<RanksCsvColumn>,
    ...z.ZodLiteral<RanksCsvColumn>[],
  ],
  { error: "header does not match the expected BoardGameGeek export format" },
);

const nullableNumeric = (field: string) =>
  z.string().transform((value, context) => {
    const trimmed = value.trim();
    if (trimmed === "") return null;
    const parsed = Number(trimmed);
    if (!Number.isFinite(parsed)) {
      context.addIssue({ code: "custom", message: `${field} must be a number` });
      return z.NEVER;
    }
    return parsed;
  });

/** One data row of the ranks CSV, keyed by column. Unused rank columns are not validated. */
export const ranksCsvRowSchema = z.object({
  id: z
    .string()
    .regex(/^\d+$/, "id must be a positive integer")
    .refine((id) => Number.isSafeInteger(Number(id)) && Number(id) > 0, {
      message: "id must be a positive integer",
    })
    .transform((id) => String(Number(id))),
  name: z.string().trim().min(1, "name is required"),
  yearpublished: nullableNumeric("yearpublished").transform((value) =>
    value === null ? null : Math.trunc(value),
  ),
  average: nullableNumeric("average"),
  bayesaverage: nullableNumeric("bayesaverage"),
  is_expansion: z.enum(["0", "1"], { error: "is_expansion must be 0 or 1" }),
});
export type RanksCsvRow = z.output<typeof ranksCsvRowSchema>;

/** The `meta` table holds JSON text, e.g. the cached filter options row. */
export const metaSchema = z.object({ ...rowBase, data: z.string() });
