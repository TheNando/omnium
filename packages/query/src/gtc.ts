import { useEffect, useState } from "preact/hooks";
import { useMutation, useQuery, useQueryClient } from "@tanstack/preact-query";
import { gtc } from "@omnium/appwrite";
import {
  isConversationUnread,
  type BggTradeItem,
  type GtcAction,
  type GtcActionResult,
  type ListingFilters,
  type RankImport,
  type ShopInput,
} from "@omnium/schemas";

/** Query keys for Game Trades Club. Everything lives under `["gtc", ...]`. */
export const gtcKeys = {
  all: ["gtc"] as const,
  me: ["gtc", "me"] as const,
  listings: (filters: ListingFilters) => ["gtc", "listings", filters] as const,
  listing: (id: string) => ["gtc", "listing", id] as const,
  games: (q: string) => ["gtc", "games", q] as const,
  shops: ["gtc", "shops"] as const,
  heroListings: ["gtc", "listings", "hero"] as const,
  filterOptions: ["gtc", "filterOptions"] as const,
  profile: (id: string) => ["gtc", "profile", id] as const,
  conversations: ["gtc", "conversations"] as const,
  conversation: (id: string) => ["gtc", "conversations", id] as const,
  inboxThreads: ["gtc", "conversations", "inbox"] as const,
  listingThreads: (listingId: string) => ["gtc", "conversations", "listing", listingId] as const,
  existingConversation: (otherId: string, listingId: string | null) =>
    ["gtc", "conversations", "existing", otherId, listingId] as const,
  bggAccount: (userId: string | null) => ["gtc", "bggAccount", userId] as const,
  bggTrades: (userId: string | null) => ["gtc", "bggTrades", userId] as const,
  rankImports: {
    all: ["gtc", "rankImports"] as const,
    list: (limit: number) => ["gtc", "rankImports", "list", limit] as const,
    detail: (id: string) => ["gtc", "rankImports", "detail", id] as const,
  },
};

/**
 * Thrown when the `gtc` Function refuses an action, or a photo can't be sent. The message can be
 * shown, and `kind` is the error code.
 */
export class GtcActionError extends Error {
  kind: string;
  constructor(message: string, kind: string) {
    super(message);
    this.kind = kind;
  }
}

/** Returns the current user. */
export const useMe = () =>
  useQuery({ queryKey: gtcKeys.me, queryFn: gtc.getCurrentUser, staleTime: 5 * 60_000 });

const useViewerId = () => useMe().data?.id ?? null;

export function useListings(filters: ListingFilters, { enabled = true } = {}) {
  const viewerId = useViewerId();
  return useQuery({
    queryKey: [...gtcKeys.listings(filters), viewerId],
    queryFn: () => gtc.listListings(filters),
    enabled,
  });
}

/** A listing, kept live so an accepted offer or a new price shows without a reload. */
export function useListing(id: string) {
  const viewerId = useViewerId();
  const queryClient = useQueryClient();
  useEffect(() => {
    if (!id) return;
    return gtc.subscribeToListing(id, () => {
      void queryClient.invalidateQueries({ queryKey: gtcKeys.listing(id) });
      void queryClient.invalidateQueries({ queryKey: ["gtc", "listings"] });
    });
  }, [id, queryClient]);
  return useQuery({
    queryKey: [...gtcKeys.listing(id), viewerId],
    queryFn: () => gtc.getListingDetail(id),
  });
}

/** A member's public profile, or null when there is no such member. */
export const useProfile = (id: string) =>
  useQuery({ queryKey: gtcKeys.profile(id), queryFn: () => gtc.getProfile(id), enabled: !!id });

export const useGames = (q: string) =>
  useQuery({
    queryKey: gtcKeys.games(q.trim()),
    queryFn: () => gtc.searchGames(q),
    enabled: q.trim().length >= 2,
    staleTime: 60_000,
  });

/** Newest open listings with seller and shop, for the landing page hero. */
export const useHeroListings = () =>
  useQuery({
    queryKey: gtcKeys.heroListings,
    queryFn: () => gtc.listHeroListings(),
    staleTime: 5 * 60_000,
  });

export const useShops = () => useQuery({ queryKey: gtcKeys.shops, queryFn: gtc.listShops });

export const useFilterOptions = () =>
  useQuery({ queryKey: gtcKeys.filterOptions, queryFn: gtc.getFilterOptions });

