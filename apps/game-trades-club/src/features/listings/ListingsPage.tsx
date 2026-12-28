import { type GtcUser, type ListingDetail } from "@omnium/appwrite";
import { useListing, useMe } from "@omnium/query";
import { useLocation } from "preact-iso";
import { useEffect, useRef, useState } from "preact/hooks";
import { useDocumentTitle } from "../../lib/useDocumentTitle";
import { useMediaQuery } from "../../lib/useMediaQuery";
import { AboutGame } from "./AboutGame";
import { ListingEditForm } from "./ListingEditForm";
import { ListingGallery } from "./ListingGallery";
import { BackLink, COLUMNS, ListingProblem, ListingSkeleton, PAGE } from "./ListingStates";
import { ListingSummary } from "./ListingSummary";
import { OffersSection, ThreadScreen } from "./OffersSection";
import { OwnerBar } from "./OwnerBar";

/** Renders a listing and its seller, images, and messaging actions. */
export function ListingsPage({ id }: { id?: string }) {
  const { data: me = null, isPending: checkingMe } = useMe();
  const listingQuery = useListing(id ?? "");
  const listing = listingQuery.data ?? null;
  // Wait for the visitor too, so a member never sees the signed-out card first.
  const loading = !!id && (listingQuery.isPending || checkingMe);
  const failed = !listing && listingQuery.isError;

  useDocumentTitle(
    listing?.gameName ?? (loading || failed || !id ? "Listing" : "Listing not found"),
  );

  if (loading) return <ListingSkeleton />;
  if (!listing) {
    return <ListingProblem onRetry={failed ? () => void listingQuery.refetch() : undefined} />;
  }
  // Keyed, so the picked photo and open forms don't carry over to another listing.
  return <ListingView key={listing.$id} listing={listing} me={me} />;
}

function ListingView({ listing, me }: { listing: ListingDetail; me: GtcUser | null }) {
  const { query, route } = useLocation();
  // "Add photos" after an import links straight to editing.
  const linkedToEdit = "edit" in (query ?? {});
  const [editRequested, setIsEditing] = useState(linkedToEdit);
  const [addingPhotos, setAddingPhotos] = useState(false);
  // A traded listing has nothing left to edit, even when the trade came from another tab.
  const isOwner = me !== null && me.id === listing.userId;
  const isEditing = isOwner && editRequested && listing.status !== "complete";
  const sellerLabel = listing.seller?.name ?? "A neighbor";
  const wide = useMediaQuery("(min-width: 768px)");
  // In the address, so the phone's back button returns to the list.
  const threadId = query?.["thread"] ?? null;
  const lastThreadId = useRef<string | null>(null);
  if (threadId) lastThreadId.current = threadId;

  const photosRef = useRef<HTMLDivElement>(null);
  // The offers can push the photos off the screen, and those are what the link was for.
  useEffect(() => {
    if (linkedToEdit && isEditing) photosRef.current?.scrollIntoView();
  }, []);
  const stopEditing = () => {
    setIsEditing(false);
    // So that reloading doesn't open the form again.
    if (linkedToEdit) route(`/listings/${listing.$id}`, true);
  };

  if (isOwner && !wide && threadId) {
    return <ThreadScreen listing={listing} meId={me.id} threadId={threadId} />;
  }

  return (
    <div class={PAGE}>
      <BackLink />
      {isOwner ? (
        <>
          <OwnerBar
            listing={listing}
            meId={me.id}
            isEditing={isEditing}
            onEdit={() => setIsEditing(true)}
          />
          <OffersSection
            key={wide ? "tabs" : "list"}
            listing={listing}
            meId={me.id}
            wide={wide}
            threadId={lastThreadId.current}
          />
        </>
      ) : null}
      {/* DOM order is the mobile order: pictures, summary, then the details. */}
      <div class={COLUMNS}>
        <div ref={photosRef} class="min-w-0 scroll-mt-24">
          <ListingGallery
            listingId={listing.$id}
            images={listing.images}
            gameName={listing.gameName}
            gameImageFileId={listing.gameImageFileId}
            isEditing={isEditing}
            onBusyChange={setAddingPhotos}
          />
        </div>
        <div class="min-w-0 lg:row-span-2">
          <ListingSummary listing={listing} sellerLabel={sellerLabel} isOwner={isOwner} me={me} />
        </div>
        <div class="flex min-w-0 flex-col gap-7">
          {isEditing ? (
            <ListingEditForm
              listing={listing}
              addingPhotos={addingPhotos}
              onCancel={stopEditing}
              onSaved={stopEditing}
            />
          ) : (
            <section class="rounded-2xl border-2 border-ink bg-surface p-6 shadow-hard">
              <h2 class="font-display m-0 text-2xl font-extrabold">From the seller</h2>
              {listing.description ? (
                <p class="mt-3 mb-0 leading-relaxed break-words whitespace-pre-wrap">
                  {listing.description}
                </p>
              ) : (
                <p class="mt-3 mb-0 text-ink-muted">
                  {isOwner
                    ? "No description yet."
                    : "No description yet. Ask the seller about the box and pieces."}
                </p>
              )}
            </section>
          )}
          <AboutGame listing={listing} />
        </div>
      </div>
    </div>
  );
}
