import { useListing, useMe } from "@omnium/query";
import { useState } from "preact/hooks";
import { ListingGallery } from "./ListingGallery";
import { ListingSummary } from "./ListingSummary";

/** Renders a listing and its seller, images, and messaging actions. */
export function ListingsPage({ id }: { id?: string }) {
  const [activeImageId, setActiveImageId] = useState<string | null>(null);
  const { data: me = null } = useMe();
  const listingQuery = useListing(id ?? "");
  const listing = listingQuery.data ?? null;
  const loading = !!id && listingQuery.isPending;
  const error =
    !id || listingQuery.data === null
      ? "Listing not found."
      : listingQuery.isError
        ? "Unable to load this listing right now."
        : "";

  if (loading) {
    return (
      <div class="max-w-5xl mx-auto px-4 md:px-8 py-10">
        <div class="rounded-2xl border border-base-300 bg-base-200/60 p-4 text-base-content/75">
          <span>Loading listing...</span>
        </div>
      </div>
    );
  }

  if (error || !listing) {
    return (
      <div class="max-w-5xl mx-auto px-4 md:px-8 py-10">
        <div class="alert alert-error rounded-xl">
          <span>{error || "Listing not found."}</span>
        </div>
        <div class="mt-6">
          <a href="/browse" class="btn btn-ghost rounded-xl border border-base-300">
            Back to listings
          </a>
        </div>
      </div>
    );
  }

  const activeImage =
    listing.images.find((image) => image.$id === activeImageId) ?? listing.images[0] ?? null;
  const sellerLabel = listing.seller?.name ?? "A neighbor";
  const sellerInitial = sellerLabel.slice(0, 1).toUpperCase();
  const isOwner = me !== null && me.id === listing.userId;

  return (
    <div class="min-h-screen bg-base-100 text-base-content">
      <section class="max-w-5xl mx-auto px-4 md:px-8 pt-8 md:pt-10 pb-4">
        <a
          href="/browse"
          class="inline-flex items-center gap-1.5 text-sm text-base-content/65 hover:text-base-content"
        >
          <svg
            viewBox="0 0 24 24"
            class="w-4 h-4 fill-none stroke-current"
            stroke-width="2"
            aria-hidden="true"
          >
            <path stroke-linecap="round" stroke-linejoin="round" d="M19 12H5M11 18l-6-6 6-6" />
          </svg>
          All listings
        </a>
      </section>

      <section class="max-w-5xl mx-auto px-4 md:px-8 pb-16 grid md:grid-cols-[1.1fr_1fr] gap-8 md:gap-10">
        <ListingGallery
          images={listing.images}
          activeImage={activeImage}
          onSelect={setActiveImageId}
          gameName={listing.gameName}
          gameImageFileId={listing.gameImageFileId}
        />
        <ListingSummary
          listing={listing}
          sellerLabel={sellerLabel}
          sellerInitial={sellerInitial}
          isOwner={isOwner}
          me={me}
        />
      </section>
    </div>
  );
}