/** Keeps conversation queries live through Realtime instead of polling. */
function useConversationSubscription(enabled: boolean) {
  const queryClient = useQueryClient();
  useEffect(() => {
    if (!enabled) return;
    return gtc.subscribeToConversations(() => {
      void queryClient.invalidateQueries({ queryKey: gtcKeys.conversations });
      void queryClient.invalidateQueries({ queryKey: ["gtc", "listings"] });
    });
  }, [enabled, queryClient]);
}

export function useConversations() {
  const userId = useViewerId();
  useConversationSubscription(userId !== null);
  return useQuery({
    queryKey: [...gtcKeys.conversations, "list", userId],
    queryFn: () => gtc.listConversations(userId!),
    enabled: userId !== null,
  });
}

export function useUnreadCount(): number {
  const userId = useViewerId();
  const { data } = useConversations();
  if (!userId || !data) return 0;
  return data.filter((conversation) => isConversationUnread(conversation, userId)).length;
}

/** Ids of the signed-in member's own listings with an unread thread. */
export function useUnreadListingIds(): Set<string> {
  const userId = useViewerId();
  const { data } = useConversations();
  if (!userId || !data) return new Set();
  return new Set(
    data.flatMap((c) =>
      c.listingId && c.recipientId === userId && isConversationUnread(c, userId)
        ? [c.listingId]
        : [],
    ),
  );
}

/** The signed-in member's threads on a listing: their own as a buyer, all of them as the seller. */
export function useListingThreads(listingId: string) {
  const userId = useViewerId();
  useConversationSubscription(userId !== null);
  return useQuery({
    queryKey: [...gtcKeys.listingThreads(listingId), userId],
    queryFn: () => gtc.listListingThreads(listingId, userId!),
    enabled: userId !== null && !!listingId,
  });
}

/** All of the signed-in member's threads, with the listing each one is about. */
export function useInboxThreads() {
  const userId = useViewerId();
  useConversationSubscription(userId !== null);
  return useQuery({
    queryKey: [...gtcKeys.inboxThreads, userId],
    queryFn: () => gtc.listInboxThreads(userId!),
    enabled: userId !== null,
  });
}

/** Loads a thread and marks it read, like the legacy GET /conversations/:id. */
export function useConversation(id: string | undefined) {
  const userId = useViewerId();
  const markRead = useGtcAction();
  const query = useQuery({
    queryKey: [...gtcKeys.conversation(id ?? ""), userId],
    queryFn: () => gtc.getConversationThread(id!, userId!),
    enabled: !!id && userId !== null,
  });
  const latest = query.data?.messages.at(-1)?.$id;
  const { mutate } = markRead;
  useEffect(() => {
    if (id && query.data) mutate({ action: "markRead", conversationId: id });
  }, [id, latest, mutate]);
  return query;
}

export function useExistingConversation(otherId: string, listingId: string | null) {
  const userId = useViewerId();
  return useQuery({
    queryKey: [...gtcKeys.existingConversation(otherId, listingId), userId],
    queryFn: () => gtc.findConversation(userId!, otherId, listingId),
    enabled: userId !== null && !!listingId,
  });
}

/**
 * Runs any `gtc` Function action, offers and deals included. Throws a `GtcActionError` if refused,
 * with the reason to show, and refetches so the screen matches what refused it. Returns the row id.
 */
export function useGtcAction() {
  const queryClient = useQueryClient();
  const refresh = () =>
    void queryClient.invalidateQueries({
      queryKey: gtcKeys.all,
      predicate: (q) => q.queryKey[1] !== "me",
    });
  return useMutation({
    mutationFn: async (action: GtcAction) => {
      const result = await gtc.runGtcAction(action);
      if (!result.ok) throw new GtcActionError(result.message, result.error);
      return result.id;
    },
    onSuccess: (_id, action) => {
      // markRead only touches conversations; everything else may change listings too.
      if (action.action === "markRead") {
        void queryClient.invalidateQueries({ queryKey: gtcKeys.conversations });
        return;
      }
      if (action.action === "ensureProfile") return;
      refresh();
    },
    onError: (error) => {
      if (error instanceof GtcActionError) refresh();
    },
  });
}

