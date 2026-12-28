import { gtc } from "@omnium/appwrite";
import type { Listing } from "@omnium/schemas";
import { coverColor, gameInitial } from "./ListingCard";
import { cx } from "./ui";

type Props = {
  /** Null when it was deleted, undefined when it didn't load. */
  listing: Pick<Listing, "$id" | "coverImageId" | "gameImageFileId"> | null | undefined;
  name: string;
  /** Size, corner radius and size of the initial. */
  class: string;
};

/** A listing's small square picture, or the game's initial without one. */
export function ListingThumb({ listing, name, class: className }: Props) {
  const imageUrl = listing?.coverImageId
    ? gtc.listingThumbUrl(listing.coverImageId)
    : listing?.gameImageFileId
      ? gtc.gameThumbUrl(listing.gameImageFileId)
      : null;
  return (
    <span
      aria-hidden="true"
      class={cx(
        "font-display grid shrink-0 place-items-center overflow-hidden border-2 border-ink font-extrabold",
        listing ? coverColor(listing.$id) : "bg-line text-ink",
        className,
      )}
    >
      {imageUrl ? (
        <img src={imageUrl} alt="" class="size-full bg-paper object-contain" />
      ) : (
        gameInitial(name)
      )}
    </span>
  );
}
