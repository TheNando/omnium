import type { ListingDetail } from "@omnium/appwrite";
import type { Conversation, Offer, OfferState } from "@omnium/schemas";
import { Button } from "../../components/ui";
import { formatDay, formatPrice } from "../../lib/format";
import { CARD, Strip, type StripTone } from "./ListingHeading";

type Props = {
  listing: ListingDetail;
  thread: Conversation;
  offer: Offer;
  /** The offer's state now, from `currentOfferState`. */
  state: OfferState;
  /** The seller's first name, or null when unknown. */
  sellerName: string | null;
  /** Whether the buyer may send a new amount now. */
  canChange: boolean;
  /** Hides the button while the form is open. */
  isChanging: boolean;
  onChange: () => void;
};

/** The buyer's own offer on this listing, as it stands now. */
export function OfferCard({
  listing,
  thread,
  offer,
  state,
  sellerName,
  canChange,
  isChanging,
  onChange,
}: Props) {
  const { tone, title, lines } = describeOffer({
    listing,
    offer,
    state,
    sellerName,
    canChange,
    isCounter: offer.by !== thread.senderId,
  });
  return (
    <section class={CARD} aria-label="Where your offer stands">
      <Strip tone={tone}>{title}</Strip>
      <p class="font-display m-0 text-5xl leading-none font-extrabold">
        {listing.price === 0 && offer.amount === 0 ? "Free" : formatPrice(offer.amount)}
      </p>
      {lines.map((line, index) => (
        <p
          key={line}
          class={`mt-2.5 mb-0 text-[15px] leading-normal ${index > 0 ? "text-ink-muted" : ""}`}
        >
          {line}
        </p>
      ))}
      {canChange && !isChanging ? (
        <Button
          size="lg"
          shadow="flame"
          class="mt-[18px] w-full"
          data-opens="offer"
          onClick={onChange}
        >
          {listing.price === 0 ? "Ask again" : "Change offer"}
        </Button>
      ) : null}
      <p class="mt-2.5 mb-0">
        <a
          href={`/inbox/${thread.$id}`}
          class="inline-flex min-h-11 items-center text-[15px] font-bold underline decoration-2 underline-offset-4"
        >
          Open the conversation
        </a>
      </p>
    </section>
  );
}

type Description = { tone: StripTone; title: string; lines: string[] };

/** What each state means to the buyer. */
function describeOffer({
  listing,
  offer,
  state,
  sellerName,
  canChange,
  isCounter,
}: Pick<Props, "listing" | "offer" | "state" | "sellerName" | "canChange"> & {
  isCounter: boolean;
}): Description {
  const seller = sellerName ?? "the seller";
  const Seller = sellerName ?? "The seller";
  const amount = formatPrice(offer.amount);
  const free = listing.price === 0;
  const expires = formatDay(offer.expiresAt);
  const tryAgain = canChange ? [free ? "You can ask again." : "You can send a new amount."] : [];

  switch (state) {
    case "live":
      if (isCounter) {
        return {
          tone: "turn",
          title: `Your turn: ${Seller} countered`,
          lines: [`${Seller} will take ${amount}.`, `Expires ${expires} if you don't answer.`],
        };
      }
      return {
        tone: "wait",
        title: `Waiting for ${seller}`,
        lines: [
          free
            ? "You asked for this game."
            : offer.amount === listing.price
              ? "You offered the full price."
              : `Your offer. The listed price is ${formatPrice(listing.price)}.`,
          `Expires ${expires} if ${seller} doesn't answer.`,
        ],
      };
    case "held":
      return {
        tone: "wait",
        title: `On hold: ${seller} accepted another offer`,
        lines: [
          "Your offer comes back by itself if that deal falls through.",
          "You don't need to do anything.",
        ],
      };
    case "accepted":
      return {
        tone: "good",
        title: `Accepted: ${seller} is saving it for you`,
        lines: [
          offer.amount === 0
            ? `Agree on a day with ${seller} to pick it up.`
            : `Agree on a day with ${seller}, then pay ${amount} when you meet.`,
          ...(listing.preferredShop ? [`Suggested spot: ${listing.preferredShop.name}.`] : []),
        ],
      };
    case "traded":
      return {
        tone: "good",
        title: "Traded: it's yours",
        lines: [`${Seller} marked this as traded. Enjoy the game!`],
      };
    case "rejected":
      return {
        tone: "shut",
        title: isCounter
          ? `You rejected the ${amount} counter`
          : `${Seller} rejected this ${free ? "request" : "offer"}`,
        lines: tryAgain,
      };
    case "withdrawn":
      return {
        tone: "shut",
        title: isCounter
          ? `${Seller} withdrew the ${amount} counter`
          : `You withdrew this ${free ? "request" : "offer"}`,
        lines: tryAgain,
      };
    case "expired":
      return { tone: "shut", title: "Expired: no answer in 7 days", lines: tryAgain };
    case "cancelled":
      return {
        tone: "shut",
        title: "The deal was cancelled",
        lines: canChange ? ["The game is available again.", ...tryAgain] : [],
      };
    case "closed":
      return {
        tone: "shut",
        title: "Traded to someone else",
        lines: ["Your offer is closed. This conversation stays open."],
      };
  }
}
