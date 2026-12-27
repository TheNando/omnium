import { beforeEach, describe, expect, test, vi } from "vite-plus/test";

const listRows = vi.fn();
vi.mock("../src/client.ts", () => ({ appwrite: () => ({ tables: { listRows } }) }));

const { listInboxThreads } = await import("../src/gtc.ts");

const base = { $createdAt: "2026-12-01T00:00:00.000Z", $updatedAt: "2026-12-01T00:00:00.000Z" };
const conversation = (id: string, listingId: string | null, more: object = {}) => ({
  ...base,
  $id: id,
  participantIds: ["me", "them"],
  senderId: "them",
  recipientId: "me",
  listingId,
  listingGameName: "Temporum",
  pairKey: id,
  lastMessageText: null,
  lastMessageAt: null,
  lastSenderId: null,
  senderLastReadAt: base.$createdAt,
  recipientLastReadAt: base.$createdAt,
  ...more,
});
const listing = {
  ...base,
  $id: "l1",
  userId: "me",
  gameId: "g1",
  description: null,
  condition: "new",
  price: 1500,
  status: "open",
  preferredShopId: null,
  gameName: "Temporum",
  gameYear: null,
  gameImageFileId: null,
  minPlayers: null,
  maxPlayers: null,
  minPlaytime: null,
  maxPlaytime: null,
  weight: null,
  rating: null,
  adjustedRating: null,
  categoryIds: [],
  mechanicIds: [],
  coverImageId: null,
  imageCount: 0,
};

describe("listInboxThreads", () => {
  let rows: Record<string, unknown[] | Error>;
  beforeEach(() => {
    rows = {
      conversations: [
        conversation("open", "l1"),
        conversation("missing", "l2"),
        conversation("deleted", null),
      ],
      listings: [listing],
    };
    listRows.mockReset().mockImplementation(async ({ tableId }: { tableId: string }) => {
      const result = rows[tableId] ?? [];
      if (result instanceof Error) throw result;
      return { rows: result };
    });
  });
  const statuses = async () =>
    Object.fromEntries(
      (await listInboxThreads("me")).map((t) => [t.$id, t.listing && t.listing.status]),
    );

  test("adds each listing, and null for the ones that are gone", async () => {
    expect(await statuses()).toEqual({ open: "open", missing: null, deleted: null });
  });

  test("keeps the conversations when the listings don't load", async () => {
    rows["listings"] = new Error("offline");
    expect(await statuses()).toEqual({ open: undefined, missing: undefined, deleted: null });
  });

  test("fails when the conversations don't load", async () => {
    rows["conversations"] = new Error("offline");
    await expect(listInboxThreads("me")).rejects.toThrow("offline");
  });
});
