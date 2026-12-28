import { beforeEach, describe, expect, test, vi } from "vite-plus/test";
import { gtcActionSchema, isConversationUnread, type GtcAction } from "@omnium/schemas";
import { runAction, type Deps } from "../src/actions.ts";
import { FakeStore, makeGame } from "./fakeStore.ts";
import type { GamePageData } from "../src/bgg/gameInfo.ts";
import {
  BggNotReadyError,
  BggUserNotFoundError,
  type CollectionItem,
} from "../src/bgg/collection.ts";

let store: FakeStore;
let deps: Deps;
let clock: number;
let ids: number;

const run = (action: GtcAction, userId: string) =>
  runAction(deps, gtcActionSchema.parse(action), userId);

const bggInfo: GamePageData = {
  identity: { name: null, year: null, isExpansion: false },
  credits: {
    category: [{ bggId: 10, name: "Cat", description: null }],
    mechanic: [{ bggId: 20, name: "Mech", description: null }],
    designer: [],
    publisher: [],
    artist: [],
  },
  imageUrl: "https://bgg/img.png",
  stats: {
    minPlayers: 1,
    maxPlayers: 5,
    minPlaytime: 10,
    maxPlaytime: 20,
    rating: 8,
    adjustedRating: 7,
    weight: 3,
  },
};

beforeEach(() => {
  store = new FakeStore();
  clock = Date.UTC(2026, 5, 1);
  ids = 0;
  deps = {
    store,
    fetchGameInfo: vi.fn(async () => bggInfo),
    fetchCollection: vi.fn(async () => collection),
    newId: () => `id${ids++}`,
    now: () => new Date((clock += 1000)),
    logError: vi.fn(),
  };
  store.addUser("alice");
  store.addUser("bob");
  store.addUser("carol");
  store.games.set("13", makeGame("13"));
});

const item = (gameId: string, overrides: Partial<CollectionItem> = {}): CollectionItem => ({
  gameId,
  name: `Game ${gameId}`,
  year: 2020,
  imageUrl: null,
  comment: null,
  own: true,
  forTrade: false,
  ...overrides,
});
const collection: CollectionItem[] = [
  item("13", { forTrade: true, comment: "Like new" }),
  item("13", { forTrade: true }),
  item("5", { name: "Acquire", forTrade: true }),
  item("8"),
  item("9", { own: false }),
];

const listing = { gameId: "13", condition: "good", price: 1000, status: "open" } as const;

async function createAliceListing() {
  const result = await run({ action: "createListing", listing }, "alice");
  if (!result.ok) throw new Error(result.message);
  return result.id;
}

describe("createListing", () => {
  test("forces the owner and copies game data", async () => {
    const id = await createAliceListing();
    expect(store.listings.get(id)).toMatchObject({
      userId: "alice",
      gameName: "Game 13",
      categoryIds: [1],
      imageCount: 0,
      coverImageId: null,
    });
    expect(store.filterRefreshes).toBe(1);
  });

  test("rejects unknown games and shops", async () => {
    expect(
      await run({ action: "createListing", listing: { ...listing, gameId: "99" } }, "alice"),
    ).toMatchObject({ ok: false, error: "invalid_request" });
    expect(
      await run(
        { action: "createListing", listing: { ...listing, preferredShopId: "nope" } },
        "alice",
      ),
    ).toMatchObject({ ok: false, error: "invalid_request" });
  });

  test("syncs missing BGG data and copies it", async () => {
    store.games.set(
      "7",
      makeGame("7", {
        infoSyncedAt: null,
        weight: null,
        imageUrl: null,
        imageFileId: null,
        categoryIds: [],
      }),
    );
    const result = await run(
      { action: "createListing", listing: { ...listing, gameId: "7" } },
      "alice",
    );
    expect(result.ok).toBe(true);
    const created = store.listings.get(result.ok ? result.id : "")!;
    expect(created).toMatchObject({
      weight: 3,
      categoryIds: [10],
      mechanicIds: [20],
      gameImageFileId: "game-7",
    });
    expect(store.taxonomy).toHaveLength(2);
  });

  test("BGG failures never fail the listing", async () => {
    store.games.set("7", makeGame("7", { infoSyncedAt: null }));
    deps.fetchGameInfo = vi.fn(async () => {
      throw new Error("down");
    });
    expect(
      (await run({ action: "createListing", listing: { ...listing, gameId: "7" } }, "alice")).ok,
    ).toBe(true);
    expect(deps.logError).toHaveBeenCalled();
  });

  test("creates a game missing from the catalog from BGG, with one BGG request", async () => {
    deps.fetchGameInfo = vi.fn(async () => ({
      ...bggInfo,
      identity: { name: "Unranked", year: 2025, isExpansion: true },
    }));
    const result = await run(
      { action: "createListing", listing: { ...listing, gameId: "777" } },
      "alice",
    );
    expect(result.ok).toBe(true);
    expect(store.games.get("777")).toMatchObject({
      name: "Unranked",
      year: 2025,
      isExpansion: true,
      weight: 3,
      categoryIds: [10],
      imageFileId: "game-777",
    });
    expect(store.listings.get(result.ok ? result.id : "")).toMatchObject({
      gameName: "Unranked",
      categoryIds: [10],
    });
    expect(deps.fetchGameInfo).toHaveBeenCalledTimes(1);
  });

  test("an unknown game stays not found when BGG is down", async () => {
    deps.fetchGameInfo = vi.fn(async () => {
      throw new Error("down");
    });
    expect(
      await run({ action: "createListing", listing: { ...listing, gameId: "777" } }, "alice"),
    ).toMatchObject({ ok: false, error: "invalid_request", message: "Game not found" });
    expect(store.games.has("777")).toBe(false);
  });

  test("does not refetch a fully synced game", async () => {
    await createAliceListing();
    expect(deps.fetchGameInfo).not.toHaveBeenCalled();
  });
});

