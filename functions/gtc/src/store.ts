import type {
  BggAccount,
  Conversation,
  Game,
  Listing,
  ListingImage,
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

/**
 * Everything the `gtc` actions need from Appwrite, as domain operations. `db.ts`
 * implements it with node-appwrite; the tests use an in-memory fake.
 */
export interface Store {
  getUser(userId: string): Promise<{ name: string } | null>;
  isAdmin(userId: string): Promise<boolean>;

  getProfile(userId: string): Promise<Profile | null>;
  upsertProfile(userId: string, data: Data<Profile>): Promise<void>;

  getBggAccount(userId: string): Promise<BggAccount | null>;
  /** Writes the row so only that member can read it. */
  upsertBggAccount(userId: string, data: Data<BggAccount>): Promise<void>;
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
  /** Game ids of the member's open and pending listings. */
  listActiveListingGameIds(userId: string): Promise<Set<string>>;
  createListing(listingId: string, data: Data<Listing>): Promise<void>;
  updateListing(listingId: string, data: Partial<Data<Listing>>): Promise<void>;
  deleteListing(listingId: string): Promise<void>;
  /** Atomically adds one to `imageCount` unless it would pass `max`; false when full. */
  reserveImageSlot(listingId: string, max: number): Promise<boolean>;
  releaseImageSlot(listingId: string): Promise<void>;
  /** Rebuilds the cached category/mechanic filter options from all listings. */
  refreshFilterOptions(): Promise<void>;

  listListingImages(listingId: string): Promise<ListingImage[]>;
  createListingImage(data: Data<ListingImage>): Promise<ListingImage>;
  deleteListingImages(listingId: string): Promise<void>;

  getFile(fileId: string): Promise<FileInfo | null>;
  /** Takes the file away from the uploader so only the Function can delete it. */
  lockFile(fileId: string): Promise<void>;
  deleteFile(fileId: string): Promise<void>;

  getConversation(conversationId: string): Promise<Conversation | null>;
  findConversationByPairKey(pairKey: string): Promise<Conversation | null>;
  /** Throws a `ConflictError` when `pairKey` is already taken. */
  createConversation(data: Data<Conversation>): Promise<Conversation>;
  updateConversation(conversationId: string, data: Partial<Data<Conversation>>): Promise<void>;
  listListingConversations(listingId: string): Promise<Conversation[]>;
  createMessage(data: {
    conversationId: string;
    senderId: string;
    text: string;
    participantIds: string[];
  }): Promise<void>;
}

export class ConflictError extends Error {}
