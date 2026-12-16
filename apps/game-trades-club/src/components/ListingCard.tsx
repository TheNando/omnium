import { gtc } from "@omnium/appwrite";
import { STATUS_LABELS, type Listing } from "@omnium/schemas";
import { formatCondition, formatPrice } from "../lib/format";
import { RatingHexagon } from "./RatingHexagon";

/** Listing fields rendered by a listing card. */
export type ListingCardData = Pick<
  Listing,
  | "$id"
  | "description"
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
  showDescription?: boolean;
};

/** Renders a linked summary card for a marketplace listing. */
export function ListingCard({ listing, showDescription = false }: ListingCardProps) {
  return (
    <a
      href={`/listings/${listing.$id}`}
      class="h-full rounded-2xl border border-base-300 bg-base-100 shadow-sm p-5 flex flex-col gap-3 hover:border-base-content/30 hover:shadow-md transition-all"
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
        {/* Square thumbnails, cropped but anchored at the top center so box titles stay visible. */}
        {listing.coverImageId ? (
          <img
            src={gtc.listingThumbUrl(listing.coverImageId)}
            alt={listing.gameName}
            class="w-full aspect-square object-cover object-top rounded-xl border border-base-300 bg-base-200"
            loading="lazy"
          />
        ) : listing.gameImageFileId ? (
          <img
            src={gtc.gameThumbUrl(listing.gameImageFileId)}
            alt={listing.gameName}
            class="w-full aspect-square object-cover object-top rounded-xl border border-base-300 bg-base-200"
            loading="lazy"
          />
        ) : (
          <div class="w-full aspect-square rounded-xl border border-base-300 bg-base-200/60 flex items-center justify-center text-base-content/40 text-sm">
            No image
          </div>
        )}
        <RatingHexagon rating={listing.rating} class="absolute top-2 right-2" />
      </div>
      <div class="flex items-baseline justify-between gap-3">
        <p class="font-display text-xl leading-tight truncate">{listing.gameName}</p>
        <span class="font-display text-lg text-primary">{formatPrice(listing.price)}</span>
      </div>
      <div class="flex flex-wrap gap-2 text-xs">
        <span class="inline-flex items-center gap-1.5 px-2 py-1 rounded-full border border-base-300 bg-base-200/60 text-base-content/75">
          {formatCondition(listing.condition)}
        </span>
        {/* Open is the default, so only Pending and Complete get a pill. */}
        {listing.status !== "open" && (
          <span class="inline-flex items-center gap-1.5 px-2 py-1 rounded-full border border-base-300 bg-base-200/60 text-base-content/75">
            {STATUS_LABELS[listing.status]}
          </span>
        )}
      </div>
      {showDescription ? (
        listing.description ? (
          <p class="text-sm text-base-content/70 leading-relaxed line-clamp-4">
            {listing.description}
          </p>
        ) : (
          <p class="text-sm text-base-content/50 italic">No description provided.</p>
        )
      ) : null}
    </a>
  );
}
