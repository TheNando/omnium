import { type GtcUser, type ListingDetail } from "@omnium/appwrite";
import { useGtcAction } from "@omnium/query";
import {
  CONDITION_OPTIONS,
  STATUS_LABELS,
  type ListingCondition,
  type Shop,
} from "@omnium/schemas";
import { useState } from "preact/hooks";
import {
  dollarsToCents,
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
};

export function ListingSummary({ listing, sellerLabel, sellerInitial, isOwner, me }: Props) {
  const action = useGtcAction();
  const [isEditing, setIsEditing] = useState(false);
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
                onClick={() => setIsEditing(true)}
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

      {isEditing ? (
        <ListingEditForm
          listing={listing}
          onCancel={() => setIsEditing(false)}
          onSaved={() => setIsEditing(false)}
        />
      ) : (
        <div class="rounded-2xl border border-base-300 bg-base-100 p-5">
          <h2 class="font-display text-lg">Description</h2>
          {listing.description ? (
            <p class="mt-2 text-base-content/75 leading-relaxed whitespace-pre-wrap">
              {listing.description}
            </p>
          ) : (
            <p class="mt-2 text-base-content/50 italic">No description provided.</p>
          )}
        </div>
      )}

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

type ListingEditFormProps = {
  listing: ListingDetail;
  onCancel: () => void;
  onSaved: () => void;
};

function ListingEditForm({ listing, onCancel, onSaved }: ListingEditFormProps) {
  const [description, setDescription] = useState(listing.description ?? "");
  const [condition, setCondition] = useState<ListingCondition>(listing.condition);
  const [price, setPrice] = useState(String(Math.round(listing.price / 100)));
  const action = useGtcAction();
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState("");

  const submit = async (event: Event) => {
    event.preventDefault();
    setFormError("");

    const priceCents = dollarsToCents(price);
    if (priceCents === null) {
      setFormError("Enter price in dollars.");
      return;
    }

    setSaving(true);
    try {
      await action.mutateAsync({
        action: "updateListing",
        listingId: listing.$id,
        listing: { description: description.trim(), condition, price: priceCents },
      });
      onSaved();
    } catch (error) {
      setFormError(errorMessage(error, "Unable to save changes. Please try again."));
    } finally {
      setSaving(false);
    }
  };

  return (
    <form
      class="rounded-2xl border border-base-300 bg-base-100 p-5 flex flex-col gap-4"
      onSubmit={submit}
    >
      <h2 class="font-display text-lg">Edit listing</h2>

      <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div class="flex flex-col gap-1.5">
          <label class="text-sm font-medium" for="edit-listing-condition">
            Condition
          </label>
          <select
            id="edit-listing-condition"
            aria-label="Condition"
            class="select select-bordered rounded-xl"
            value={condition}
            onInput={(event) =>
              setCondition((event.currentTarget as HTMLSelectElement).value as ListingCondition)
            }
          >
            {CONDITION_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </div>

        <div class="flex flex-col gap-1.5">
          <label class="text-sm font-medium" for="edit-listing-price">
            Price ($)
          </label>
          <input
            id="edit-listing-price"
            aria-label="Price ($)"
            class="input input-bordered rounded-xl"
            type="number"
            inputMode="numeric"
            min="0"
            step="1"
            required
            value={price}
            onInput={(event) => setPrice((event.currentTarget as HTMLInputElement).value)}
          />
        </div>
      </div>

      <div class="flex flex-col gap-1.5">
        <label class="text-sm font-medium" for="edit-listing-description">
          Description
        </label>
        <textarea
          id="edit-listing-description"
          aria-label="Description"
          class="textarea textarea-bordered rounded-xl min-h-32"
          maxLength={5000}
          value={description}
          onInput={(event) => setDescription((event.currentTarget as HTMLTextAreaElement).value)}
        />
      </div>

      {formError ? (
        <div class="alert alert-error rounded-xl text-sm">
          <span>{formError}</span>
        </div>
      ) : null}

      <div class="flex flex-wrap gap-2 justify-end">
        <button
          type="button"
          class="btn btn-ghost rounded-lg border border-base-300"
          onClick={onCancel}
          disabled={saving}
        >
          Cancel
        </button>
        <button type="submit" class="btn btn-primary rounded-lg" disabled={saving}>
          {saving ? "Saving..." : "Save changes"}
        </button>
      </div>
    </form>
  );
}
