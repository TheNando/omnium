import type {
  BggAccount,
  Conversation,
  Game,
  Listing,
  ListingDeal,
  ListingImage,
  Message,
  Profile,
  Shop,
  TaxonomyType,
} from "@omnium/schemas";

/** Row data without Appwrite's system columns. */
export type Data<T> = Omit<T, "$id" | "$createdAt" | "$updatedAt">;
export type FileInfo = { $id: string; $permissions: string[]; mimeType: string };
export type TaxonomyRecord = {
  type: TaxonomyType;
  bggId: number;
  name: string;
  description: string | null;
};

type WriteRows = {
  listings: Listing;
  listingDeals: ListingDeal;
  conversations: Conversation;
  messages: Message;
};
/** One change inside a `commit`. `readers` are the only people who can read a created row. */
export type Write = {
  [T in keyof WriteRows]:
    | { create: T; id: string; data: Data<WriteRows[T]>; readers: string[] }
    | { update: T; id: string; data: Partial<Data<WriteRows[T]>> }
    | { delete: T; id: string };
}[keyof WriteRows];
/** Appwrite's limit for one transaction. */
export const MAX_WRITES = 100;

/**
 * Everything the `gtc` actions need from Appwrite, as domain operations. `db.ts`
 * implements it with node-appwrite; the tests use an in-memory fake.
 */
export interface Store {
  getUser(userId: string): Promise<{ name: string } | null>;
  isAdmin(userId: string): Promise<boolean>;

  getProfile(userId: string): Promise<Profile | null>;
  /** A profile created at the same time by another request is not an error. */
  createProfile(userId: string, data: Data<Profile>): Promise<void>;
  updateProfileName(userId: string, name: string | null): Promise<void>;
  /** Changes `avatarUrl` only while it is still `from`; false when it isn't. */
  replaceAvatarUrl(userId: string, from: string | null, to: string | null): Promise<boolean>;

  /** Files in the profile-pictures bucket. */
  getPicture(fileId: string): Promise<FileInfo | null>;
  /**
   * Takes away the uploader's right to delete the file. What is left is their right to read it,
   * which records whose picture it is.
   */
  claimPicture(fileId: string, userId: string): Promise<void>;
  deletePicture(fileId: string): Promise<void>;

  getBggAccount(userId: string): Promise<BggAccount | null>;
  /** Writes the row so only that member can read it. */
  upsertBggAccount(userId: string, data: Data<BggAccount>): Promise<void>;
  /**
   * Saves new counts only while the member is still linked to `username`; false when they aren't.
   * Never creates the row or changes its username.
   */
  updateBggCounts(
    userId: string,
    username: string,
    counts: Omit<Data<BggAccount>, "username">,
  ): Promise<boolean>;
  deleteBggAccount(userId: string): Promise<void>;

  getGame(gameId: string): Promise<Game | null>;
  /** Creates a game row; a game created at the same time by another request is not an error. */
  createGame(gameId: string, data: Data<Game>): Promise<void>;
  updateGame(gameId: string, data: Partial<Data<Game>>): Promise<void>;
  upsertTaxonomy(records: TaxonomyRecord[]): Promise<void>;
  /** Downloads an image into the game-images bucket and returns its file id. */
  storeGameImage(gameId: string, url: string): Promise<string>;

  getShop(shopId: string): Promise<Shop | null>;
  deleteShop(shopId: string): Promise<void>;
  clearPreferredShop(shopId: string): Promise<void>;

  getListing(listingId: string): Promise<Listing | null>;
  /** The member's open and pending listings: listing ids by game id. */
  listActiveListingIds(userId: string): Promise<Map<string, string>>;
  createListing(listingId: string, data: Data<Listing>): Promise<void>;
  updateListing(listingId: string, data: Partial<Data<Listing>>): Promise<void>;
  deleteListing(listingId: string): Promise<void>;
  /** Atomically adds one to `imageCount` unless it would pass `max`; false when full. */
  reserveImageSlot(listingId: string, max: number): Promise<boolean>;
  /** Atomically takes one off `imageCount`, never below 0. Fine if the listing is gone. */
  releaseImageSlot(listingId: string): Promise<void>;
  /** Rebuilds the cached category/mechanic filter options from all listings. */
  refreshFilterOptions(): Promise<void>;

  /** Oldest first. The first one is the cover. */
  listListingImages(listingId: string): Promise<ListingImage[]>;
  createListingImage(imageId: string, data: Data<ListingImage>): Promise<void>;
  /** False when it was already gone, so only one of two requests frees its slot. */
  deleteListingImage(imageId: string): Promise<boolean>;
  deleteListingImages(listingId: string): Promise<void>;

  /** Files in the listing-images bucket. */
  getFile(fileId: string): Promise<FileInfo | null>;
  /** Takes the file away from the uploader so only the Function can delete it. */
  lockFile(fileId: string): Promise<void>;
  deleteFile(fileId: string): Promise<void>;

  getConversation(conversationId: string): Promise<Conversation | null>;
  findConversationByPairKey(pairKey: string): Promise<Conversation | null>;
  updateConversation(conversationId: string, data: Partial<Data<Conversation>>): Promise<void>;
  listListingConversations(listingId: string): Promise<Conversation[]>;

  /** Every message that records a version of an offer in these conversations, in any order. */
  listOfferMessages(conversationIds: string[]): Promise<Message[]>;
  getDeal(listingId: string): Promise<ListingDeal | null>;
  /**
   * Saves every write or none of them. Throws a `ConflictError` when nothing was saved, whatever
   * reason Appwrite gives: when a taken row id stops a slow commit it answers with a plain 500.
   * Overlapping commits can both update the same row (appwrite/appwrite#14489), so anything that
   * only one request may win must also create a row with a fixed id.
   */
  commit(writes: Write[]): Promise<void>;
}

/** Nothing was saved because of, or possibly because of, another request. */
export class ConflictError extends Error {}
