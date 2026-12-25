import { useHeroListings, useListings } from "@omnium/query";
import { ListingCard } from "../../components/ListingCard";
import { Button, Eyebrow } from "../../components/ui";

/** How many of the newest listings the section shows. */
export const FRESH_COUNT = 4;

const GRID = "grid grid-cols-[repeat(auto-fill,minmax(min(100%,250px),1fr))] gap-6";

/** "Fresh on the shelf": the newest open listings and a link to Browse. */
export function FreshListings() {
  const fresh = useHeroListings();
  // Same query as the Browse page total, so the two share a cache entry.
  const total = useListings({ available: true });
  const count = total.data?.length;
  const listings = fresh.data;

  return (
    <section
      aria-labelledby="fresh-heading"
      class="mx-auto max-w-[1280px] px-4 pt-16 pb-20 sm:px-8 lg:pt-[88px] lg:pb-24"
    >
      <div class="mb-8 flex flex-wrap items-end justify-between gap-4">
        <div>
          <Eyebrow class="mb-2">Just listed</Eyebrow>
          <h2
            id="fresh-heading"
            class="font-display text-4xl leading-none font-extrabold sm:text-5xl lg:text-[52px]"
          >
            Fresh on the shelf
          </h2>
        </div>
        <a
          href="/browse"
          class="inline-flex items-center gap-1.5 py-2.5 text-base font-bold text-ink underline decoration-2 underline-offset-[3px] hover:text-flame-strong"
        >
          {count ? `Browse all ${count} ${count === 1 ? "game" : "games"}` : "Browse all games"}
          <ArrowIcon />
        </a>
      </div>

      {fresh.isPending ? (
        <SkeletonGrid />
      ) : !listings ? (
        <p class="text-ink-muted">We couldn't load the newest games. Try Browse instead.</p>
      ) : listings.length === 0 ? (
        <EmptyShelf />
      ) : (
        <ul class={GRID}>
          {listings.slice(0, FRESH_COUNT).map((listing, index) => (
            <li key={listing.$id}>
              <ListingCard listing={listing} index={index} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function SkeletonGrid() {
  return (
    <div class={GRID}>
      <p role="status" class="sr-only">
        Loading fresh listings
      </p>
      {Array.from({ length: FRESH_COUNT }, (_, index) => (
        <div
          key={index}
          aria-hidden="true"
          class="overflow-hidden rounded-[14px] border-2 border-ink/20 bg-surface motion-safe:animate-pulse"
        >
          <div class="aspect-[4/3] border-b-2 border-ink/10 bg-line/60" />
          <div class="space-y-3 px-[18px] pt-4 pb-[18px]">
            <div class="h-5 w-3/4 rounded bg-line" />
            <div class="h-4 w-1/2 rounded bg-line/70" />
          </div>
        </div>
      ))}
    </div>
  );
}

function EmptyShelf() {
  return (
    <div class="flex flex-col items-start gap-4 rounded-[18px] border-2 border-ink bg-surface p-6 shadow-hard-lg sm:p-10">
      <h3 class="font-display text-2xl font-bold sm:text-[28px]">Nothing on the shelf yet</h3>
      <p class="max-w-[520px] text-[17px] leading-[1.55]">
        No games are listed right now. Put one of yours up and it shows here first.
      </p>
      <Button href="/add-listing" size="lg" shadow="flame">
        Sell a game
      </Button>
    </div>
  );
}

function ArrowIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      class="size-[18px]"
      fill="none"
      stroke="currentColor"
      stroke-width="2.2"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
    >
      <path d="M5 12h14M13 6l6 6-6 6" />
    </svg>
  );
}
