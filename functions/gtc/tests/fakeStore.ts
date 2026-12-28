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
} from "@omnium/schemas";
import {
  ConflictError,
  type Data,
  type FileInfo,
  type Store,
  type TaxonomyRecord,
  type Write,
} from "../src/store.ts";

let counter = 0;
const stamp = () => new Date(Date.UTC(2026, 0, 1, 0, 0, counter++)).toISOString();
const row = <T>(id: string, data: T) => {
  const at = stamp();
  return { $id: id, $createdAt: at, $updatedAt: at, ...data };
};

export function makeGame(id: string, overrides: Partial<Game> = {}): Game {
  return row(id, {
    name: `Game ${id}`,
    year: 2020,
    isExpansion: false,
    minPlayers: 2,
    maxPlayers: 4,
    minPlaytime: 30,
    maxPlaytime: 60,
    rating: 7,
    adjustedRating: 6.5,
    weight: 2,
    imageUrl: "https://img/x.jpg",
    imageFileId: "game-" + id,
    infoSyncedAt: "2026-01-01T00:00:00.000Z",
    categoryIds: [1],
    mechanicIds: [2],
    designerIds: [],
    publisherIds: [],
    artistIds: [],
    ...overrides,
  });
}

/** In-memory `Store` for action tests. */
export class FakeStore implements Store {
  users = new Map<string, { name: string }>();
  admins = new Set<string>();
  profiles = new Map<string, Profile>();
  bggAccounts = new Map<string, BggAccount>();
  games = new Map<string, Game>();
  taxonomy: TaxonomyRecord[] = [];
  shops = new Map<string, Shop>();
  listings = new Map<string, Listing>();
  images: ListingImage[] = [];
  files = new Map<string, FileInfo>();
  pictures = new Map<string, FileInfo>();
  conversations = new Map<string, Conversation>();
  offerMessages = new Map<string, Message>();
  deals = new Map<string, ListingDeal>();
  /** Who can read each row that a commit created. */
  readers = new Map<string, string[]>();
  commits: Write[][] = [];
  /** Runs once, right before the next commit is checked: what a rival request does meanwhile. */
  beforeCommit: (() => Promise<unknown>) | null = null;
  /** Returns true to refuse a commit without a reason, as Appwrite does with its 500s. */
  refuseCommit: (writes: Write[]) => boolean = () => false;
  /** The server's clock, for rows a commit creates. */
  now = () => new Date(stamp());
  filterRefreshes = 0;
  storedGameImages: string[] = [];

  /** The plain messages, without offer entries. */
  get messages() {
    return [...this.offerMessages.values()]
      .filter((message) => message.kind === "text")
      .map(({ conversationId, senderId, text, $id }) => ({
        conversationId,
        senderId,
        text,
        participantIds: this.readers.get(`messages/${$id}`)!,
      }));
  }

  addUser(id: string, name = id) {
    this.users.set(id, { name });
  }
  addShop(id: string) {
    this.shops.set(
      id,
      row(id, {
        name: "Shop",
        city: "City",
        state: null,
        zip: null,
        address: null,
        websiteUrl: null,
        latitude: null,
        longitude: null,
      }),
    );
  }
  addPicture(id: string, ownerId: string, mimeType?: string) {
    this.addFile(id, ownerId, mimeType, this.pictures);
  }
  addFile(id: string, ownerId: string, mimeType = "image/png", files = this.files) {
    files.set(id, {
      $id: id,
      $permissions: [`read("user:${ownerId}")`, `delete("user:${ownerId}")`],
      mimeType,
    });
  }

