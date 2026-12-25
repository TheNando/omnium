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

export const readTimeKey = (conversation: Conversation, userId: string) =>
  conversation.senderId === userId ? "senderLastReadAt" : "recipientLastReadAt";

/**
 * The recipient's read time on a new conversation. Using the current time would hide the first
 * message, because it is usually saved with that same millisecond and only later ones are unread.
 */
export const NEVER_READ = new Date(0).toISOString();

/**
 * Who a notice written for the seller by the app comes from. It doesn't count as the seller reading
 * the thread, so when they still have something unread there, it names no sender and stays unread
 * for both sides.
 */
export const automaticSender = (conversation: Conversation, sellerId: string) =>
  isConversationUnread(conversation, sellerId) ? null : sellerId;

export async function loadOwnConversation(store: Store, conversationId: string, userId: string) {
  const conversation = await store.getConversation(conversationId);
  if (!conversation) return fail("not_found", "Conversation not found");
  if (!isParticipant(conversation, userId)) return fail("forbidden", "Forbidden");
  return conversation;
}
