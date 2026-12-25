import type { Message, Offer } from "@omnium/schemas";

/** What only the messages know about an offer. Null where unknown, e.g. before they load. */
export type OfferHistory = {
  /** The amount this one replaced, and who had asked for it. */
  previousAmount: number | null;
  previousBy: string | null;
  /** Who made the last change to the offer, and what they wrote with it. */
  lastBy: string | null;
  note: string | null;
  /** The deal ended because the seller reopened a traded listing. */
  reopened: boolean;
};

const SETS_AMOUNT: readonly Message["kind"][] = ["offer", "change", "counter"];

export const setsAmount = (message: Message) => SETS_AMOUNT.includes(message.kind);

/** Everything that happened to the offer, oldest first. Leaves out plain messages. */
export const offerEntries = <T extends Message>(messages: T[]): T[] =>
  messages
    .filter((message) => message.offerVersion != null)
    .sort((a, b) => a.offerVersion! - b.offerVersion!);

/** Reads the history of `offer`. Ignores messages that don't match it yet, or any more. */
export function offerHistory(
  messages: Message[],
  offer: Offer,
  fallbackPrevious: number | null,
): OfferHistory {
  const entries = offerEntries(messages);
  const amounts = entries.filter(setsAmount);
  const latest = entries.at(-1);
  if (latest?.offerVersion !== offer.version) {
    return {
      previousAmount: fallbackPrevious,
      previousBy: null,
      lastBy: null,
      note: null,
      reopened: false,
    };
  }
  return {
    previousAmount: amounts.at(-1)?.offerPreviousAmount ?? null,
    previousBy: amounts.at(-2)?.senderId ?? null,
    lastBy: latest.senderId,
    note: latest.note ?? null,
    reopened: latest.kind === "cancel" && entries.at(-2)?.kind === "trade",
  };
}
