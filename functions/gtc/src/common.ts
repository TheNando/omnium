import {
  isConversationUnread,
  type Conversation,
  type GtcActionResult,
  type GtcErrorCode,
} from "@omnium/schemas";
import type { CollectionItem } from "./bgg/collection.ts";
import type { FetchGameInfo } from "./bgg/syncGameInfo.ts";
import type { Store } from "./store.ts";

export type Deps = {
  store: Store;
  fetchGameInfo: FetchGameInfo;
  fetchCollection: (username: string) => Promise<CollectionItem[]>;
  newId: () => string;
  now: () => Date;
  logError: (message: string) => void;
};

export type Failure = Extract<GtcActionResult, { ok: false }>;
export const fail = (error: GtcErrorCode, message: string): Failure => ({
  ok: false,
  error,
  message,
});
export const done = (id: string, created?: boolean): GtcActionResult =>
  created === undefined ? { ok: true, id } : { ok: true, id, created };

export const LAST_MESSAGE_PREVIEW_LENGTH = 500;

export async function ownListing(store: Store, listingId: string, userId: string) {
  const listing = await store.getListing(listingId);
  // Like the legacy API, someone else's listing looks the same as a missing one.
  return listing && listing.userId === userId ? listing : null;
}

export const isParticipant = (conversation: Conversation, userId: string) =>
  conversation.senderId === userId || conversation.recipientId === userId;

/** Recomputes the owner-only `hasUnread` flag of a listing from its conversations. */
export async function refreshHasUnread(store: Store, listingId: string | null) {
  if (!listingId) return;
  const listing = await store.getListing(listingId);
  if (!listing) return;
  const conversations = await store.listListingConversations(listingId);
  const hasUnread = conversations.some(
    (conversation) =>
      isParticipant(conversation, listing.userId) &&
      isConversationUnread(conversation, listing.userId),
  );
  if (hasUnread !== listing.hasUnread) await store.updateListing(listingId, { hasUnread });
}

export const readTimeKey = (conversation: Conversation, userId: string) =>
  conversation.senderId === userId ? "senderLastReadAt" : "recipientLastReadAt";

export async function loadOwnConversation(store: Store, conversationId: string, userId: string) {
  const conversation = await store.getConversation(conversationId);
  if (!conversation) return fail("not_found", "Conversation not found");
  if (!isParticipant(conversation, userId)) return fail("forbidden", "Forbidden");
  return conversation;
}