/** Uploads an image to Storage, then attaches it through the Function (which enforces the limit). */
export function useAddListingImage() {
  const action = useGtcAction();
  const queryClient = useQueryClient();
  const userId = useViewerId();
  return useMutation({
    mutationFn: async ({ listingId, file }: { listingId: string; file: File }) => {
      if (!userId)
        throw new GtcActionError("You must sign in before uploading images.", "unauthorized");
      const fileId = await gtc.uploadListingImage(file, userId).catch((error: unknown) => {
        if (!(error instanceof gtc.PhotoMetadataError)) throw error;
        throw new GtcActionError(error.message, "invalid_request");
      });
      try {
        return await action.mutateAsync({ action: "addListingImage", listingId, fileId });
      } catch (error) {
        // In case the Function never got to it. Once a photo is attached, only the Function can
        // delete its file, so this can't break one that was added after all.
        await gtc.deleteUploadedImage(fileId).catch(() => {});
        throw error;
      }
    },
    // Waits for the listing, so the photo is there by the time this is done.
    onSuccess: (_id, { listingId }) =>
      queryClient.invalidateQueries({ queryKey: gtcKeys.listing(listingId) }),
  });
}

function useShopMutation<T>(fn: (input: T) => Promise<unknown>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: gtcKeys.shops });
    },
  });
}

export const useCreateShop = () => useShopMutation((input: ShopInput) => gtc.createShop(input));
export const useUpdateShop = () =>
  useShopMutation(({ id, input }: { id: string; input: ShopInput }) => gtc.updateShop(id, input));

const RANK_IMPORT_POLL_MS = 2_000;
const isActiveImport = (item: RankImport) => item.status === "pending" || item.status === "running";

/** Recent rank imports; polls every 2 s while any of them is pending or running. */
export const useRankImports = (limit = 20) =>
  useQuery({
    queryKey: gtcKeys.rankImports.list(limit),
    queryFn: () => gtc.listRankImports(limit),
    refetchInterval: (query) =>
      query.state.data?.some(isActiveImport) ? RANK_IMPORT_POLL_MS : false,
  });

/**
 * Tracks one rank import by id (the uploaded file id). Polls every 2 s while the row
 * does not exist yet (the async Function has not run) or is pending/running, and
 * refreshes the list once it settles. Pass `null` to disable.
 */
export function useRankImport(id: string | null) {
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: gtcKeys.rankImports.detail(id ?? ""),
    queryFn: () => gtc.getRankImport(id!),
    enabled: id !== null,
    refetchInterval: (q) => {
      const data = q.state.data;
      return data === undefined || data === null || isActiveImport(data)
        ? RANK_IMPORT_POLL_MS
        : false;
    },
  });
  const status = query.data?.status;
  const updatedAt = query.data?.$updatedAt;
  useEffect(() => {
    // Any observed change (row appeared, progress, settled) refreshes the list.
    if (id === null || status === undefined) return;
    void queryClient.invalidateQueries({ queryKey: [...gtcKeys.rankImports.all, "list"] });
  }, [id, status, updatedAt, queryClient]);
  return query;
}

/** Uploads a ranks CSV, then starts the import. `progress` is 0..1 while uploading. */
export function useUploadRanksCsv() {
  const queryClient = useQueryClient();
  const [progress, setProgress] = useState<number | null>(null);
  const mutation = useMutation({
    mutationFn: async (file: File) => {
      setProgress(0);
      try {
        const fileId = await gtc.uploadRanksCsv(file, ({ loaded, total }) =>
          setProgress(total > 0 ? loaded / total : 1),
        );
        setProgress(1);
        try {
          await gtc.startRankImport(fileId);
        } catch (error) {
          // No import row exists, so nothing else would ever clean the file up.
          await gtc.deleteRanksCsv(fileId).catch(() => undefined);
          throw error;
        }
        return fileId;
      } finally {
        setProgress(null);
      }
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: gtcKeys.rankImports.all });
    },
  });
  return { ...mutation, progress };
}

/** Emails a one-time sign-in code. Resolves with the `userId` to verify and the security phrase. */
export const useSendSignInCode = () => useMutation({ mutationFn: gtc.sendSignInCode });

/** Signs in with the emailed code, then refetches everything as the new member. */
export function useVerifySignInCode() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ userId, code }: { userId: string; code: string }) =>
      gtc.verifySignInCode(userId, code),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: gtcKeys.all }),
  });
}

/** Sets the signed-in member's display name; names show up across listings and inboxes. */
export function useSetDisplayName() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: gtc.setDisplayName,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: gtcKeys.all }),
  });
}

/**
 * Changes the signed-in member's profile picture, or removes it with null. Done once the new one
 * shows everywhere on the page. `progress` is 0..1, or null until part of a large file is in.
 */
