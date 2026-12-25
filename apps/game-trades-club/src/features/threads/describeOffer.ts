import type { ListingDetail } from "@omnium/appwrite";
import type { Offer, OfferState } from "@omnium/schemas";
import type { StripTone } from "../../components/ui";
import { formatDay, formatPrice } from "../../lib/format";
import type { OfferHistory } from "./offerHistory";

/** What a thread needs to know about its listing. */
export type ThreadListing = Pick<ListingDetail, "status" | "price" | "preferredShop">;

export type OfferView = {
  role: "buyer" | "seller";
  /** The viewer's user id. */
  meId: string;
  /** The other person's first name, or "the seller" / "the buyer". */
  them: string;
  offer: Offer;
  /** The offer's state now, from `currentOfferState`. */
  state: OfferState;
  history: OfferHistory;
  /** Null when the listing was deleted. */
  listing: ThreadListing | null;
  /** Whether the buyer may send a new amount now. */
  buyerCanChange: boolean;
};

export type OfferDescription = {
  tone: StripTone;
  title: string;
  /** Label next to the amount. */
  tag: string | null;
  /** The crossed-out amount, or null. */
  previous: number | null;
  lines: string[];
};

/** Capitalizes "the seller" at the start of a sentence; names stay as they are. */
export const capitalize = (text: string) => text.slice(0, 1).toUpperCase() + text.slice(1);

/** What the offer means right now to the person looking at it. */
export function describeOffer(view: OfferView): OfferDescription {
  const { role, offer, state, history, listing } = view;
  const mine = offer.by === view.meId;
  const isCounter = mine === (role === "seller");
  const replaced =
    history.previousAmount !== null && history.previousAmount !== offer.amount
      ? history.previousAmount
      : null;
  // A crossed-out amount matters while people decide. In a closed deal only the final one does.
  const previous = state === "live" || state === "held" || isCounter ? replaced : null;
  const settled = state === "accepted" || state === "traded" || state === "cancelled";
  const tag = settled
    ? null
    : isCounter
      ? mine
        ? "Your counter"
        : "Counter"
      : previous !== null
        ? "Changed"
        : role === "seller" && offer.amount > 0 && offer.amount === listing?.price
          ? "Full price"
          : null;
  const words = role === "buyer" ? buyerWords(view, isCounter) : sellerWords(view, isCounter);
  return { ...words, tag, previous: settled ? null : previous };
}

type Words = Pick<OfferDescription, "tone" | "title" | "lines">;
const quote = (note: string) => `“${note}”`;

/** The two amounts as a sentence, when one replaced the other. */
function replacedSentence(
  { offer, meId, them, history }: OfferView,
  isCounter: boolean,
): string | null {
  const { previousAmount, previousBy } = history;
  if (previousAmount === null || previousAmount === offer.amount) return null;
  const mine = offer.by === meId;
  const from = formatPrice(previousAmount);
  const to = formatPrice(offer.amount);
  const Them = capitalize(them);
  if (isCounter) {
    return mine
      ? `${Them} offered ${from}. You countered with ${to}.`
      : `You offered ${from}. ${Them} will take ${to}.`;
  }
  if (previousBy !== null && previousBy !== offer.by) {
    return mine
      ? `${Them} asked for ${from}. You offered ${to} instead.`
      : `You asked for ${from}. ${Them} offered ${to} instead.`;
  }
  return mine
    ? `You changed your offer from ${from} to ${to}. ${Them} sees both amounts.`
    : `${Them} changed the offer from ${from} to ${to}.`;
}

function buyerWords(view: OfferView, isCounter: boolean): Words {
  const { them, meId, offer, state, history, listing, buyerCanChange } = view;
  const Them = capitalize(them);
  const amount = formatPrice(offer.amount);
  const free = offer.amount === 0;
  const thing = free ? "request" : "offer";
  const expires = formatDay(offer.expiresAt);
  const again = buyerCanChange
    ? [listing?.price === 0 ? "You can ask again." : "You can send a new amount."]
    : [];
  const note = history.note ? [quote(history.note)] : [];

  switch (state) {
    case "live":
      if (isCounter) {
        return {
          tone: "turn",
          title: `Your turn: ${them} countered`,
          lines: [
            replacedSentence(view, isCounter) ?? `${Them} will take ${amount}.`,
            `Expires ${expires} if you don't answer.`,
          ],
        };
      }
      return {
        tone: "wait",
        title: `Waiting for ${them}`,
        lines: [
          free
            ? "You asked for this game."
            : (replacedSentence(view, isCounter) ??
              (offer.amount === listing?.price
                ? "You offered the full price."
                : `Your offer. The listed price is ${formatPrice(listing?.price ?? offer.listedPrice)}.`)),
          `Expires ${expires} if ${them} doesn't answer.`,
        ],
      };
    case "held":
      return {
        tone: "wait",
        title: `On hold: ${them} accepted another offer`,
        lines: [
          isCounter
            ? `${Them}'s counter comes back by itself if that deal falls through.`
            : "Your offer comes back by itself if that deal falls through.",
          "You don't need to do anything.",
        ],
      };
    case "accepted":
      return {
        tone: "good",
        title: `Accepted: ${them} is saving it for you`,
        lines: [
          free
            ? `Agree on a day with ${them} to pick it up.`
            : `Agree on a day with ${them}, then pay ${amount} when you meet.`,
          ...(listing?.preferredShop ? [`Suggested spot: ${listing.preferredShop.name}.`] : []),
        ],
      };
    case "traded":
      return {
        tone: "good",
        title: "Traded: it's yours",
        lines: [`${Them} marked this as traded. Enjoy the game!`],
      };
    case "rejected":
      return {
        tone: "shut",
        title: isCounter
          ? `You rejected ${them}'s ${amount} counter`
          : `${Them} rejected this ${thing}`,
        lines: [...(isCounter ? [] : note), ...again],
      };
    case "withdrawn":
      return isCounter
        ? {
            tone: "shut",
            title: `${Them} withdrew the ${amount} counter`,
            lines: [...note, ...again],
          }
        : {
            tone: "shut",
            title: `You withdrew this ${thing}`,
            lines: [`${Them} can't accept it anymore.`, ...again],
          };
    case "expired":
      return {
        tone: "shut",
        title: isCounter ? "Expired: you didn't answer in 7 days" : "Expired: no answer in 7 days",
        lines: again,
      };
    case "cancelled":
      return {
        tone: "shut",
        title: cancelledTitle(history, meId, them),
        lines: [
          ...(history.lastBy === meId ? [] : note),
          ...(buyerCanChange ? ["The game is available again."] : []),
        ],
      };
    case "closed":
      return {
        tone: "shut",
        title: listing ? "Traded to someone else" : "Closed: the listing is gone",
        lines: [`Your ${thing} is closed. This conversation stays open.`],
      };
  }
}