describe("updateListing / deleteListing", () => {
  test("only the owner can edit or delete", async () => {
    const id = await createAliceListing();
    expect(
      await run({ action: "updateListing", listingId: id, listing: { price: 5 } }, "bob"),
    ).toMatchObject({ error: "not_found" });
    expect(await run({ action: "deleteListing", listingId: id }, "bob")).toMatchObject({
      error: "not_found",
    });
    expect(store.listings.get(id)!.price).toBe(1000);
  });

  test("updates fields and re-copies the game when it changes", async () => {
    const id = await createAliceListing();
    store.games.set("14", makeGame("14", { name: "Other" }));
    await run(
      { action: "updateListing", listingId: id, listing: { price: 5, gameId: "14" } },
      "alice",
    );
    expect(store.listings.get(id)).toMatchObject({ price: 5, gameId: "14", gameName: "Other" });
  });

  test("an emptied description or shop is cleared, an omitted one is kept", async () => {
    const id = await createAliceListing();
    store.addShop("s1");
    const update = (changes: object) =>
      run({ action: "updateListing", listingId: id, listing: changes } as GtcAction, "alice");
    await update({ description: "Sleeved", preferredShopId: "s1" });
    await update({ price: 5 });
    expect(store.listings.get(id)).toMatchObject({
      description: "Sleeved",
      preferredShopId: "s1",
    });
    expect(await update({ description: "  ", preferredShopId: null })).toMatchObject({ ok: true });
    expect(store.listings.get(id)).toMatchObject({ description: null, preferredShopId: null });
  });

  test("delete removes image rows and files and detaches conversations", async () => {
    const id = await createAliceListing();
    store.addFile("f1", "alice");
    await run({ action: "addListingImage", listingId: id, fileId: "f1" }, "alice");
    await run(
      { action: "startConversation", recipientId: "alice", listingId: id, text: "hi" },
      "bob",
    );
    expect(await run({ action: "deleteListing", listingId: id }, "alice")).toMatchObject({
      ok: true,
    });
    expect(store.listings.has(id)).toBe(false);
    expect(store.images).toHaveLength(0);
    expect(store.files.has("f1")).toBe(false);
    expect([...store.conversations.values()][0]!.listingId).toBeNull();
  });
});

