import { gtc, type InboxThread, type ListingDetail } from "@omnium/appwrite";
import type { ListingStatus } from "@omnium/schemas";
import { coverColor } from "../../components/ListingCard";
import { Badge, Button, cx } from "../../components/ui";
import { firstName, formatCondition, formatPrice } from "../../lib/format";
import { standing } from "../threads/standing";

const STATUS: Record<ListingStatus, { label: string; color: string }> = {
  open: { label: "Open", color: "bg-mint!" },
  pending: { label: "Pending", color: "bg-sun!" },
  complete: { label: "Traded", color: "bg-line!" },
};

type Props = {
  thread: InboxThread;
  /** Null when it was deleted, undefined when it didn't load. */
  listing: ListingDetail | null | undefined;
  meId: string;
  onRetry: () => void;
};

/** The listing a conversation is about: who sells it, for how much, and whether it's still there. */
export function ConversationListing({ thread, listing, meId, onRetry }: Props) {
  // In a listing's conversation the buyer is always the person who started it.
  const isSeller = thread.senderId !== meId;
  const seller = firstName(thread.otherUser?.name) ?? "Your neighbor";
  const gone = listing === null;
  const who = isSeller
    ? `${gone ? "You were" : "You're"} selling this`
    : `${seller} ${gone ? "was" : "is"} selling this`;
  const name = listing?.gameName ?? thread.listingGameName ?? "A game";
  const status = listing
    ? STATUS[listing.status]
    : { label: gone ? "Listing deleted" : "Didn't load", color: "bg-line!" };
  const sellerHasDeal = isSeller && standing(thread, listing, meId)?.state === "accepted";
  const note =
    listing === undefined
      ? "You can still read and write messages. The offer comes back once the listing loads."
      : sellerHasDeal
        ? "Once you've met, mark it as traded on the listing. You can cancel the deal there too."
        : null;

  return (
    <section
      aria-label="Listing"
      class="flex flex-wrap items-center gap-x-4 gap-y-3 rounded-2xl border-2 border-ink bg-surface p-3 md:p-4"
    >
      <Cover listing={listing} name={name} />
      <div class="min-w-0 flex-[1_1_180px]">
        <p class="m-0 text-sm font-semibold text-ink-muted">{who}</p>
        <h2 class="font-display mt-0.5 mb-0 text-2xl leading-[1.15] font-extrabold break-words">
          {name}
        </h2>
        <p class="mt-1.5 mb-0 flex flex-wrap items-center gap-x-2.5 gap-y-1.5 text-[15px] font-semibold">
          {listing ? (
            <span>
              {formatPrice(listing.price)} · {formatCondition(listing.condition)}
            </span>
          ) : null}
          <Badge class={status.color}>{status.label}</Badge>
        </p>
        {note ? <p class="mt-2 mb-0 text-sm leading-normal text-ink-muted">{note}</p> : null}
      </div>
      {listing ? (
        <Button
          href={`/listings/${listing.$id}`}
          variant="secondary"
          shadow="none"
          class="min-h-12 flex-auto md:flex-none"
        >
          View listing
        </Button>
      ) : listing === undefined ? (
        <Button
          variant="secondary"
          shadow="none"
          class="min-h-12 flex-auto md:flex-none"
          onClick={onRetry}
        >
          Try again
        </Button>
      ) : null}
    </section>
  );
}

function Cover({ listing, name }: { listing: ListingDetail | null | undefined; name: string }) {
  const imageUrl = listing?.coverImageId
    ? gtc.listingThumbUrl(listing.coverImageId)
    : listing?.gameImageFileId
      ? gtc.gameThumbUrl(listing.gameImageFileId)
      : null;
  return (
    <span
      aria-hidden="true"
      class={cx(
        "font-display grid size-[68px] shrink-0 place-items-center overflow-hidden rounded-[10px] border-2 border-ink text-4xl font-extrabold",
        listing ? coverColor(listing.$id) : "bg-line text-ink",
      )}
    >
      {imageUrl ? (
        <img src={imageUrl} alt="" class="size-full bg-paper object-contain" />
      ) : (
        (Array.from(name.trim())[0]?.toUpperCase() ?? "?")
      )}
    </span>
  );
}
