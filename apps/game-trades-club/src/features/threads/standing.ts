import type { InboxThread, ListingThread } from "@omnium/appwrite";
import {
  conversationOffer,
  currentOfferState,
  offerTurn,
  type Conversation,
  type OfferState,
} from "@omnium/schemas";
import { formatPrice } from "../../lib/format";
import type { ThreadListing } from "./describeOffer";

/** Null when the listing was deleted, undefined when it didn't load. */
type KnownListing = Pick<ThreadListing, "status" | "price"> | null | undefined;

/** The offer's state now, and whether `meId` is the one to answer it. Null without an offer. */
export function standing(thread: Conversation, listing: KnownListing, meId: string) {
  const offer = conversationOffer(thread);
  if (!offer) return null;
  // Without the listing, trust the state stored with the offer.
  const assumed = offer.state === "held" ? "pending" : "open";
  const status = listing === undefined ? assumed : (listing?.status ?? "complete");
  const state = currentOfferState(offer, status, new Date());
  return { offer, state, isMyTurn: state === "live" && offerTurn(thread, offer) === meId };
}

/** Whether an offer in this thread waits for the reader's answer. */
export const isMyTurn = (thread: InboxThread, meId: string) =>
  standing(thread, thread.listing, meId)?.isMyTurn ?? false;

const STATE_PILLS: Record<OfferState, { label: string; color: string }> = {
  live: { label: "Waiting", color: "bg-line" },
  held: { label: "On hold", color: "bg-line" },
  accepted: { label: "Deal", color: "bg-mint" },
  traded: { label: "Traded", color: "bg-mint" },
  rejected: { label: "Rejected", color: "bg-line" },
  withdrawn: { label: "Withdrawn", color: "bg-line" },
  expired: { label: "Expired", color: "bg-line" },
  cancelled: { label: "Cancelled", color: "bg-line" },
  closed: { label: "Closed", color: "bg-line" },
};

/** The offer in a few words and its label, for lists of threads. Null without an offer. */
export function offerSummary(thread: ListingThread, listing: KnownListing, meId: string) {
  const now = standing(thread, listing, meId);
  if (!now) return null;
  const { offer, state, isMyTurn } = now;
  // Only buyers start offers, so the other person is the seller.
  const isSeller = thread.senderId !== meId;
  const amount = formatPrice(offer.amount);
  const previous = thread.offerPreviousAmount;
  const detail =
    offer.amount === 0
      ? "Asked for it"
      : isSeller && offer.by === meId
        ? `${amount}, your counter`
        : previous !== null && previous !== offer.amount
          ? `${amount}, was ${formatPrice(previous)}`
          : isSeller && offer.amount === listing?.price
            ? `${amount}, full price`
            : amount;
  const pill = isMyTurn ? { label: "Your turn", color: "bg-sun" } : STATE_PILLS[state];
  return { detail, pill, state, isMyTurn };
}
