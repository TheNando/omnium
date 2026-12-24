import { type GtcUser, type ListingDetail } from "@omnium/appwrite";
import { useGtcAction } from "@omnium/query";
import { STATUS_LABELS, type Shop } from "@omnium/schemas";
import { useState } from "preact/hooks";
import {
  errorMessage,
  formatCityStateZip,
  formatCondition,
  formatMemberSince,
  formatPrice,
} from "../../lib/format";
import { buildGoogleMapsUrl } from "../../lib/shops";
import { signInHref } from "../../lib/signIn";
import { MessageForm } from "../../components/MessageForm";
import { ShopMap, type ShopMapPoint } from "../../components/ShopMap";

type Props = {
  listing: ListingDetail;
  sellerLabel: string;
  sellerInitial: string;
  isOwner: boolean;
  me: GtcUser | null;
  isEditing: boolean;
  onEdit: () => void;
};

export function ListingSummary({
  listing,
  sellerLabel,
  sellerInitial,
  isOwner,
  me,
  isEditing,
  onEdit,
}: Props) {
  const action = useGtcAction();
  const [showForm, setShowForm] = useState(false);
  const [sent, setSent] = useState(false);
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
    <div class="flex flex-col gap-6">
      <div>
        <p class="text-xs uppercase tracking-[0.22em] text-primary/80 font-semibold">Listing</p>
        <h1 class="font-display text-3xl md:text-4xl font-medium mt-2 leading-tight">
          {listing.gameName}
        </h1>
        <div class="mt-3 flex flex-wrap items-center gap-3">
          <span class="font-display text-2xl text-primary">{formatPrice(listing.price)}</span>
          <span class="inline-flex items-center gap-1.5 px-2 py-1 rounded-full border border-base-300 bg-base-200/60 text-xs text-base-content/75">
            {formatCondition(listing.condition)}
          </span>
          {listing.status !== "open" && (
            <span class="inline-flex items-center gap-1.5 px-2 py-1 rounded-full border border-base-300 bg-base-200/60 text-xs text-base-content/75">
              {STATUS_LABELS[listing.status]}
            </span>
          )}
          {isOwner && !isEditing ? (
            <div class="ml-auto flex gap-2">
              <button
                type="button"
                class="btn btn-sm btn-outline rounded-lg"
                onClick={onEdit}
                disabled={deleting}
              >
                Edit
              </button>
              <button
                type="button"
                class="btn btn-sm btn-outline btn-error rounded-lg"
                onClick={handleDelete}
                disabled={deleting}
              >
                {deleting ? "Deleting..." : "Delete"}
              </button>
            </div>
          ) : null}
        </div>
        {deleteError ? (
          <div class="mt-3 alert alert-error rounded-xl text-sm">
            <span>{deleteError}</span>
          </div>
        ) : null}
      </div>

      {listing.preferredShop ? <PreferredShopCard shop={listing.preferredShop} /> : null}

      <div class="rounded-2xl border border-base-300 bg-base-100 p-5">
        <h2 class="font-display text-lg">Seller</h2>
        <a
          href={`/users/${listing.userId}`}
          class="mt-3 flex items-center gap-3 -mx-2 px-2 py-1 rounded-xl hover:bg-base-200 transition-colors"
        >
          <div class="w-12 h-12 rounded-full overflow-hidden border border-base-300 bg-base-200 grid place-items-center">
            {listing.seller?.avatarUrl ? (
              <img
                alt={sellerLabel}
                src={listing.seller.avatarUrl}
                referrerpolicy="no-referrer"
                class="w-full h-full object-cover"
              />
            ) : (
              <span class="text-base font-semibold text-base-content/70">{sellerInitial}</span>
            )}
          </div>
          <div class="flex flex-col">
            <span class="font-medium">{sellerLabel}</span>
            <span class="text-xs text-base-content/60">
              Member since {formatMemberSince(listing.seller?.$createdAt ?? listing.$createdAt)}
            </span>
          </div>
        </a>
        <div class="mt-8">
          {sent ? (
            <div class="p-4 bg-success/10 text-success-content rounded-lg border border-success/20 text-sm">
              Message sent! Check your{" "}
              <a href="/inbox" class="link link-primary">
                Inbox
              </a>{" "}
              for replies.
            </div>
          ) : me?.id === listing.userId ? (
            <p class="text-xs text-base-content/55 italic text-center">This is your listing.</p>
          ) : me ? (
            showForm ? (
              <MessageForm
                recipientId={listing.userId}
                recipientName={listing.seller?.name || "the seller"}
                listingId={listing.$id}
                onSuccess={() => setSent(true)}
                onCancel={() => setShowForm(false)}
              />
            ) : (
              <button class="btn btn-primary w-full" onClick={() => setShowForm(true)}>
                Message the Seller
              </button>
            )
          ) : (
            <div class="bg-base-200 p-6 rounded-xl text-center">
              <p class="text-sm mb-4">Sign in to message the owner</p>
              <a href={signInHref(`/listings/${listing.$id}`)} class="btn btn-primary btn-sm">
                Sign in
              </a>
            </div>
          )}
        </div>
      </div>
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
