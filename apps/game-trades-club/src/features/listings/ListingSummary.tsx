import { type GtcUser, type ListingDetail } from "@omnium/appwrite";
import { useGtcAction } from "@omnium/query";
import { STATUS_LABELS, type Shop } from "@omnium/schemas";
import { useState } from "preact/hooks";
import { errorMessage, formatCityStateZip } from "../../lib/format";
import { buildGoogleMapsUrl } from "../../lib/shops";
import { ShopMap, type ShopMapPoint } from "../../components/ShopMap";
import { Badge, Button, CARD, errorClass } from "../../components/ui";
import { BuyCard } from "./BuyCard";
import { ListingHeading } from "./ListingHeading";
import { SellerCard } from "./SellerCard";

type Props = {
  listing: ListingDetail;
  sellerLabel: string;
  isOwner: boolean;
  me: GtcUser | null;
  isEditing: boolean;
  onEdit: () => void;
};

/** Right column: price and ways to get the game, the seller, and the pickup shop. */
export function ListingSummary({ listing, sellerLabel, isOwner, me, isEditing, onEdit }: Props) {
  return (
    <div class="flex flex-col gap-6">
      {isOwner ? (
        <OwnerCard listing={listing} isEditing={isEditing} onEdit={onEdit} />
      ) : (
        <BuyCard listing={listing} me={me} />
      )}
      <SellerCard listing={listing} sellerLabel={sellerLabel} />
      {listing.preferredShop ? <PreferredShopCard shop={listing.preferredShop} /> : null}
    </div>
  );
}

/** What the seller sees in place of the buy card. */
function OwnerCard({
  listing,
  isEditing,
  onEdit,
}: Pick<Props, "listing" | "isEditing" | "onEdit">) {
  const action = useGtcAction();
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState("");

  const handleDelete = async () => {
    if (deleting) return;
    const confirmed = window.confirm("Delete this listing? This cannot be undone.");
    if (!confirmed) return;

    setDeleting(true);
    setDeleteError("");
    try {
      await action.mutateAsync({ action: "deleteListing", listingId: listing.$id });
      window.location.href = "/browse";
    } catch (error) {
      setDeleteError(errorMessage(error, "Unable to delete this listing. Please try again."));
    } finally {
      setDeleting(false);
    }
  };

  return (
    <section class={CARD} aria-label="Your listing">
      <ListingHeading listing={listing}>
        {listing.status !== "open" ? <Badge>{STATUS_LABELS[listing.status]}</Badge> : null}
      </ListingHeading>
      <p class="mt-4 mb-0 text-[15px] text-ink-muted">This is your listing.</p>
      {isEditing ? null : (
        <div class="mt-4 flex gap-3">
          <Button variant="secondary" shadow="none" onClick={onEdit} disabled={deleting}>
            Edit
          </Button>
          <Button
            variant="secondary"
            shadow="none"
            class="text-flame-strong!"
            onClick={handleDelete}
            disabled={deleting}
          >
            {deleting ? "Deleting…" : "Delete"}
          </Button>
        </div>
      )}
      {deleteError ? (
        <p role="alert" class={`${errorClass} mt-3 mb-0`}>
          {deleteError}
        </p>
      ) : null}
    </section>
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
