import {
  AppwriteException,
  Client,
  Permission,
  Query,
  Role,
  Storage,
  TablesDB,
  Teams,
  Users,
} from "node-appwrite";
import { InputFile } from "node-appwrite/file";
import {
  FILTER_OPTIONS_ROW_ID,
  GTC_ADMIN_TEAM_ID,
  GTC_BUCKETS,
  GTC_DATABASE_ID,
  GTC_TABLES,
  bggAccountSchema,
  conversationSchema,
  gameSchema,
  listingDealSchema,
  listingImageSchema,
  listingSchema,
  messageSchema,
  profileSchema,
  shopSchema,
  taxonomySchema,
  type FilterOptions,
} from "@omnium/schemas";
import type { z } from "zod";
import { ConflictError, MAX_WRITES, type FileInfo, type Store, type Write } from "./store.ts";

/**
 * The API address as seen from inside the Function's container. Set the Function
 * variable GTC_API_ENDPOINT (for example http://appwrite/v1) to override it.
 */
export const apiEndpoint = (): string | undefined =>
  process.env["GTC_API_ENDPOINT"] ?? process.env["APPWRITE_FUNCTION_API_ENDPOINT"];

export const hasStatus = (error: unknown, status: number): boolean =>
  error instanceof AppwriteException && error.code === status;

export function createClient(endpoint: string, projectId: string, apiKey: string): Client {
  return new Client().setEndpoint(endpoint).setProject(projectId).setKey(apiKey);
}

/** Tries again when another request was changing the same row. */
async function retryConflicts<T>(run: () => Promise<T>): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await run();
    } catch (error) {
      if (attempt === 5 || !hasStatus(error, 409)) throw error;
      await new Promise((resolve) => setTimeout(resolve, attempt * 50));
    }
  }
}

const PAGE = 100;
const databaseId = GTC_DATABASE_ID;

async function orNull<T>(promise: Promise<T>): Promise<T | null> {
  try {
    return await promise;
  } catch (error) {
    if (hasStatus(error, 404)) return null;
    throw error;
  }
}

/** Reads every row matching `queries`, one page at a time. */
export async function listAll<S extends z.ZodType>(
  db: TablesDB,
  tableId: string,
  queries: string[],
  schema: S,
): Promise<z.infer<S>[]> {
  const result: z.infer<S>[] = [];
  let cursor: string | undefined;
  for (;;) {
    const page = [...queries, Query.limit(PAGE), ...(cursor ? [Query.cursorAfter(cursor)] : [])];
    const { rows } = await db.listRows({ databaseId, tableId, queries: page });
    result.push(...rows.map((row) => schema.parse(row)));
    if (rows.length < PAGE) return result;
    cursor = rows[rows.length - 1]!.$id;
  }
}

const readPermissions = (userIds: string[]) => userIds.map((id) => Permission.read(Role.user(id)));

/** A `Write` as an operation of an Appwrite transaction. */
function toOperation(write: Write) {
  if ("create" in write) {
    const { create, id, data, readers } = write;
    return {
      action: "create",
      databaseId,
      tableId: GTC_TABLES[create],
      rowId: id,
      data: { ...data, $permissions: readPermissions(readers) },
    };
  }
  if ("update" in write) {
    const { update, id, data } = write;
    return { action: "update", databaseId, tableId: GTC_TABLES[update], rowId: id, data };
  }
  return { action: "delete", databaseId, tableId: GTC_TABLES[write.delete], rowId: write.id };
}