describe("addListingImage", () => {
  test("allows three images and rejects (and deletes) the fourth", async () => {
    const id = await createAliceListing();
    for (const fileId of ["a", "b", "c", "d"]) store.addFile(fileId, "alice");
    for (const fileId of ["a", "b", "c"]) {
      expect((await run({ action: "addListingImage", listingId: id, fileId }, "alice")).ok).toBe(
        true,
      );
    }
    expect(
      await run({ action: "addListingImage", listingId: id, fileId: "d" }, "alice"),
    ).toMatchObject({ error: "conflict" });
    expect(store.files.has("d")).toBe(false);
    expect(store.listings.get(id)).toMatchObject({ imageCount: 3, coverImageId: "a" });
    expect(store.files.get("a")!.$permissions).toEqual([]);
  });

  test("rejects someone else's listing or file", async () => {
    const id = await createAliceListing();
    store.addFile("bobs", "bob");
    expect(
      await run({ action: "addListingImage", listingId: id, fileId: "bobs" }, "bob"),
    ).toMatchObject({ error: "not_found" });
    expect(store.files.has("bobs")).toBe(false);
    store.addFile("other", "carol");
    expect(
      await run({ action: "addListingImage", listingId: id, fileId: "other" }, "alice"),
    ).toMatchObject({ error: "not_found" });
    expect(store.files.has("other")).toBe(true);
  });

  test("rejects a file of a member whose id starts with the caller's", async () => {
    store.addUser("ali");
    const created = await run({ action: "createListing", listing }, "ali");
    const listingId = created.ok ? created.id : "";
    expect(store.listings.get(listingId)!.userId).toBe("ali");
    store.addFile("alices", "alice");
    expect(
      await run({ action: "addListingImage", listingId, fileId: "alices" }, "ali"),
    ).toMatchObject({ error: "not_found" });
    expect(store.files.has("alices")).toBe(true);
    expect(store.images).toEqual([]);
  });

  test("rejects non-image mime types", async () => {
    const id = await createAliceListing();
    store.addFile("pdf", "alice", "application/pdf");
    expect(
      await run({ action: "addListingImage", listingId: id, fileId: "pdf" }, "alice"),
    ).toMatchObject({ error: "invalid_request" });
  });
});

describe("photos when something goes wrong or happens at once", () => {
  const add = (listingId: string, fileId: string) => {
    store.addFile(fileId, "alice");
    return run({ action: "addListingImage", listingId, fileId }, "alice");
  };
  const remove = (listingId: string, imageId: string, userId = "alice") =>
    run({ action: "removeListingImage", listingId, imageId }, userId);
  const idOf = (fileId: string) => store.images.find((image) => image.fileId === fileId)!.$id;
  /** The count, rows, files and cover all agree. */
  const expectPhotos = (listingId: string, fileIds: string[]) => {
    expect(store.images.map((image) => image.fileId)).toEqual(fileIds);
    expect([...store.files.keys()].sort()).toEqual([...fileIds].sort());
    expect(store.listings.get(listingId)).toMatchObject({
      imageCount: fileIds.length,
      coverImageId: fileIds[0] ?? null,
    });
  };

  test("four uploads at once: exactly three are saved", async () => {
    const id = await createAliceListing();
    const results = await Promise.all(["a", "b", "c", "d"].map((fileId) => add(id, fileId)));
    expect(results.filter((result) => result.ok)).toHaveLength(3);
    expect(results.find((result) => !result.ok)).toMatchObject({ error: "conflict" });
    expectPhotos(
      id,
      store.images.map((image) => image.fileId),
    );
    expect(store.images).toHaveLength(3);
  });

  test.each(["reserveImageSlot", "lockFile", "createListingImage", "updateListing"] as const)(
    "a failed %s leaves no row, file or taken slot",
    async (step) => {
      const id = await createAliceListing();
      vi.spyOn(store, step).mockRejectedValueOnce(new Error("down"));
      expect(await add(id, "a")).toMatchObject({ error: "internal" });
      expectPhotos(id, []);
      expect((await add(id, "b")).ok).toBe(true);
      expectPhotos(id, ["b"]);
    },
  );

  test("a photo that can't be undone keeps its file and slot", async () => {
    const id = await createAliceListing();
    vi.spyOn(store, "updateListing").mockRejectedValueOnce(new Error("down"));
    vi.spyOn(store, "deleteListingImage").mockRejectedValueOnce(new Error("down"));
    expect((await add(id, "a")).ok).toBe(false);
    expect(store.files.has("a")).toBe(true);
    expect(store.images).toHaveLength(1);
    expect(store.listings.get(id)!.imageCount).toBe(1);
  });

  test("a photo added while the listing is deleted leaves nothing behind", async () => {
    // Before the row is created, and in between the two clean-ups.
    for (const step of ["lockFile", "createListingImage"] as const) {
      const id = await createAliceListing();
      const original = store[step].bind(store) as (...args: unknown[]) => Promise<void>;
      vi.spyOn(store, step).mockImplementationOnce(async (...args: unknown[]) => {
        await run({ action: "deleteListing", listingId: id }, "alice");
        await original(...args);
      });
      expect(await add(id, "late")).toMatchObject({ error: "not_found" });
      expect(store.images).toEqual([]);
      expect(store.files.size).toBe(0);
    }
    const id = await createAliceListing();
    const deleteListing = store.deleteListing.bind(store);
    vi.spyOn(store, "deleteListing").mockImplementationOnce(async (listingId) => {
      await add(id, "late");
      await deleteListing(listingId);
    });
    await run({ action: "deleteListing", listingId: id }, "alice");
    expect(store.images).toEqual([]);
    expect(store.files.size).toBe(0);
  });

  test("removing the cover promotes the next photo and frees a slot", async () => {
    const id = await createAliceListing();
    for (const fileId of ["a", "b", "c"]) await add(id, fileId);
    expect(await remove(id, idOf("a"))).toMatchObject({ ok: true });
    expectPhotos(id, ["b", "c"]);
    await remove(id, idOf("c"));
    expectPhotos(id, ["b"]);
    expect((await add(id, "d")).ok).toBe(true);
    await remove(id, idOf("b"));
    await remove(id, idOf("d"));
    expectPhotos(id, []);
  });

  test("only the owner can remove, and only from the photo's own listing", async () => {
    const id = await createAliceListing();
    const other = await createAliceListing();
    await add(id, "a");
    expect(await remove(id, idOf("a"), "bob")).toMatchObject({ error: "not_found" });
    expect(await remove(other, idOf("a"))).toMatchObject({ error: "not_found" });
    expectPhotos(id, ["a"]);
  });

  test("removing the same photo twice at once frees one slot", async () => {
    const id = await createAliceListing();
    for (const fileId of ["a", "b"]) await add(id, fileId);
    await Promise.all([remove(id, idOf("a")), remove(id, idOf("a"))]);
    expectPhotos(id, ["b"]);
    expect(store.listings.get(id)!.imageCount).toBe(1);
  });

  test("removing every photo at once leaves no cover", async () => {
    const id = await createAliceListing();
    for (const fileId of ["a", "b", "c"]) await add(id, fileId);
    await Promise.all(["a", "b", "c"].map((fileId) => remove(id, idOf(fileId))));
    expectPhotos(id, []);
  });

  test("a failed removal keeps the photo as it was", async () => {
    const id = await createAliceListing();
    for (const fileId of ["a", "b"]) await add(id, fileId);
    vi.spyOn(store, "deleteListingImage").mockRejectedValueOnce(new Error("down"));
    await expect(remove(id, idOf("a"))).rejects.toThrow("down");
    expectPhotos(id, ["a", "b"]);
  });
});