function sellerWords(view: OfferView, isCounter: boolean): Words {
  const { them, meId, offer, state, history, listing, buyerCanChange } = view;
  const Them = capitalize(them);
  const amount = formatPrice(offer.amount);
  const free = offer.amount === 0;
  const thing = free ? "request" : "offer";
  const expires = formatDay(offer.expiresAt);
  const again = buyerCanChange ? [`${Them} can still send a new amount.`] : [];
  const note = history.note ? quote(history.note) : null;

  switch (state) {
    case "live": {
      if (isCounter) {
        return {
          tone: "wait",
          title: `Waiting for ${them}`,
          lines: [
            replacedSentence(view, isCounter) ?? `You countered with ${amount}.`,
            `Expires ${expires} if ${them} doesn't answer.`,
          ],
        };
      }
      const deadline = `Expires ${expires} if you don't answer.`;
      if (free) {
        const asked = `${Them} asked for this game.`;
        return {
          tone: "turn",
          title: "Your turn",
          lines: note ? [note, `${asked} ${deadline}`] : [asked, deadline],
        };
      }
      const price = listing?.price ?? offer.listedPrice;
      const fullPrice = offer.amount === price;
      const changed = replacedSentence(view, isCounter);
      return {
        tone: "turn",
        title: "Your turn",
        lines: [
          fullPrice
            ? (changed ?? note ?? `${Them} offered the full price.`)
            : `${changed ?? `${Them} offered ${amount}.`} You're asking ${formatPrice(price)}.`,
          deadline,
        ],
      };
    }
    case "held":
      return {
        tone: "wait",
        title: "On hold",
        lines: [
          isCounter
            ? `You accepted another offer. ${Them} can't accept this counter unless that deal falls through.`
            : `You accepted another offer. ${Them} knows this one is on hold, but not who got the game or for how much.`,
        ],
      };
    case "accepted":
      return {
        tone: "good",
        title: "Deal agreed",
        lines: [
          free
            ? `Agree on a day with ${them} to hand it over.`
            : `Agree on a day with ${them}, and get paid ${amount} when you meet.`,
        ],
      };
    case "traded":
      return { tone: "good", title: `Traded to ${them}`, lines: ["You marked this as traded."] };
    case "rejected":
      return isCounter
        ? {
            tone: "shut",
            title: `${Them} rejected your ${amount} counter`,
            lines: [...(note ? [note] : []), ...again],
          }
        : {
            tone: "shut",
            title: `You rejected this ${thing}`,
            lines: buyerCanChange
              ? [
                  free
                    ? `${Them} can ask again.`
                    : `${Them} can change the offer and send it again.`,
                ]
              : [],
          };
    case "withdrawn":
      return {
        tone: "shut",
        title: isCounter ? `You withdrew your ${amount} counter` : `${Them} withdrew this ${thing}`,
        lines: [...(note && !isCounter ? [note] : []), ...again],
      };
    case "expired":
      return {
        tone: "shut",
        title: isCounter
          ? `Expired: ${them} didn't answer in 7 days`
          : "Expired: you didn't answer in 7 days",
        lines: isCounter
          ? again
          : [`${Them} can send it again. Write to ${them} if you're still interested.`],
      };
    case "cancelled":
      return {
        tone: "shut",
        title: cancelledTitle(history, meId, them),
        lines: [
          ...(note && history.lastBy !== meId ? [note] : []),
          ...(buyerCanChange ? ["Your game is available again."] : []),
        ],
      };
    case "closed":
      return {
        tone: "shut",
        title: listing ? "Closed: the game was traded" : "Closed: the listing is gone",
        lines: ["This conversation stays open."],
      };
  }
}

function cancelledTitle(history: OfferHistory, meId: string, them: string): string {
  if (history.reopened) return "The trade didn't happen";
  if (history.lastBy === null) return "The deal was cancelled";
  return `${history.lastBy === meId ? "You" : capitalize(them)} cancelled the deal`;
}
