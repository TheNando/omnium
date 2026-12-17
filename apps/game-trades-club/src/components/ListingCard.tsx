import { gtc } from "@omnium/appwrite";
import { STATUS_LABELS, type Listing } from "@omnium/schemas";
import { formatCondition, formatPrice } from "../lib/format";

/** Listing fields rendered by a listing card. */
export type ListingCardData = Pick<
  Listing,
  | "$id"
  | "gameName"
  | "rating"
  | "coverImageId"
  | "gameImageFileId"
  | "condition"
  | "price"
  | "status"
  | "hasUnread"
>;

type ListingCardProps = {
  listing: ListingCardData;
};

const PILL_CLASS = "px-3 py-1 rounded-full bg-base-200 text-base-content/80";

/** Renders a linked summary card for a marketplace listing. */
export function ListingCard({ listing }: ListingCardProps) {
  const imageUrl = listing.coverImageId
    ? gtc.listingThumbUrl(listing.coverImageId)
    : listing.gameImageFileId
      ? gtc.gameThumbUrl(listing.gameImageFileId)
      : null;
  const rating =
    listing.rating !== null && listing.rating !== undefined && Number.isFinite(listing.rating)
      ? listing.rating.toFixed(1)
      : null;

  return (
    <a
      href={`/listings/${listing.$id}`}
      class="h-full rounded-2xl border border-base-300 bg-base-100 p-4 flex flex-col gap-4 hover:border-base-content/30 hover:shadow-md transition-all"
    >
      <div class="relative">
        {listing.hasUnread && (
          <div class="absolute top-2 left-2 z-10" title="Unread messages">
            <span class="flex h-3 w-3">
              <span class="animate-ping absolute inline-flex h-full w-full rounded-full bg-primary opacity-75" />
              <span class="relative inline-flex rounded-full h-3 w-3 bg-primary" />
            </span>
          </div>
        )}
        {/* Cropped but anchored at the top center so box titles stay visible. */}
        {imageUrl ? (
          <img
            src={imageUrl}
            alt={listing.gameName}
            class="w-full aspect-[4/3] object-cover object-top rounded-xl bg-base-200"
            loading="lazy"
          />
        ) : (
          <div class="w-full aspect-[4/3] rounded-xl bg-base-200/60 flex items-center justify-center text-base-content/40 text-sm">
            No image
          </div>
        )}
      </div>
      <div class="flex items-start justify-between gap-3">
        <p class="font-display text-xl leading-snug line-clamp-2">{listing.gameName}</p>
        <span class="font-display text-xl leading-snug text-primary shrink-0">
          {formatPrice(listing.price)}
        </span>
      </div>
      <div class="mt-auto pt-4 border-t border-base-300 flex items-center justify-between gap-3 text-sm">
        <div class="flex flex-wrap gap-2">
          <span class={PILL_CLASS}>{formatCondition(listing.condition)}</span>
          {/* Open is the default, so only Pending and Complete get a pill. */}
          {listing.status !== "open" && (
            <span class={PILL_CLASS}>{STATUS_LABELS[listing.status]}</span>
          )}
        </div>
        {rating && (
          <span class="text-base-content/60 whitespace-nowrap" title="BoardGameGeek rating">
            Rating <span class="font-semibold text-base-content tabular-nums">{rating}</span>
          </span>
        )}
      </div>
    </a>
  );
}