/** Real `Store` backed by the Function's dynamic API key. */
export function createStore(client: Client): Store {
  const db = new TablesDB(client);
  const storage = new Storage(client);
  const users = new Users(client);
  const teams = new Teams(client);

  const get = <S extends z.ZodType>(tableId: string, rowId: string, schema: S) =>
    orNull(db.getRow({ databaseId, tableId, rowId })).then((row) =>
      row ? schema.parse(row) : null,
    );
  const getFile = async (bucketId: string, fileId: string): Promise<FileInfo | null> => {
    const file = await orNull(storage.getFile({ bucketId, fileId }));
    return file
      ? { $id: file.$id, $permissions: file.$permissions, mimeType: file.mimeType }
      : null;
  };
  const update = (tableId: string, rowId: string, data: object) =>
    db.updateRow({ databaseId, tableId, rowId, data }).then(() => {});
  /** Whether a commit whose answer was an error, or got lost, was saved after all. */
  const wasCommitted = async (transactionId: string) => {
    try {
      for (let check = 0; check < 5; check++) {
        const { status } = await db.getTransaction({ transactionId });
        if (status !== "committing") return status === "committed";
        await new Promise((resolve) => setTimeout(resolve, 200));
      }
    } catch {
      // Unknown: callers reload and work out what happened.
    }
    return false;
  };

  return {
    getUser: async (userId) => {
      const user = await orNull(users.get({ userId }));
      return user ? { name: user.name } : null;
    },
    isAdmin: async (userId) => {
      const { memberships } = await teams.listMemberships({
        teamId: GTC_ADMIN_TEAM_ID,
        queries: [Query.equal("userId", [userId])],
      });
      return memberships.some((membership) => membership.confirm);
    },

    getProfile: (userId) => get(GTC_TABLES.profiles, userId, profileSchema),
    createProfile: async (userId, data) => {
      try {
        await db.createRow({ databaseId, tableId: GTC_TABLES.profiles, rowId: userId, data });
      } catch (error) {
        if (!hasStatus(error, 409)) throw error;
      }
    },
    updateProfileName: (userId, name) => update(GTC_TABLES.profiles, userId, { name }),
    replaceAvatarUrl: async (userId, from, to) => {
      const { total } = await retryConflicts(() =>
        db.updateRows({
          databaseId,
          tableId: GTC_TABLES.profiles,
          data: { avatarUrl: to },
          queries: [
            Query.equal("$id", [userId]),
            from === null ? Query.isNull("avatarUrl") : Query.equal("avatarUrl", [from]),
          ],
        }),
      );
      return total > 0;
    },

    getPicture: (fileId) => getFile(GTC_BUCKETS.profilePictures, fileId),
    claimPicture: (fileId, userId) =>
      storage
        .updateFile({
          bucketId: GTC_BUCKETS.profilePictures,
          fileId,
          permissions: readPermissions([userId]),
        })
        .then(() => {}),
    deletePicture: async (fileId) => {
      await orNull(storage.deleteFile({ bucketId: GTC_BUCKETS.profilePictures, fileId }));
    },

    getBggAccount: (userId) => get(GTC_TABLES.bggAccounts, userId, bggAccountSchema),
    upsertBggAccount: (userId, data) =>
      db
        .upsertRow({
          databaseId,
          tableId: GTC_TABLES.bggAccounts,
          rowId: userId,
          data,
          // The table has no permissions of its own: this is the only way to read the row.
          permissions: [Permission.read(Role.user(userId))],
        })
        .then(() => {}),
    updateBggCounts: async (userId, username, counts) => {
      const { total } = await db.updateRows({
        databaseId,
        tableId: GTC_TABLES.bggAccounts,
        data: counts,
        queries: [Query.equal("$id", [userId]), Query.equal("username", [username])],
      });
      return total > 0;
    },
    deleteBggAccount: async (userId) => {
      await orNull(db.deleteRow({ databaseId, tableId: GTC_TABLES.bggAccounts, rowId: userId }));
    },

    getGame: (gameId) => get(GTC_TABLES.games, gameId, gameSchema),
    createGame: async (gameId, data) => {
      try {
        // Table-level read("any") covers reads; only Functions write games.
        await db.createRow({ databaseId, tableId: GTC_TABLES.games, rowId: gameId, data });
      } catch (error) {
        if (!hasStatus(error, 409)) throw error;
      }
    },
    updateGame: (gameId, data) => update(GTC_TABLES.games, gameId, data),
    upsertTaxonomy: async (records) => {
      for (let start = 0; start < records.length; start += PAGE) {
        const rows = records.slice(start, start + PAGE).map((record) => ({
          // A stable id keeps the upsert idempotent; the unique (type, bggId) index backs it.
          $id: `${record.type}-${record.bggId}`,
          ...record,
        }));
        await db.upsertRows({ databaseId, tableId: GTC_TABLES.taxonomy, rows });
      }
    },
    storeGameImage: async (gameId, url) => {
      const response = await fetch(url);
      if (!response.ok) throw new Error(`Image download failed: ${response.status}`);
      const extension = new URL(url).pathname.split(".").pop()?.toLowerCase() || "jpg";
      const fileId = `game-${gameId}`;
      await orNull(storage.deleteFile({ bucketId: GTC_BUCKETS.gameImages, fileId }));
      const file = InputFile.fromBuffer(await response.arrayBuffer(), `${fileId}.${extension}`);
      await storage.createFile({ bucketId: GTC_BUCKETS.gameImages, fileId, file });
      return fileId;
    },

    getShop: (shopId) => get(GTC_TABLES.shops, shopId, shopSchema),
    deleteShop: (shopId) =>
      db.deleteRow({ databaseId, tableId: GTC_TABLES.shops, rowId: shopId }).then(() => {}),
    clearPreferredShop: (shopId) =>
      db
        .updateRows({
          databaseId,
          tableId: GTC_TABLES.listings,
          data: { preferredShopId: null },
          queries: [Query.equal("preferredShopId", [shopId])],
        })
        .then(() => {}),

    getListing: (listingId) => get(GTC_TABLES.listings, listingId, listingSchema),
    listActiveListingIds: async (userId) => {
      const rows = await listAll(
        db,
        GTC_TABLES.listings,
        [
          Query.equal("userId", [userId]),
          Query.equal("status", ["open", "pending"]),
          Query.select(["$id", "gameId"]),
        ],
        listingSchema.pick({ $id: true, gameId: true }),
      );
      return new Map(rows.map((row) => [row.gameId, row.$id]));
    },
    createListing: (listingId, data) =>
      db
        .createRow({
          databaseId,
          tableId: GTC_TABLES.listings,
          rowId: listingId,
          data,
          // Table-level read("any") covers reads; every write goes through this Function.
          permissions: [],
        })
        .then(() => {}),
    updateListing: (listingId, data) => update(GTC_TABLES.listings, listingId, data),
    deleteListing: (listingId) =>
      db.deleteRow({ databaseId, tableId: GTC_TABLES.listings, rowId: listingId }).then(() => {}),
    reserveImageSlot: async (listingId, max) => {
      try {
        await retryConflicts(() =>
          db.incrementRowColumn({
            databaseId,
            tableId: GTC_TABLES.listings,
            rowId: listingId,
            column: "imageCount",
            value: 1,
            max,
          }),
        );
        return true;
      } catch (error) {
        // Appwrite's error for passing `max`. Any other 400 is a mistake in the request.
        if (error instanceof AppwriteException && error.type === "column_limit_exceeded")
          return false;
        throw error;
      }
    },
    releaseImageSlot: async (listingId) => {
      await orNull(
        retryConflicts(() =>
          db.decrementRowColumn({
            databaseId,
            tableId: GTC_TABLES.listings,
            rowId: listingId,
            column: "imageCount",
            value: 1,
            min: 0,
          }),
        ),
      );
    },
    refreshFilterOptions: async () => {
      const listings = await listAll(
        db,
        GTC_TABLES.listings,
        [Query.select(["$id", "categoryIds", "mechanicIds"])],
        listingSchema.pick({ $id: true, categoryIds: true, mechanicIds: true }),
      );
      const options = async (type: "category" | "mechanic", ids: Set<number>) => {
        if (ids.size === 0) return [];
        const rows: { id: number; name: string }[] = [];
        const all = [...ids];
        for (let start = 0; start < all.length; start += PAGE) {
          const taxonomy = await listAll(
            db,
            GTC_TABLES.taxonomy,
            [Query.equal("type", [type]), Query.equal("bggId", all.slice(start, start + PAGE))],
            taxonomySchema,
          );
          rows.push(...taxonomy.map((row) => ({ id: row.bggId, name: row.name })));
        }
        return rows.sort((a, b) => a.name.localeCompare(b.name));
      };
      const filterOptions: FilterOptions = {
        categories: await options("category", new Set(listings.flatMap((row) => row.categoryIds))),
        mechanics: await options("mechanic", new Set(listings.flatMap((row) => row.mechanicIds))),
      };
      await db.upsertRow({
        databaseId,
        tableId: GTC_TABLES.meta,
        rowId: FILTER_OPTIONS_ROW_ID,
        data: { data: JSON.stringify(filterOptions) },
      });
    },

    listListingImages: (listingId) =>
      listAll(
        db,
        GTC_TABLES.listingImages,
        [
          Query.equal("listingId", [listingId]),
          Query.orderAsc("$createdAt"),
          Query.orderAsc("$id"),
        ],
        listingImageSchema,
      ),
    createListingImage: (imageId, data) =>
      db
        .createRow({ databaseId, tableId: GTC_TABLES.listingImages, rowId: imageId, data })
        .then(() => {}),
    deleteListingImage: async (imageId) =>
      (await orNull(
        db.deleteRow({ databaseId, tableId: GTC_TABLES.listingImages, rowId: imageId }),
      )) !== null,
    deleteListingImages: async (listingId) => {
      for (let batch = 0; batch < 20; batch++) {
        const { rows } = await db.deleteRows({
          databaseId,
          tableId: GTC_TABLES.listingImages,
          queries: [Query.equal("listingId", [listingId])],
        });
        if (rows.length === 0) break;
      }
    },

    getFile: (fileId) => getFile(GTC_BUCKETS.listingImages, fileId),
    lockFile: (fileId) =>
      storage
        .updateFile({ bucketId: GTC_BUCKETS.listingImages, fileId, permissions: [] })
        .then(() => {}),
    deleteFile: async (fileId) => {
      await orNull(storage.deleteFile({ bucketId: GTC_BUCKETS.listingImages, fileId }));
    },

    getConversation: (conversationId) =>
      get(GTC_TABLES.conversations, conversationId, conversationSchema),
    findConversationByPairKey: async (pairKey) => {
      const { rows } = await db.listRows({
        databaseId,
        tableId: GTC_TABLES.conversations,
        queries: [Query.equal("pairKey", [pairKey]), Query.limit(1)],
      });
      return rows[0] ? conversationSchema.parse(rows[0]) : null;
    },
    updateConversation: (conversationId, data) =>
      update(GTC_TABLES.conversations, conversationId, data),
    listListingConversations: (listingId) =>
      listAll(
        db,
        GTC_TABLES.conversations,
        [Query.equal("listingId", [listingId])],
        conversationSchema,
      ),
    listOfferMessages: async (conversationIds) => {
      const messages = [];
      for (let start = 0; start < conversationIds.length; start += PAGE) {
        messages.push(
          ...(await listAll(
            db,
            GTC_TABLES.messages,
            [
              Query.equal("conversationId", conversationIds.slice(start, start + PAGE)),
              Query.greaterThan("offerVersion", 0),
            ],
            messageSchema,
          )),
        );
      }
      return messages;
    },
    getDeal: (listingId) => get(GTC_TABLES.listingDeals, listingId, listingDealSchema),
    commit: async (writes) => {
      if (writes.length > MAX_WRITES) throw new Error(`Too many writes: ${writes.length}`);
      const { $id: transactionId } = await db.createTransaction();
      try {
        await db.createOperations({ transactionId, operations: writes.map(toOperation) });
      } catch (error) {
        // A row id or unique value is already taken.
        if (hasStatus(error, 409)) throw new ConflictError(`Already exists: ${String(error)}`);
        // A row to update or delete is already gone.
        if (hasStatus(error, 404)) throw new ConflictError(`Row not found: ${String(error)}`);
        throw error;
      }
      try {
        await db.updateTransaction({ transactionId, commit: true });
      } catch (error) {
        const refused = hasStatus(error, 409) || hasStatus(error, 404);
        if (!refused && (await wasCommitted(transactionId))) return;
        throw new ConflictError(`Commit failed: ${String(error)}`);
      }
    },
  };
}
