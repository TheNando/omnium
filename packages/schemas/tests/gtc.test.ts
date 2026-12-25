import { describe, expect, test } from "vite-plus/test";
import {
  conversationPairKey,
  createListingInputSchema,
  gtcActionSchema,
  isConversationUnread,
  RANKS_CSV_COLUMNS,
  rankImportSchema,
  ranksCsvHeaderSchema,
  ranksCsvRowSchema,
  rankGameSearch,
  shopInputSchema,
  updateListingInputSchema,
  type Conversation,
} from "../src/gtc.ts";

describe("listing input", () => {
  const base = { gameId: 13, condition: "good", price: 1500, status: "open" };
  test("accepts and normalizes", () => {
    expect(createListingInputSchema.parse({ ...base, description: "  " })).toMatchObject({
      gameId: "13",
      description: null,
      preferredShopId: null,
    });
  });
  test("rejects bad price, condition and long descriptions", () => {
    expect(createListingInputSchema.safeParse({ ...base, price: -1 }).success).toBe(false);
    expect(createListingInputSchema.safeParse({ ...base, price: 10_000_001 }).success).toBe(false);
    expect(createListingInputSchema.safeParse({ ...base, price: 1.5 }).success).toBe(false);
    expect(createListingInputSchema.safeParse({ ...base, condition: "mint" }).success).toBe(false);
    expect(
      createListingInputSchema.safeParse({ ...base, description: "x".repeat(5001) }).success,
    ).toBe(false);
  });
  test("update needs at least one field", () => {
    expect(updateListingInputSchema.safeParse({}).success).toBe(false);
    expect(updateListingInputSchema.safeParse({ price: 0 }).success).toBe(true);
  });
  test("update tells emptied text (null) from omitted text", () => {
    expect(updateListingInputSchema.parse({ description: " " })).toEqual({ description: null });
    expect(updateListingInputSchema.parse({ price: 0 })).not.toHaveProperty("description");
  });
});

describe("shop input", () => {
  test("requires name and city, and lat/lng together", () => {
    expect(shopInputSchema.safeParse({ name: "A", city: "" }).success).toBe(false);
    expect(shopInputSchema.safeParse({ name: "A", city: "B", latitude: 1 }).success).toBe(false);
    expect(
      shopInputSchema.safeParse({ name: "A", city: "B", latitude: 91, longitude: 0 }).success,
    ).toBe(false);
    expect(
      shopInputSchema.parse({ name: "A", city: "B", latitude: "1", longitude: 2 }),
    ).toMatchObject({
      latitude: 1,
      longitude: 2,
      state: null,
    });
  });
});

describe("actions", () => {
  test("message text is 1-5000 chars", () => {
    const send = (text: string) =>
      gtcActionSchema.safeParse({ action: "sendMessage", conversationId: "c", text }).success;
    expect(send(" ")).toBe(false);
    expect(send("x".repeat(5000))).toBe(true);
    expect(send("x".repeat(5001))).toBe(false);
  });
});

test("pairKey is direction independent and handles no listing", () => {
  expect(conversationPairKey("b", "a", "l")).toBe(conversationPairKey("a", "b", "l"));
  expect(conversationPairKey("a", "b", null)).toBe("a:b:none");
});

test("unread", () => {
  const conversation = {
    senderId: "a",
    recipientId: "b",
    lastSenderId: "a",
    lastMessageAt: "2026-01-02T00:00:00.000Z",
    senderLastReadAt: "2026-01-02T00:00:00.000Z",
    recipientLastReadAt: "2026-01-01T00:00:00.000Z",
  } as Conversation;
  expect(isConversationUnread(conversation, "b")).toBe(true);
  expect(isConversationUnread(conversation, "a")).toBe(false);
});

test("game search ranks exact, then prefix", () => {
  const games = ["Catan Junior", "Star Catan", "Catan", "Azul"].map((name) => ({ name }));
  expect(rankGameSearch(games, "catan", 25).map((game) => game.name)).toEqual([
    "Catan",
    "Catan Junior",
    "Star Catan",
  ]);
});

describe("rank imports", () => {
  const row = {
    $id: "f1",
    $createdAt: "t",
    $updatedAt: "t",
    fileId: "f1",
    fileName: "ranks.csv",
    fileSize: 10,
    status: "running",
    requestedBy: "u1",
    rowsTotal: null,
    rowsUpserted: null,
    listingsRefreshed: null,
    error: null,
    startedAt: "t",
    finishedAt: null,
  };
  test("parses an import row", () => {
    expect(rankImportSchema.parse(row).status).toBe("running");
    expect(rankImportSchema.safeParse({ ...row, status: "done" }).success).toBe(false);
  });

  test("header must match the export exactly", () => {
    expect(ranksCsvHeaderSchema.safeParse([...RANKS_CSV_COLUMNS]).success).toBe(true);
    expect(ranksCsvHeaderSchema.safeParse(["id", "name"]).success).toBe(false);
    const swapped = [...RANKS_CSV_COLUMNS];
    [swapped[0], swapped[1]] = [swapped[1], swapped[0]];
    expect(ranksCsvHeaderSchema.safeParse(swapped).success).toBe(false);
  });

  const csvRow = {
    id: "0042",
    name: " Catan ",
    yearpublished: "1995",
    average: "7.1",
    bayesaverage: "",
    is_expansion: "0",
  };
  test("parses a valid row", () => {
    expect(ranksCsvRowSchema.parse(csvRow)).toEqual({
      id: "42",
      name: "Catan",
      yearpublished: 1995,
      average: 7.1,
      bayesaverage: null,
      is_expansion: "0",
    });
  });

  test.each([
    ["id", "abc", "id must be a positive integer"],
    ["id", "0", "id must be a positive integer"],
    ["id", "99999999999999999999", "id must be a positive integer"],
    ["name", "  ", "name is required"],
    ["yearpublished", "x", "yearpublished must be a number"],
    ["average", "x", "average must be a number"],
    ["bayesaverage", "x", "bayesaverage must be a number"],
    ["is_expansion", "2", "is_expansion must be 0 or 1"],
  ])("rejects invalid %s %j", (field, value, message) => {
    const result = ranksCsvRowSchema.safeParse({ ...csvRow, [field]: value });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.message).toBe(message);
  });
});
