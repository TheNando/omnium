import type { InboxThread } from "@omnium/appwrite";
import type { Offer, OfferState } from "@omnium/schemas";
import { firstName, formatDay } from "../../lib/format";
import { capitalize } from "./describeOffer";

/** One line on what happens next with an offer, or how and when it ended. */
export function offerNote(
  thread: InboxThread,
  { offer, state, isMyTurn }: { offer: Offer; state: OfferState; isMyTurn: boolean },
  meId: string,
): string {
  const isSeller = thread.senderId !== meId;
  const them = firstName(thread.otherUser?.name) ?? (isSeller ? "the buyer" : "the seller");
  const who = (userId: string) => (userId === meId ? "You" : capitalize(them));
  // The newest offer message can be about an earlier state: expiry, and what a trade does to the
  // other offers, show before anything records them.
  const ending = state === offer.state ? thread.offerMessage : null;
  const on = ending ? ` ${formatDay(ending.$createdAt)}` : "";

  switch (state) {
    case "live":
      return `${isMyTurn ? "Answer by" : "Expires"} ${formatDay(offer.expiresAt)}`;
    case "held":
      return `${isSeller ? "You" : capitalize(them)} accepted another offer.`;
    case "accepted":
      return isSeller
        ? "Mark it as traded once you hand it over."
        : `Agree on a day with ${them} to pick it up.`;
    case "traded":
      return on.trim() || "The trade is done.";
    case "rejected":
      return `${offer.by === meId ? capitalize(them) : "You"} rejected it${on}`;
    case "withdrawn":
      return `${who(offer.by)} withdrew it${on}`;
    case "expired":
      return `Nobody answered by ${formatDay(offer.expiresAt)}`;
    case "cancelled":
      if (!ending) return "The deal was cancelled";
      // Reopening a traded listing also cancels its deal. Only the stored text tells them apart.
      return ending.text.startsWith("Reopened")
        ? `The trade didn't happen${on}`
        : `${who(ending.senderId)} cancelled the deal${on}`;
    case "closed": {
      // The listing can be deleted long after the trade that closed this, so believe the message.
      const wasTraded = ending ? ending.text.includes("traded") : thread.listing !== null;
      return `${wasTraded ? "The game was traded" : "Listing deleted"}${on}`;
    }
  }
}
