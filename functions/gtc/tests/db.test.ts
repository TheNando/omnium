import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { Query } from "node-appwrite";
import { afterEach, beforeEach, expect, test } from "vite-plus/test";
import { createClient, createStore } from "../src/db.ts";
import { ConflictError, type Store, type Write } from "../src/store.ts";

/** How the stand-in for Appwrite answers each request, by method and path. */
let answers: Record<string, [status: number, body: object]>;
/** Answers given first, in order, before the one in `answers`. */
let firstAnswers: [status: number, body: object][];
let requests: { route: string; body: unknown }[];
let server: Server;
let store: Store;

beforeEach(async () => {
  requests = [];
  firstAnswers = [];
  answers = {
    "POST /tablesdb/transactions": [201, { $id: "tx" }],
    "POST /tablesdb/transactions/tx/operations": [201, { $id: "tx" }],
    "PATCH /tablesdb/transactions/tx": [200, { $id: "tx", status: "committed" }],
  };
  server = createServer(async (req, res) => {
    let text = "";
    for await (const chunk of req) text += String(chunk);
    const route = `${req.method} ${req.url!.replace("/v1", "")}`;
    requests.push({ route, body: text ? JSON.parse(text) : null });
    const [status, body] = firstAnswers.shift() ??
      answers[route] ?? [404, { message: `No answer for ${route}` }];
    res.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(body));
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  store = createStore(createClient(`http://127.0.0.1:${port}/v1`, "test", "key"));
});
afterEach(() => {
  server.closeAllConnections();
  server.close();
});

const writes: Write[] = [
  {
    create: "listingDeals",
    id: "l1",
    data: {
      kind: "elsewhere",
      sellerId: "alice",
      buyerId: null,
      conversationId: null,
      offerVersion: null,
      amount: null,
      completedAt: null,
    },
    readers: ["alice"],
  },
  { update: "listings", id: "l1", data: { status: "complete" } },
  { delete: "listingDeals", id: "l2" },
];
const commitAnswer = (status: number, transaction?: string) => {
  answers["PATCH /tablesdb/transactions/tx"] = [status, { message: "Server Error", code: status }];
  if (transaction) {
    answers["GET /tablesdb/transactions/tx"] = [200, { $id: "tx", status: transaction }];
  }
};

test("commit stages everything in one call, then commits", async () => {
  await store.commit(writes);
  expect(requests.map((request) => request.route)).toEqual([
    "POST /tablesdb/transactions",
    "POST /tablesdb/transactions/tx/operations",
    "PATCH /tablesdb/transactions/tx",
  ]);
  const row = { databaseId: "gtc", tableId: "listingDeals" };
  expect(requests[1]!.body).toEqual({
    operations: [
      {
        ...row,
        action: "create",
        rowId: "l1",
        data: expect.objectContaining({
          kind: "elsewhere",
          $permissions: ['read("user:alice")'],
        }),
      },
      {
        databaseId: "gtc",
        tableId: "listings",
        action: "update",
        rowId: "l1",
        data: { status: "complete" },
      },
      { ...row, action: "delete", rowId: "l2" },
    ],
  });
  expect(requests[2]!.body).toEqual({ commit: true });
});

test.each([
  ["409", 409, undefined],
  ["500 that failed", 500, "failed"],
  ["500 with an unknown outcome", 500, undefined],
])("a commit refused with a %s is a conflict", async (_, status, transaction) => {
  commitAnswer(status, transaction);
  await expect(store.commit(writes)).rejects.toBeInstanceOf(ConflictError);
});

test("a commit that was saved despite an error answer is a success", async () => {
  commitAnswer(500, "committed");
  await store.commit(writes);
});

test("changing a row that is gone is a conflict; other staging errors are not", async () => {
  const staging = "POST /tablesdb/transactions/tx/operations";
  answers[staging] = [404, { message: "Row not found", code: 404 }];
  await expect(store.commit(writes)).rejects.toBeInstanceOf(ConflictError);
  answers[staging] = [401, { message: "Missing scope", code: 401 }];
  await expect(store.commit(writes)).rejects.not.toBeInstanceOf(ConflictError);
  expect(requests.some((request) => request.route.startsWith("PATCH"))).toBe(false);
});

test("refuses more than 100 writes before sending anything", async () => {
  await expect(store.commit(Array.from({ length: 101 }, () => writes[1]!))).rejects.toThrow("101");
  expect(requests).toEqual([]);
});

const slot = "PATCH /tablesdb/gtc/tables/listings/rows/l1/imageCount";
const refusal = (code: number, type: string): [number, object] => [
  code,
  { message: type, code, type },
];

test("a slot is only reported full for Appwrite's limit error", async () => {
  answers[`${slot}/increment`] = [200, { $id: "l1" }];
  expect(await store.reserveImageSlot("l1", 3)).toBe(true);
  expect(requests[0]!.body).toEqual({ value: 1, max: 3 });
  answers[`${slot}/increment`] = refusal(400, "column_limit_exceeded");
  expect(await store.reserveImageSlot("l1", 3)).toBe(false);
  answers[`${slot}/increment`] = refusal(400, "general_argument_invalid");
  await expect(store.reserveImageSlot("l1", 3)).rejects.toThrow("general_argument_invalid");
});

test("taking or freeing a slot tries again when the row was busy", async () => {
  const busy = refusal(409, "row_update_conflict");
  answers[`${slot}/increment`] = [200, { $id: "l1" }];
  answers[`${slot}/decrement`] = [200, { $id: "l1" }];
  firstAnswers = [busy, busy];
  expect(await store.reserveImageSlot("l1", 3)).toBe(true);
  firstAnswers = [busy];
  await store.releaseImageSlot("l1");
  expect(requests).toHaveLength(5);
  answers[`${slot}/increment`] = busy;
  await expect(store.reserveImageSlot("l1", 3)).rejects.toThrow("row_update_conflict");
});

test("freeing a slot of a deleted listing is fine", async () => {
  answers[`${slot}/decrement`] = refusal(404, "row_not_found");
  await store.releaseImageSlot("l1");
});

test("deleting an image row says whether it was still there", async () => {
  const route = "DELETE /tablesdb/gtc/tables/listingImages/rows/i1";
  answers[route] = [200, {}];
  expect(await store.deleteListingImage("i1")).toBe(true);
  answers[route] = refusal(404, "row_not_found");
  expect(await store.deleteListingImage("i1")).toBe(false);
});

test("BGG counts are only saved for the account they came from", async () => {
  const route = "PATCH /tablesdb/gtc/tables/bggAccounts/rows";
  const counts = { ownedCount: 4, forTradeCount: 3, syncedAt: "2026-06-01T00:00:00.000Z" };
  answers[route] = [200, { total: 1, rows: [{ $id: "alice" }] }];
  expect(await store.updateBggCounts("alice", "jane", counts)).toBe(true);
  expect(requests).toEqual([
    {
      route,
      body: {
        data: counts,
        queries: [Query.equal("$id", ["alice"]), Query.equal("username", ["jane"])],
      },
    },
  ]);
  answers[route] = [200, { total: 0, rows: [] }];
  expect(await store.updateBggCounts("alice", "jane", counts)).toBe(false);
});

test("a picture is only replaced while the profile still has the one that was read", async () => {
  const route = "PATCH /tablesdb/gtc/tables/profiles/rows";
  answers[route] = [200, { total: 1, rows: [] }];
  expect(await store.replaceAvatarUrl("alice", "a", "b")).toBe(true);
  expect(requests[0]!.body).toEqual({
    data: { avatarUrl: "b" },
    queries: [Query.equal("$id", ["alice"]), Query.equal("avatarUrl", ["a"])],
  });
  answers[route] = [200, { total: 0, rows: [] }];
  expect(await store.replaceAvatarUrl("alice", null, "b")).toBe(false);
  expect(requests[1]!.body).toMatchObject({
    queries: [Query.equal("$id", ["alice"]), Query.isNull("avatarUrl")],
  });
});

test("pictures are read, claimed and deleted in their own bucket", async () => {
  const path = "/storage/buckets/profile-pictures/files/p1";
  const file = { $id: "p1", $permissions: ['delete("user:alice")'], mimeType: "image/png" };
  answers[`GET ${path}`] = [200, { ...file, name: "photo.png" }];
  answers[`PUT ${path}`] = [200, file];
  expect(await store.getPicture("p1")).toEqual(file);
  await store.claimPicture("p1", "alice");
  expect(requests[1]!.body).toEqual({ permissions: ['read("user:alice")'] });
  // Already gone is fine.
  answers[`DELETE ${path}`] = refusal(404, "storage_file_not_found");
  await store.deletePicture("p1");
});