export function useSetProfilePicture() {
  const queryClient = useQueryClient();
  const userId = useViewerId();
  const [progress, setProgress] = useState<number | null>(null);
  const mutation = useMutation({
    mutationFn: async (file: File | null) => {
      if (!userId) throw new Error("You're signed out. Sign in again to change your picture.");
      try {
        await gtc.setProfilePicture(file, userId, ({ loaded, total }) =>
          setProgress(loaded / total),
        );
      } finally {
        setProgress(null);
      }
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: gtcKeys.all }),
    // It may have been saved even though the answer got lost.
    onError: () => void queryClient.invalidateQueries({ queryKey: gtcKeys.all }),
  });
  return { ...mutation, progress };
}

export function useSignOut() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: gtc.signOut,
    onSettled: () => {
      queryClient.removeQueries({ queryKey: gtcKeys.all });
      void queryClient.invalidateQueries({ queryKey: gtcKeys.me });
    },
  });
}

// ---------------------------------------------------------------- BoardGameGeek

/** Runs a `gtc` action and throws a `GtcActionError` when it is refused. */
async function runOrThrow(action: GtcAction): Promise<Extract<GtcActionResult, { ok: true }>> {
  const result = await gtc.runGtcAction(action);
  if (!result.ok) throw new GtcActionError(result.message, result.error);
  return result;
}

/** The signed-in member's linked BGG account and last synced counts; null when not linked. */
export function useBggAccount({ enabled = true } = {}) {
  const userId = useViewerId();
  return useQuery({
    queryKey: gtcKeys.bggAccount(userId),
    queryFn: () => gtc.getBggAccount(userId!),
    enabled: enabled && userId !== null,
  });
}

/** Refetches the collection counts from BGG (the Function throttles this to once a minute). */
export function useRefreshBggCollection() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => runOrThrow({ action: "refreshBggCollection" }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["gtc", "bggAccount"] }),
  });
}

/** Links (or with null, unlinks) the signed-in member's BGG account. */
export function useSetBggUsername() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (username: string | null) => runOrThrow({ action: "setBggUsername", username }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["gtc", "bggAccount"] });
      queryClient.removeQueries({ queryKey: ["gtc", "bggTrades"] });
    },
  });
}

/** The games marked For Trade in the signed-in member's BGG collection. */
export function useBggTrades({ enabled = true } = {}) {
  const queryClient = useQueryClient();
  const userId = useViewerId();
  return useQuery({
    queryKey: gtcKeys.bggTrades(userId),
    queryFn: async (): Promise<BggTradeItem[]> => {
      try {
        return (await runOrThrow({ action: "listBggTrades" })).trades ?? [];
      } catch (error) {
        // The account may have been changed or unlinked in another tab or on another device.
        if (
          error instanceof GtcActionError &&
          (error.kind === "conflict" || error.kind === "not_found")
        ) {
          void queryClient.invalidateQueries({ queryKey: gtcKeys.bggAccount(userId) });
        }
        throw error;
      }
    },
    enabled: enabled && userId !== null,
    retry: false,
    refetchOnWindowFocus: false,
  });
}

export type BggImportItem = Extract<GtcAction, { action: "createListing" }>["listing"];
export type BggImportOutcome = { gameId: string } & (
  | { ok: true; listingId: string }
  /** `message` is the server's reason, or null when it gave none. */
  | { ok: false; message: string | null }
);

/**
 * Creates one listing per item, one `createListing` call at a time so each stays well under the
 * Function's time limit. A failed item never stops the rest. `outcomes` grows as they finish, in
 * the order of the items. Queries are refreshed once at the end.
 */
export function useImportBggTrades() {
  const queryClient = useQueryClient();
  const [outcomes, setOutcomes] = useState<BggImportOutcome[]>([]);
  const mutation = useMutation({
    mutationFn: async (items: BggImportItem[]): Promise<BggImportOutcome[]> => {
      const all: BggImportOutcome[] = [];
      setOutcomes([]);
      for (const listing of items) {
        const gameId = String(listing.gameId);
        try {
          const { id } = await runOrThrow({ action: "createListing", listing });
          all.push({ gameId, ok: true, listingId: id });
        } catch (error) {
          const said = error instanceof GtcActionError && error.kind !== "internal";
          all.push({ gameId, ok: false, message: said ? error.message : null });
        }
        setOutcomes([...all]);
      }
      return all;
    },
    // Not waited for: asking BGG for the list again can take a while.
    onSettled: () => {
      void queryClient.invalidateQueries({
        queryKey: gtcKeys.all,
        predicate: (q) => q.queryKey[1] !== "me",
      });
    },
  });
  return { ...mutation, outcomes };
}
