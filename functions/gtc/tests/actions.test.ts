import { beforeEach, describe, expect, test, vi } from "vite-plus/test";
import { gtcActionSchema, type GtcAction } from "@omnium/schemas";
import { runAction, type Deps } from "../src/actions.ts";
import { FakeStore, makeGame } from "./fakeStore.ts";
import type { GamePageData } from "../src/bgg/gameInfo.ts";

let store: FakeStore;
let deps: Deps;
let clock: number;
let ids: number;

const run = (action: GtcAction, userId: string) =>
  runAction(deps, gtcActionSchema.parse(action), userId);

const bggInfo: GamePageData = {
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
    newId: () => `id${ids++}`,
    now: () => new Date((clock += 1000)),
    logError: vi.fn(),
  };
  store.addUser("alice");
  store.addUser("bob");
  store.addUser("carol");
  store.games.set("13", makeGame("13"));
});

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

  test("rejects non-image mime types", async () => {
    const id = await createAliceListing();
    store.addFile("pdf", "alice", "application/pdf");
    expect(
      await run({ action: "addListingImage", listingId: id, fileId: "pdf" }, "alice"),
    ).toMatchObject({ error: "invalid_request" });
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
    store.raceOnCreateConversation = racer;
    expect(
      await run({ action: "startConversation", recipientId: "alice", text: "z" }, "carol"),
    ).toMatchObject({ id: "racer", created: false });
  });

  test("unread state, hasUnread on the listing, and participant checks", async () => {
    const id = await createAliceListing();
    const started = await run(
      { action: "startConversation", recipientId: "alice", listingId: id, text: "hi" },
      "bob",
    );
    const conversationId = started.ok ? started.id : "";
    expect(store.listings.get(id)!.hasUnread).toBe(true);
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

    await run({ action: "markRead", conversationId }, "alice");
    expect(store.listings.get(id)!.hasUnread).toBe(false);

    await run({ action: "sendMessage", conversationId, text: "reply" }, "alice");
    expect(store.listings.get(id)!.hasUnread).toBe(false);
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