describe("conversations", () => {
  test("rules for starting one", async () => {
    const id = await createAliceListing();
    expect(
      await run({ action: "startConversation", recipientId: "bob", text: "hi" }, "bob"),
    ).toMatchObject({ error: "invalid_request" });
    expect(
      await run({ action: "startConversation", recipientId: "ghost", text: "hi" }, "bob"),
    ).toMatchObject({ error: "invalid_request" });
    expect(
      await run(
        { action: "startConversation", recipientId: "carol", listingId: id, text: "hi" },
        "bob",
      ),
    ).toMatchObject({ error: "invalid_request" });
  });

  test("dedupes in both directions and on a racing insert", async () => {
    const id = await createAliceListing();
    const first = await run(
      { action: "startConversation", recipientId: "alice", listingId: id, text: "hi" },
      "bob",
    );
    expect(first).toMatchObject({ ok: true, created: true });
    const second = await run(
      { action: "startConversation", recipientId: "bob", text: "x" },
      "alice",
    );
    expect(second).toMatchObject({ created: true });
    // Alice owns the listing, so she can't start one about it with bob as the recipient; bob can again.
    const again = await run(
      { action: "startConversation", recipientId: "alice", listingId: id, text: "again" },
      "bob",
    );
    expect(again).toMatchObject({ ok: true, created: false, id: first.ok ? first.id : "" });
    const reverse = await run(
      { action: "startConversation", recipientId: "alice", text: "y" },
      "bob",
    );
    expect(reverse).toMatchObject({ created: false, id: second.ok ? second.id : "" });

    const racer = {
      ...[...store.conversations.values()][0]!,
      $id: "racer",
      pairKey: "alice:carol:none",
    };
    store.beforeCommit = async () => void store.conversations.set(racer.$id, racer);
    expect(
      await run({ action: "startConversation", recipientId: "alice", text: "z" }, "carol"),
    ).toMatchObject({ id: "racer", created: false });
  });

  test("a new thread is unread for the recipient even within one millisecond", async () => {
    deps.now = () => new Date(clock);
    const started = await run(
      { action: "startConversation", recipientId: "alice", text: "hi" },
      "bob",
    );
    const thread = () => store.conversations.get(started.ok ? started.id : "")!;
    expect(isConversationUnread(thread(), "alice")).toBe(true);
    expect(isConversationUnread(thread(), "bob")).toBe(false);

    await run({ action: "markRead", conversationId: thread().$id }, "alice");
    expect(isConversationUnread(thread(), "alice")).toBe(false);
  });

  test("unread state and participant checks", async () => {
    const id = await createAliceListing();
    const started = await run(
      { action: "startConversation", recipientId: "alice", listingId: id, text: "hi" },
      "bob",
    );
    const conversationId = started.ok ? started.id : "";
    expect(store.conversations.get(conversationId)).toMatchObject({
      lastSenderId: "bob",
      lastMessageText: "hi",
    });

    expect(
      await run({ action: "sendMessage", conversationId, text: "spy" }, "carol"),
    ).toMatchObject({ error: "forbidden" });
    expect(await run({ action: "markRead", conversationId }, "carol")).toMatchObject({
      error: "forbidden",
    });

    const unread = () => isConversationUnread(store.conversations.get(conversationId)!, "alice");
    expect(unread()).toBe(true);
    await run({ action: "markRead", conversationId }, "alice");
    expect(unread()).toBe(false);

    await run({ action: "sendMessage", conversationId, text: "reply" }, "alice");
    expect(unread()).toBe(false);
    expect(store.messages.map((message) => message.participantIds)).toEqual([
      ["bob", "alice"],
      ["bob", "alice"],
    ]);
  });
});

