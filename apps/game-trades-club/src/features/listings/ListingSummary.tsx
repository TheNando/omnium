import { type GtcUser, type ListingDetail } from "@omnium/appwrite";
import { CARD } from "../../components/ui";
import { BuyCard } from "./BuyCard";
import { ListingHeading } from "./ListingHeading";
import { PickupShopCard } from "./PickupShopCard";
import { SellerCard } from "./SellerCard";

type Props = {
  listing: ListingDetail;
  sellerLabel: string;
  isOwner: boolean;
  me: GtcUser | null;
};

/** Right column: price and ways to get the game, the seller, and the pickup shop. */
export function ListingSummary({ listing, sellerLabel, isOwner, me }: Props) {
  return (
    <div class="flex flex-col gap-6">
      {isOwner ? (
        <>
          <div class={CARD}>
            <ListingHeading listing={listing} />
          </div>
          <p class="m-0 rounded-xl border-2 border-dashed border-ink px-[18px] py-3.5 text-sm leading-normal text-ink-muted">
            Other members see this page without your offers and conversations.
          </p>
        </>
      ) : (
        <>
          <BuyCard listing={listing} me={me} />
          <SellerCard listing={listing} sellerLabel={sellerLabel} />
        </>
      )}
      {listing.preferredShop ? (
        <PickupShopCard
          shop={listing.preferredShop}
          canPropose={!isOwner && listing.status !== "complete"}
        />
      ) : null}
    </div>
  );
}