  async getUser(userId: string) {
    return this.users.get(userId) ?? null;
  }
  async isAdmin(userId: string) {
    return this.admins.has(userId);
  }
  async getProfile(userId: string) {
    return this.profiles.get(userId) ?? null;
  }
  async createProfile(userId: string, data: Data<Profile>) {
    if (!this.profiles.has(userId)) this.profiles.set(userId, row(userId, data));
  }
  async updateProfileName(userId: string, name: string | null) {
    this.profiles.set(userId, { ...this.profiles.get(userId)!, name });
  }
  async replaceAvatarUrl(userId: string, from: string | null, to: string | null) {
    const profile = this.profiles.get(userId);
    if (!profile || profile.avatarUrl !== from) return false;
    this.profiles.set(userId, { ...profile, avatarUrl: to });
    return true;
  }
  async getPicture(fileId: string) {
    return this.pictures.get(fileId) ?? null;
  }
  async claimPicture(fileId: string, userId: string) {
    const file = this.pictures.get(fileId);
    if (!file) throw new Error("File not found");
    file.$permissions = [`read("user:${userId}")`];
  }
  async deletePicture(fileId: string) {
    this.pictures.delete(fileId);
  }
  async getBggAccount(userId: string) {
    return this.bggAccounts.get(userId) ?? null;
  }
  async upsertBggAccount(userId: string, data: Data<BggAccount>) {
    this.bggAccounts.set(userId, row(userId, data));
  }
  async updateBggCounts(
    userId: string,
    username: string,
    counts: Omit<Data<BggAccount>, "username">,
  ) {
    const account = this.bggAccounts.get(userId);
    if (account?.username !== username) return false;
    this.bggAccounts.set(userId, { ...account, ...counts });
    return true;
  }
  async deleteBggAccount(userId: string) {
    this.bggAccounts.delete(userId);
  }
  async createGame(gameId: string, data: Data<Game>) {
    if (!this.games.has(gameId)) this.games.set(gameId, row(gameId, data));
  }
  async getGame(gameId: string) {
    return this.games.get(gameId) ?? null;
  }
  async updateGame(gameId: string, data: Partial<Data<Game>>) {
    this.games.set(gameId, { ...this.games.get(gameId)!, ...data });
  }
  async upsertTaxonomy(records: TaxonomyRecord[]) {
    this.taxonomy.push(...records);
  }
  async storeGameImage(gameId: string) {
    this.storedGameImages.push(gameId);
    return `game-${gameId}`;
  }
  async getShop(shopId: string) {
    return this.shops.get(shopId) ?? null;
  }
  async deleteShop(shopId: string) {
    this.shops.delete(shopId);
  }
  async clearPreferredShop(shopId: string) {
    for (const listing of this.listings.values())
      if (listing.preferredShopId === shopId) listing.preferredShopId = null;
  }
  async getListing(listingId: string) {
    const listing = this.listings.get(listingId);
    return listing ? { ...listing } : null;
  }
  async listActiveListingIds(userId: string) {
    return new Map(
      [...this.listings.values()]
        .filter((l) => l.userId === userId && (l.status === "open" || l.status === "pending"))
        .map((l) => [l.gameId, l.$id] as const),
    );
  }
  async createListing(listingId: string, data: Data<Listing>) {
    this.listings.set(listingId, row(listingId, data));
  }
  async updateListing(listingId: string, data: Partial<Data<Listing>>) {
    if (!this.listings.has(listingId)) throw new Error("Row not found");
    this.listings.set(listingId, { ...this.listings.get(listingId)!, ...data });
  }
  async deleteListing(listingId: string) {
    this.listings.delete(listingId);
  }
  async reserveImageSlot(listingId: string, max: number) {
    const listing = this.listings.get(listingId)!;
    if (listing.imageCount + 1 > max) return false;
    listing.imageCount++;
    return true;
  }
  async releaseImageSlot(listingId: string) {
    const listing = this.listings.get(listingId);
    if (listing && listing.imageCount > 0) listing.imageCount--;
  }
  async refreshFilterOptions() {
    this.filterRefreshes++;
  }
  async listListingImages(listingId: string) {
    return this.images.filter((image) => image.listingId === listingId);
  }
  async createListingImage(imageId: string, data: Data<ListingImage>) {
    this.images.push(row(imageId, data));
  }
  async deleteListingImage(imageId: string) {
    const count = this.images.length;
    this.images = this.images.filter((image) => image.$id !== imageId);
    return this.images.length < count;
  }
  async deleteListingImages(listingId: string) {
    this.images = this.images.filter((image) => image.listingId !== listingId);
  }
  async getFile(fileId: string) {
    return this.files.get(fileId) ?? null;
  }
  async lockFile(fileId: string) {
    this.files.get(fileId)!.$permissions = [];
  }
  async deleteFile(fileId: string) {
    this.files.delete(fileId);
  }
  async getConversation(conversationId: string) {
    const conversation = this.conversations.get(conversationId);
    return conversation ? { ...conversation } : null;
  }
  async findConversationByPairKey(pairKey: string) {
    return [...this.conversations.values()].find((c) => c.pairKey === pairKey) ?? null;
  }
  async updateConversation(conversationId: string, data: Partial<Data<Conversation>>) {
    this.conversations.set(conversationId, { ...this.conversations.get(conversationId)!, ...data });
  }
  async listListingConversations(listingId: string) {
    return [...this.conversations.values()].filter((c) => c.listingId === listingId);
  }
  async listOfferMessages(conversationIds: string[]) {
    // Newest first, so nothing can rely on the order.
    return [...this.offerMessages.values()]
      .filter((message) => message.offerVersion != null)
      .filter((message) => conversationIds.includes(message.conversationId))
      .reverse();
  }
  async getDeal(listingId: string) {
    return this.deals.get(listingId) ?? null;
  }
  /**
   * All or nothing. Like the Appwrite bug it guards against, it never notices that a row was
   * updated since the caller read it: only taken ids and missing rows refuse a commit.
   */
  async commit(writes: Write[]) {
    const rival = this.beforeCommit;
    this.beforeCommit = null;
    await rival?.();
    if (writes.length > 100) throw new Error("Too many writes");
    if (this.refuseCommit(writes)) throw new ConflictError("500: Server Error");
    const tables = {
      listings: new Map<string, object>(this.listings),
      listingDeals: new Map<string, object>(this.deals),
      conversations: new Map<string, object>(this.conversations),
      messages: new Map<string, object>(this.offerMessages),
    };
    const at = this.now().toISOString();
    const readers = new Map(this.readers);
    for (const write of writes) {
      if ("create" in write) {
        const table = tables[write.create];
        if (table.has(write.id)) throw new ConflictError(`${write.id} is taken`);
        if (write.create === "conversations") {
          const { pairKey } = write.data;
          // No await from here on: a commit is atomic.
          if ([...this.conversations.values()].some((c) => c.pairKey === pairKey))
            throw new ConflictError("pairKey is taken");
        }
        table.set(write.id, { $id: write.id, $createdAt: at, $updatedAt: at, ...write.data });
        readers.set(`${write.create}/${write.id}`, write.readers);
      } else {
        const table = "update" in write ? tables[write.update] : tables[write.delete];
        const row = table.get(write.id);
        if (!row) throw new ConflictError(`${write.id} is gone`);
        if ("update" in write) table.set(write.id, { ...row, ...write.data });
        else table.delete(write.id);
      }
    }
    this.listings = tables.listings as Map<string, Listing>;
    this.deals = tables.listingDeals as Map<string, ListingDeal>;
    this.conversations = tables.conversations as Map<string, Conversation>;
    this.offerMessages = tables.messages as Map<string, Message>;
    this.readers = readers;
    this.commits.push(writes);
  }
}
