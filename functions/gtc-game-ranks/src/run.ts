import { Query } from "node-appwrite";
import {
  GTC_ADMIN_TEAM_ID,
  GTC_BUCKETS,
  GTC_DATABASE_ID,
  GTC_TABLES,
  RANK_IMPORT_STALE_MS,
} from "@omnium/schemas";
import { parseGameRanksCsv, RanksCsvError } from "./ranks.ts";
import { loadGameRanks, resyncListings } from "./load.ts";

const databaseId = GTC_DATABASE_ID;
const tableId = GTC_TABLES.rankImports;
const bucketId = GTC_BUCKETS.ranksUploads;
const MAX_ERROR_LENGTH = 2000;

type Row = Record<string, unknown> & { $id: string };

/** The subset of the node-appwrite services the import uses, so tests can pass fakes. */
export type RunDeps = {
  db: {
    getRow(args: { databaseId: string; tableId: string; rowId: string }): Promise<Row>;
    upsertRow(args: {
      databaseId: string;
      tableId: string;
      rowId: string;
      data: Record<string, unknown>;
    }): Promise<unknown>;
    updateRow(args: {
      databaseId: string;
      tableId: string;
      rowId: string;
      data: Record<string, unknown>;
    }): Promise<unknown>;
    listRows(args: {
      databaseId: string;
      tableId: string;
      queries?: string[];
    }): Promise<{ rows: Row[] }>;
    upsertRows(args: {
      databaseId: string;
      tableId: string;
      rows: Record<string, unknown>[];
    }): Promise<unknown>;
  };
  storage: {
    getFile(args: {
      bucketId: string;
      fileId: string;
    }): Promise<{ name: string; sizeOriginal: number }>;
    getFileDownload(args: { bucketId: string; fileId: string }): Promise<ArrayBuffer>;
    deleteFile(args: { bucketId: string; fileId: string }): Promise<unknown>;
  };
  teams: {
    listMemberships(args: { teamId: string; queries?: string[] }): Promise<{ total: number }>;
  };
  log: (message: string) => void;
  now?: () => Date;
};

export type RunResult =
  | { status: 200; body: { ok: true; rowsTotal: number; listingsRefreshed: number } }
  | { status: 400 | 403 | 404 | 409 | 500; body: { ok: false; message: string } };

const isNotFound = (cause: unknown) =>
  typeof cause === "object" && cause !== null && (cause as { code?: unknown }).code === 404;

async function isAdmin(deps: RunDeps, userId: string): Promise<boolean> {
  const { total } = await deps.teams.listMemberships({
    teamId: GTC_ADMIN_TEAM_ID,
    queries: [Query.equal("userId", userId)],
  });
  return total > 0;
}

/** Validates the caller, then imports the uploaded CSV, tracking progress in `rankImports`. */
export async function runImport(
  deps: RunDeps,
  { fileId, userId }: { fileId: string; userId: string | undefined },
): Promise<RunResult> {
  const now = () => (deps.now?.() ?? new Date()).toISOString();
  // Rejected uploads must not linger: admins cannot delete files in this bucket.
  const deleteUpload = () =>
    deps.storage.deleteFile({ bucketId, fileId }).catch((cause: unknown) => {
      if (!isNotFound(cause)) deps.log(`Failed to delete file ${fileId}: ${String(cause)}`);
    });

  if (!userId || !(await isAdmin(deps, userId))) {
    await deleteUpload();
    return { status: 403, body: { ok: false, message: "Only admins can import ranks." } };
  }

  let file: { name: string; sizeOriginal: number };
  try {
    file = await deps.storage.getFile({ bucketId, fileId });
  } catch (cause) {
    if (isNotFound(cause)) {
      return { status: 404, body: { ok: false, message: "Uploaded file not found." } };
    }
    throw cause;
  }
  const fileFields = {
    fileId,
    fileName: file.name.slice(0, 255),
    fileSize: file.sizeOriginal,
    requestedBy: userId,
  };

  const { rows: running } = await deps.db.listRows({
    databaseId,
    tableId,
    queries: [Query.equal("status", "running"), Query.limit(10)],
  });
  const cutoff = (deps.now?.() ?? new Date()).getTime() - RANK_IMPORT_STALE_MS;
  const active = running.find(
    (row) =>
      row.$id !== fileId &&
      new Date(String(row["startedAt"] ?? row["$updatedAt"])).getTime() > cutoff,
  );
  if (active) {
    const message = "Another import is already running.";
    deps.log(`Rejected ${fileId}: import ${active.$id} is running.`);
    // Record the rejection so the admin sees it in the imports list.
    await deps.db
      .upsertRow({
        databaseId,
        tableId,
        rowId: fileId,
        data: {
          ...fileFields,
          status: "failed",
          rowsTotal: null,
          rowsUpserted: null,
          listingsRefreshed: null,
          error: message,
          startedAt: null,
          finishedAt: now(),
        },
      })
      .catch((cause: unknown) => deps.log(`Failed to record rejection: ${String(cause)}`));
    await deleteUpload();
    return { status: 409, body: { ok: false, message } };
  }

  const update = (data: Record<string, unknown>) =>
    deps.db.updateRow({ databaseId, tableId, rowId: fileId, data });

  try {
    // Creates the row, or resets it when a failed file is retried.
    await deps.db.upsertRow({
      databaseId,
      tableId,
      rowId: fileId,
      data: {
        ...fileFields,
        status: "pending",
        rowsTotal: null,
        rowsUpserted: null,
        listingsRefreshed: null,
        error: null,
        startedAt: null,
        finishedAt: null,
      },
    });
    await update({ status: "running", startedAt: now() });

    const buffer = await deps.storage.getFileDownload({ bucketId, fileId });
    const games = parseGameRanksCsv(new TextDecoder().decode(buffer));
    await update({ rowsTotal: games.length });
    const rowsUpserted = await loadGameRanks(deps.db, games, deps.log);
    await update({ rowsUpserted });
    const listingsRefreshed = await resyncListings(deps.db);
    await update({ status: "succeeded", listingsRefreshed, finishedAt: now() });
    deps.log(`Loaded ${rowsUpserted} games; refreshed ${listingsRefreshed} listing(s).`);
    return { status: 200, body: { ok: true, rowsTotal: games.length, listingsRefreshed } };
  } catch (cause) {
    const message = cause instanceof Error ? cause.message : String(cause);
    deps.log(`Import failed: ${message}`);
    await update({
      status: "failed",
      error: message.slice(0, MAX_ERROR_LENGTH),
      finishedAt: now(),
    }).catch(() => undefined);
    return { status: cause instanceof RanksCsvError ? 400 : 500, body: { ok: false, message } };
  } finally {
    await deleteUpload();
  }
}
