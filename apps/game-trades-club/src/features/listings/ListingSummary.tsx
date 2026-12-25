import { type GtcUser, type ListingDetail } from "@omnium/appwrite";
import type { Shop } from "@omnium/schemas";
import { formatCityStateZip } from "../../lib/format";
import { buildGoogleMapsUrl } from "../../lib/shops";
import { ShopMap, type ShopMapPoint } from "../../components/ShopMap";
import { CARD } from "../../components/ui";
import { BuyCard } from "./BuyCard";
import { ListingHeading } from "./ListingHeading";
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
      {listing.preferredShop ? <PreferredShopCard shop={listing.preferredShop} /> : null}
    </div>
  );
}

type PreferredShopCardProps = {
  shop: Shop;
};

function PreferredShopCard({ shop }: PreferredShopCardProps) {
  const mapsHref = buildGoogleMapsUrl(shop);
  const hasCoords = shop.latitude !== null && shop.longitude !== null;
  const points: ShopMapPoint[] = hasCoords
    ? [
        {
          id: shop.$id,
          name: shop.name,
          city: shop.city,
          address: shop.address,
          websiteUrl: shop.websiteUrl,
          latitude: shop.latitude as number,
          longitude: shop.longitude as number,
        },
      ]
    : [];

  return (
    <div class="rounded-2xl border border-base-300 bg-base-100 p-5">
      <h2 class="font-display text-lg">Suggested meetup</h2>
      <div class="mt-3">
        <p class="font-medium">{shop.name}</p>
        {shop.address ? <p class="text-sm text-base-content/70">{shop.address}</p> : null}
        <p class="text-sm text-base-content/70">
          {formatCityStateZip(shop.city, shop.state, shop.zip)}
        </p>
        {shop.websiteUrl ? (
          <a
            class="text-sm text-primary hover:underline break-all"
            href={shop.websiteUrl}
            target="_blank"
            rel="noreferrer"
          >
            {shop.websiteUrl}
          </a>
        ) : null}
      </div>
      {hasCoords ? (
        <div class="mt-4">
          <ShopMap
            points={points}
            className="h-48 w-full rounded-xl border border-base-300"
            zoom={14}
          />
        </div>
      ) : null}
      <div class="mt-4 flex flex-wrap gap-2">
        <a
          class="btn btn-sm btn-outline rounded-lg"
          href={mapsHref}
          target="_blank"
          rel="noreferrer"
        >
          Open in Google Maps
        </a>
      </div>
      <p class="mt-3 text-xs text-base-content/55">
        The seller suggested this spot. You can propose a different one once messaging is available.
      </p>
    </div>
  );
}
