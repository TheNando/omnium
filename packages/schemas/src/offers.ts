import { z } from "zod";
import type { Conversation, ListingStatus } from "./gtc.ts";

/**
 * Offer rules for Game Trades Club, as plain functions. The `gtc` Function enforces them; the app
 * uses the same ones to decide which controls to show.
 *
 * Each buyer and listing has one conversation, and each conversation has one offer. Its current
 * state is copied onto the conversation; every change is also a permanent message.
 */

/** An offer nobody answers, or changes, for this long expires. */
export const OFFER_TTL_MS = 7 * 24 * 60 * 60 * 1000;
/** Offers are whole dollars. */
export const OFFER_STEP_CENTS = 100;

export const OFFER_STATE_VALUES = [
  /** Waiting for the other person's answer. */
  "live",
  /** The seller accepted someone else's offer. Comes back if that deal is cancelled. */
  "held",
  "accepted",
  "rejected",
  "withdrawn",
  "expired",
  /** Was accepted, then either side cancelled the deal. */
  "cancelled",
  /** The game went to someone else. */
  "closed",
  /** The game went to this buyer. */
  "traded",
] as const;
export const offerStateSchema = z.enum(OFFER_STATE_VALUES);
export type OfferState = z.infer<typeof offerStateSchema>;

/** What a message records. Rows written before offers have no kind and are `text`. */
export const MESSAGE_KIND_VALUES = [
  "text",
  "offer",
  "change",
  "counter",
  "accept",
  "reject",
  "withdraw",
  "expire",
  "hold",
  "release",
  "cancel",
  "close",
  "trade",
  /** The seller changed the listed price; the amounts are listed prices, not offers. */
  "price",
] as const;
export const messageKindSchema = z.enum(MESSAGE_KIND_VALUES);
export type MessageKind = z.infer<typeof messageKindSchema>;

/** `offer`: agreed through an offer. The others only block accepts on a listing that is gone. */
export const DEAL_KIND_VALUES = ["offer", "elsewhere", "deleted"] as const;
export const dealKindSchema = z.enum(DEAL_KIND_VALUES);
export type DealKind = z.infer<typeof dealKindSchema>;

/**
 * Row id of the message that records one version of an offer. Two actions on the same version
 * need the same id, so the database lets only one of them save.
 */
export function offerMessageId(conversationId: string, version: number): string {
  return `${conversationId}.${version}`;
}

export function offerExpiresAt(now: Date): string {
  return new Date(now.getTime() + OFFER_TTL_MS).toISOString();
}

export type Offer = {
  amount: number;
  /** Listed price when this version was made. */
  listedPrice: number;
  /** Who made this version: the buyer, or the seller for a counter. */
  by: string;
  state: OfferState;
  version: number;
  expiresAt: string;
};

/** The conversation's offer, or null when there is none (only messages so far). */
export function conversationOffer(conversation: Conversation): Offer | null {
  const { offerAmount, offerListedPrice, offerBy, offerState, offerVersion, offerExpiresAt } =
    conversation;
  if (
    offerAmount == null ||
    offerListedPrice == null ||
    offerBy == null ||
    offerState == null ||
    offerVersion == null ||
    offerExpiresAt == null
  )
    return null;
  return {
    amount: offerAmount,
    listedPrice: offerListedPrice,
    by: offerBy,
    state: offerState,
    version: offerVersion,
    expiresAt: offerExpiresAt,
  };
}

/**
 * The state people should see now. The stored one can lag: expiry has no write of its own, and
 * other buyers' offers are held, released and closed in batches after the listing changes.
 */
export function currentOfferState(
  offer: Offer,
  listingStatus: ListingStatus,
  now: Date,
): OfferState {
  if (offer.state !== "live" && offer.state !== "held") return offer.state;
  if (listingStatus === "complete") return "closed";
  const expired = new Date(offer.expiresAt).getTime() <= now.getTime();
  // Time on hold does not count, so only an offer that was still live can expire.
  if (offer.state === "live" && expired) return "expired";
  return listingStatus === "pending" ? "held" : "live";
}

export type OfferAction =
  | "make"
  | "change"
  | "accept"
  | "counter"
  | "reject"
  | "withdraw"
  | "cancelDeal";

export type OfferContext = {
  conversation: Conversation;
  /** Null when the listing was deleted. */
  listing: { status: ListingStatus; price: number } | null;
  userId: string;
  now: Date;
};

/** In a listing's conversation the buyer is always the person who started it. */
export function conversationRole(
  conversation: Conversation,
  userId: string,
): "buyer" | "seller" | null {
  if (!conversation.listingId) return null;
  if (userId === conversation.senderId) return "buyer";
  return userId === conversation.recipientId ? "seller" : null;
}

/** Whose answer a live offer is waiting for. */
export function offerTurn(conversation: Conversation, offer: Offer): string {
  return offer.by === conversation.senderId ? conversation.recipientId : conversation.senderId;
}

/** Everything `userId` may do with the conversation's offer right now. */
export function offerActions({ conversation, listing, userId, now }: OfferContext): OfferAction[] {
  const role = conversationRole(conversation, userId);
  if (!role || !listing) return [];
  const open = listing.status === "open";
  const offer = conversationOffer(conversation);
  if (!offer) return role === "buyer" && open ? ["make"] : [];

  const state = currentOfferState(offer, listing.status, now);
  if (state === "accepted") return listing.status === "pending" ? ["cancelDeal"] : [];
  if (state === "traded") return [];

  const actions: OfferAction[] = [];
  if (state === "live" && offerTurn(conversation, offer) === userId) {
    actions.push("accept");
    // The buyer answers a counter with `change`. A free game leaves nothing to counter.
    if (role === "seller" && listing.price > 0) actions.push("counter");
    actions.push("reject");
  }
  if (role === "buyer" && open) actions.push("change");
  if ((state === "live" || state === "held") && offer.by === userId) actions.push("withdraw");
  return actions;
}

/**
 * Why an amount can't be offered, or null when it can. The listed price itself is always allowed,
 * even when it isn't a whole dollar.
 */
export function offerAmountError(amount: number, listedPrice: number): string | null {
  if (!Number.isInteger(amount) || amount < 0) return "Enter an amount.";
  if (amount > listedPrice) return "Offer the listed price or less.";
  if (amount !== listedPrice && amount % OFFER_STEP_CENTS !== 0)
    return "Offer a whole dollar amount.";
  return null;
}

/** Like `offerAmountError`, and a live offer must actually change. A closed one can be resent. */
export function changeAmountError(
  amount: number,
  listedPrice: number,
  offer: Offer,
  state: OfferState,
): string | null {
  const error = offerAmountError(amount, listedPrice);
  if (error) return error;
  return state === "live" && amount === offer.amount ? "That's already the amount." : null;
}

/** What the seller may do to the listing's deal. Pending only ever comes from an accepted offer. */
export function dealActions(status: ListingStatus): ("complete" | "reopen")[] {
  return status === "complete" ? ["reopen"] : ["complete"];
}
