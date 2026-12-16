import type {
  BggAccount,
  Conversation,
  Game,
  Listing,
  ListingImage,
  Profile,
  Shop,
} from "@omnium/schemas";
import {
  ConflictError,
  type Data,
  type FileInfo,
  type Store,
  type TaxonomyRecord,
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
  conversations = new Map<string, Conversation>();
  messages: { conversationId: string; senderId: string; text: string; participantIds: string[] }[] =
    [];
  filterRefreshes = 0;
  storedGameImages: string[] = [];
  /** Simulates another request inserting the same pairKey between lookup and insert. */
  raceOnCreateConversation: Conversation | null = null;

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
  addFile(id: string, ownerId: string, mimeType = "image/png") {
    this.files.set(id, {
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
  async upsertProfile(userId: string, data: Data<Profile>) {
    this.profiles.set(userId, row(userId, data));
  }
  async getBggAccount(userId: string) {
    return this.bggAccounts.get(userId) ?? null;
  }
  async upsertBggAccount(userId: string, data: Data<BggAccount>) {
    this.bggAccounts.set(userId, row(userId, data));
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
  async listActiveListingGameIds(userId: string) {
    return new Set(
      [...this.listings.values()]
        .filter((l) => l.userId === userId && (l.status === "open" || l.status === "pending"))
        .map((l) => l.gameId),
    );
  }
  async createListing(listingId: string, data: Data<Listing>) {
    this.listings.set(listingId, row(listingId, data));
  }
  async updateListing(listingId: string, data: Partial<Data<Listing>>) {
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
    this.listings.get(listingId)!.imageCount--;
  }
  async refreshFilterOptions() {
    this.filterRefreshes++;
  }
  async listListingImages(listingId: string) {
    return this.images.filter((image) => image.listingId === listingId);
  }
  async createListingImage(data: Data<ListingImage>) {
    const image = row(`img${this.images.length}`, data);
    this.images.push(image);
    return image;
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
  async createConversation(data: Data<Conversation>) {
    if (this.raceOnCreateConversation) {
      this.conversations.set(this.raceOnCreateConversation.$id, this.raceOnCreateConversation);
      this.raceOnCreateConversation = null;
    }
    if (await this.findConversationByPairKey(data.pairKey)) throw new ConflictError("taken");
    const conversation = row(`conv${this.conversations.size}`, data);
    this.conversations.set(conversation.$id, conversation);
    return conversation;
  }
  async updateConversation(conversationId: string, data: Partial<Data<Conversation>>) {
    this.conversations.set(conversationId, { ...this.conversations.get(conversationId)!, ...data });
  }
  async listListingConversations(listingId: string) {
    return [...this.conversations.values()].filter((c) => c.listingId === listingId);
  }
  async createMessage(data: {
    conversationId: string;
    senderId: string;
    text: string;
    participantIds: string[];
  }) {
    this.messages.push(data);
  }
}