describe("profiles and shops", () => {
  test("ensureProfile creates the profile, then follows account name changes", async () => {
    expect(await run({ action: "ensureProfile" }, "alice")).toMatchObject({
      ok: true,
      created: true,
    });
    expect(store.profiles.get("alice")).toMatchObject({ name: "alice", avatarUrl: null });
    expect(await run({ action: "ensureProfile" }, "alice")).toMatchObject({ created: false });

    store.profiles.set("alice", { ...store.profiles.get("alice")!, avatarUrl: "https://avatar" });
    store.users.set("alice", { name: "Alice T." });
    await run({ action: "ensureProfile" }, "alice");
    expect(store.profiles.get("alice")).toMatchObject({
      name: "Alice T.",
      avatarUrl: "https://avatar",
    });
  });

  test("ensureProfile leaves a new email account unnamed until it picks a name", async () => {
    store.users.set("carol", { name: "" });
    await run({ action: "ensureProfile" }, "carol");
    expect(store.profiles.get("carol")).toMatchObject({ name: null, avatarUrl: null });
  });

  test("deleteShop is admin-only (404) and clears preferred shops", async () => {
    store.addShop("s1");
    const id = (
      await run(
        { action: "createListing", listing: { ...listing, preferredShopId: "s1" } },
        "alice",
      )
    ).ok
      ? [...store.listings.keys()][0]!
      : "";
    expect(await run({ action: "deleteShop", shopId: "s1" }, "alice")).toMatchObject({
      error: "not_found",
    });
    store.admins.add("alice");
    expect(await run({ action: "deleteShop", shopId: "s1" }, "alice")).toMatchObject({ ok: true });
    expect(store.listings.get(id)!.preferredShopId).toBeNull();
    expect(store.shops.size).toBe(0);
  });
});

