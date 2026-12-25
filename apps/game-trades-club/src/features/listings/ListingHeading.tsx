import type { ComponentChildren } from "preact";
import type { ListingDetail } from "@omnium/appwrite";
import { formatCondition, formatPrice } from "../../lib/format";

type Props = {
  listing: ListingDetail;
  /** Shown next to the condition, e.g. the listing's status. */
  children?: ComponentChildren;
};

/** Name, year, price and condition. */
export function ListingHeading({ listing, children }: Props) {
  return (
    <>
      <h1 class="font-display m-0 text-4xl leading-[1.05] font-extrabold break-words lg:text-5xl">
        {listing.gameName}
      </h1>
      {listing.gameYear ? (
        <p class="mt-1.5 mb-0 text-[15px] text-ink-muted">Published {listing.gameYear}</p>
      ) : null}
      <div class="mt-4 flex flex-wrap items-center gap-3.5">
        <span class="font-display text-[44px] leading-none font-extrabold lg:text-[56px]">
          {listing.price === 0 ? "Free" : formatPrice(listing.price)}
        </span>
        <span class="rounded-full border-2 border-ink bg-paper px-3 py-1 text-sm font-bold">
          {formatCondition(listing.condition)}
        </span>
        {children}
      </div>
    </>
  );
}
