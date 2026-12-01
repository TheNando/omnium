import { expect, test } from "vite-plus/test";
import { GTC_TABLES } from "@omnium/schemas";
import { RANKS_CSV_HEADER } from "../src/ranks.ts";
import { runImport, type RunDeps } from "../src/run.ts";

type Row = Record<string, unknown> & { $id: string };

function fakeDeps(options: { csv?: string; admin?: boolean; fileExists?: boolean } = {}) {
  const tables = new Map<string, Map<string, Row>>();
  const table = (id: string) => {
    if (!tables.has(id)) tables.set(id, new Map());
    return tables.get(id)!;
  };
  const statuses: string[] = [];
  const upserted: Row[] = [];
  const deleted: string[] = [];
  let fileExists = options.fileExists ?? true;
  const notFound = () => Object.assign(new Error("not found"), { code: 404 });
  const deps: RunDeps = {
    db: {
      async getRow({ tableId, rowId }) {
        const row = table(tableId).get(rowId);
        if (!row) throw notFound();
        return row;
      },
      async upsertRow({ tableId, rowId, data }) {
        if (tableId === GTC_TABLES.rankImports && typeof data["status"] === "string")
          statuses.push(data["status"]);
        table(tableId).set(rowId, { ...table(tableId).get(rowId), ...data, $id: rowId });
      },
      async updateRow({ tableId, rowId, data }) {
        const row = table(tableId).get(rowId);
        if (!row) throw notFound();
        if (tableId === GTC_TABLES.rankImports && typeof data["status"] === "string")
          statuses.push(data["status"]);
        table(tableId).set(rowId, { ...row, ...data });
      },
      async listRows({ tableId }) {
        if (tableId === GTC_TABLES.rankImports) {
          return { rows: [...table(tableId).values()].filter((r) => r["status"] === "running") };
        }
        return { rows: [...table(tableId).values()] };
      },
      async upsertRows({ tableId, rows }) {
        for (const row of rows) {
          upserted.push(row as Row);
          table(tableId).set(String(row["$id"]), row as Row);
        }
      },
    },
    storage: {
      async getFile() {
        if (!fileExists) throw notFound();
        return { name: "ranks.csv", sizeOriginal: 123 };
      },
      async getFileDownload() {
        if (!fileExists) throw notFound();
        return new TextEncoder().encode(options.csv ?? "").buffer as ArrayBuffer;
      },
      async deleteFile({ fileId }) {
        if (!fileExists) throw notFound();
        fileExists = false;
        deleted.push(fileId);
      },
    },
    teams: {
      async listMemberships() {
        return { total: options.admin === false ? 0 : 1 };
      },
    },
    log: () => undefined,
    now: () => new Date("2026-01-01T00:00:00.000Z"),
  };
  const importRow = (id: string) => table(GTC_TABLES.rankImports).get(id);
  return { deps, statuses, upserted, deleted, importRow, table };
}

const goodCsv = `${RANKS_CSV_HEADER}
224517,"Brass: Birmingham",2018,1,8.39347,8.56331,58846,0,,,,,,1,,
42,Other,,5,,7.5,10,1,,,,,,,,
`;

test("imports from storage and moves pending -> running -> succeeded", async () => {
  const fake = fakeDeps({ csv: goodCsv });
  const result = await runImport(fake.deps, { fileId: "f1", userId: "u1" });
  expect(result).toEqual({
    status: 200,
    body: { ok: true, rowsTotal: 2, listingsRefreshed: 0 },
  });
  expect(fake.statuses).toEqual(["pending", "running", "succeeded"]);
  expect(fake.upserted.map((row) => row.$id)).toEqual(["224517", "42"]);
  expect(fake.importRow("f1")).toMatchObject({
    fileName: "ranks.csv",
    fileSize: 123,
    requestedBy: "u1",
    rowsTotal: 2,
    rowsUpserted: 2,
    listingsRefreshed: 0,
    error: null,
    startedAt: "2026-01-01T00:00:00.000Z",
    finishedAt: "2026-01-01T00:00:00.000Z",
  });
  expect(fake.deleted).toEqual(["f1"]);
});

test("a bad header fails without upserting and deletes the file", async () => {
  const fake = fakeDeps({ csv: "id,name\n1,x" });
  const result = await runImport(fake.deps, { fileId: "f1", userId: "u1" });
  expect(result.status).toBe(400);
  expect(fake.upserted).toEqual([]);
  expect(fake.statuses).toEqual(["pending", "running", "failed"]);
  expect(String(fake.importRow("f1")?.["error"])).toContain("Line 1");
  expect(fake.deleted).toEqual(["f1"]);
});

test("a bad row reports its line and nothing is upserted", async () => {
  const fake = fakeDeps({ csv: `${goodCsv}abc,x,,,,,,0\n` });
  await runImport(fake.deps, { fileId: "f1", userId: "u1" });
  expect(fake.upserted).toEqual([]);
  expect(fake.importRow("f1")).toMatchObject({
    status: "failed",
    error: "Line 4: id must be a positive integer",
  });
  expect(fake.deleted).toEqual(["f1"]);
});

test("non-admins and missing users get 403, no row, and the file is deleted", async () => {
  for (const [admin, userId] of [
    [false, "u1"],
    [true, undefined],
  ] as const) {
    const fake = fakeDeps({ csv: goodCsv, admin });
    const result = await runImport(fake.deps, { fileId: "f1", userId });
    expect(result.status).toBe(403);
    expect(fake.importRow("f1")).toBeUndefined();
    expect(fake.deleted).toEqual(["f1"]);
    expect(fake.upserted).toEqual([]);
  }
});

test("a missing file is a 404", async () => {
  const fake = fakeDeps({ fileExists: false });
  const result = await runImport(fake.deps, { fileId: "f1", userId: "u1" });
  expect(result.status).toBe(404);
  expect(fake.importRow("f1")).toBeUndefined();
});

test("a retry resets an existing failed row", async () => {
  const fake = fakeDeps({ csv: goodCsv });
  fake.table(GTC_TABLES.rankImports).set("f1", {
    $id: "f1",
    status: "failed",
    error: "old",
    rowsTotal: 9,
  });
  await runImport(fake.deps, { fileId: "f1", userId: "u1" });
  expect(fake.statuses).toEqual(["pending", "running", "succeeded"]);
  expect(fake.importRow("f1")).toMatchObject({ status: "succeeded", error: null, rowsTotal: 2 });
});

test("rejects a concurrent import with 409", async () => {
  const fake = fakeDeps({ csv: goodCsv });
  fake.table(GTC_TABLES.rankImports).set("other", {
    $id: "other",
    status: "running",
    startedAt: "2025-12-31T23:55:00.000Z",
  });
  const result = await runImport(fake.deps, { fileId: "f1", userId: "u1" });
  expect(result.status).toBe(409);
  expect(fake.upserted).toEqual([]);
  expect(fake.importRow("f1")).toMatchObject({
    status: "failed",
    error: "Another import is already running.",
    fileName: "ranks.csv",
    requestedBy: "u1",
    finishedAt: "2026-01-01T00:00:00.000Z",
  });
  expect(fake.importRow("other")).toMatchObject({ status: "running" });
  expect(fake.deleted).toEqual(["f1"]);
});

test("a stale running import does not block a new one", async () => {
  const fake = fakeDeps({ csv: goodCsv });
  fake.table(GTC_TABLES.rankImports).set("other", {
    $id: "other",
    status: "running",
    startedAt: "2025-01-01T00:00:00.000Z",
  });
  const result = await runImport(fake.deps, { fileId: "f1", userId: "u1" });
  expect(result.status).toBe(200);
});