describe("BoardGameGeek collection", () => {
  test("setBggUsername links the account with collection counts", async () => {
    expect(await run({ action: "setBggUsername", username: " jane_doe " }, "alice")).toEqual({
      ok: true,
      id: "alice",
    });
    expect(deps.fetchCollection).toHaveBeenCalledWith("jane_doe");
    expect(store.bggAccounts.get("alice")).toMatchObject({
      username: "jane_doe",
      ownedCount: 4,
      forTradeCount: 3,
      syncedAt: expect.any(String),
    });
  });

  test("setBggUsername rejects an unknown username and keeps the old link", async () => {
    await run({ action: "setBggUsername", username: "jane" }, "alice");
    deps.fetchCollection = vi.fn(async () => {
      throw new BggUserNotFoundError("BoardGameGeek doesn't know that username.");
    });
    expect(await run({ action: "setBggUsername", username: "nobody" }, "alice")).toMatchObject({
      ok: false,
      error: "not_found",
    });
    expect(store.bggAccounts.get("alice")!.username).toBe("jane");
  });

  test("setBggUsername validates the username and null unlinks", async () => {
    expect(() =>
      gtcActionSchema.parse({ action: "setBggUsername", username: "<script>" }),
    ).toThrow();
    await run({ action: "setBggUsername", username: "jane" }, "alice");
    await run({ action: "setBggUsername", username: null }, "alice");
    expect(store.bggAccounts.has("alice")).toBe(false);
  });

  test("refreshBggCollection needs a link and refetches at most once a minute", async () => {
    expect(await run({ action: "refreshBggCollection" }, "alice")).toMatchObject({
      error: "not_found",
    });
    await run({ action: "setBggUsername", username: "jane" }, "alice");
    deps.fetchCollection = vi.fn(async () => [item("1")]);
    await run({ action: "refreshBggCollection" }, "alice");
    expect(deps.fetchCollection).not.toHaveBeenCalled();
    clock += 60_000;
    await run({ action: "refreshBggCollection" }, "alice");
    expect(deps.fetchCollection).toHaveBeenCalledTimes(1);
    expect(store.bggAccounts.get("alice")).toMatchObject({ ownedCount: 1, forTradeCount: 0 });
  });

  test("BGG still preparing the collection is a retryable conflict", async () => {
    deps.fetchCollection = vi.fn(async () => {
      throw new BggNotReadyError("Try again in a minute.");
    });
    expect(await run({ action: "setBggUsername", username: "jane" }, "alice")).toEqual({
      ok: false,
      error: "conflict",
      message: "Try again in a minute.",
    });
  });

  test("listBggTrades returns each For Trade game once and flags listed ones", async () => {
    expect(await run({ action: "listBggTrades" }, "alice")).toMatchObject({ error: "not_found" });
    await run({ action: "setBggUsername", username: "jane" }, "alice");
    const listingId = await createAliceListing();
    const result = await run({ action: "listBggTrades" }, "alice");
    expect(result).toEqual({
      ok: true,
      id: "alice",
      trades: [
        {
          gameId: "5",
          name: "Acquire",
          year: 2020,
          imageUrl: null,
          comment: null,
          alreadyListed: false,
          listingId: null,
        },
        {
          gameId: "13",
          name: "Game 13",
          year: 2020,
          imageUrl: null,
          comment: "Like new",
          alreadyListed: true,
          listingId,
        },
      ],
    });
  });

  describe("when the link changes while BGG is asked", () => {
    /** Links "jane", then runs the action with `change` happening before BGG answers for her. */
    const runDuring = async (
      action: "refreshBggCollection" | "listBggTrades",
      change: string | null,
    ) => {
      await run({ action: "setBggUsername", username: "jane" }, "alice");
      clock += 60_000;
      deps.fetchCollection = vi.fn(async (username) => {
        if (username !== "jane") return [item("1")];
        await run({ action: "setBggUsername", username: change }, "alice");
        return collection;
      });
      return run({ action }, "alice");
    };

    test("refreshBggCollection keeps the new account and its counts", async () => {
      expect(await runDuring("refreshBggCollection", "sam")).toEqual({ ok: true, id: "alice" });
      expect(store.bggAccounts.get("alice")).toMatchObject({
        username: "sam",
        ownedCount: 1,
        forTradeCount: 0,
      });
    });

    test("refreshBggCollection doesn't link an unlinked account again", async () => {
      expect(await runDuring("refreshBggCollection", null)).toEqual({ ok: true, id: "alice" });
      expect(store.bggAccounts.has("alice")).toBe(false);
    });

    test("listBggTrades keeps the new account and doesn't offer the old one's games", async () => {
      const result = await runDuring("listBggTrades", "sam");
      expect(store.bggAccounts.get("alice")).toMatchObject({ username: "sam", ownedCount: 1 });
      expect(result).toEqual({
        ok: false,
        error: "conflict",
        message: "Your linked BoardGameGeek account changed. Try again to get its games.",
      });
    });

    test("listBggTrades doesn't link an unlinked account again", async () => {
      const result = await runDuring("listBggTrades", null);
      expect(store.bggAccounts.has("alice")).toBe(false);
      expect(result).toMatchObject({ error: "not_found" });
    });
  });

  test("a completed listing does not count as already listed", async () => {
    await run({ action: "setBggUsername", username: "jane" }, "alice");
    const id = await createAliceListing();
    await run({ action: "completeListing", listingId: id, conversationId: null }, "alice");
    const result = await run({ action: "listBggTrades" }, "alice");
    expect(result.ok && result.trades?.find((t) => t.gameId === "13")?.alreadyListed).toBe(false);
  });
});
