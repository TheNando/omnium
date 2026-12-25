import { useFilterOptions, useListings, useShops, useUnreadListingIds } from "@omnium/query";
import type { ComponentChildren } from "preact";
import { useEffect, useId, useMemo, useRef, useState } from "preact/hooks";
import { ListingCard } from "../../components/ListingCard";
import { Button } from "../../components/ui";
import { ActiveFilters } from "./ActiveFilters";
import { BrowseHeader } from "./BrowseHeader";
import { mostCommonPlace } from "../../lib/shops";
import { useDocumentTitle } from "../../lib/useDocumentTitle";
import { browseSubtitle, resultCountText } from "./browseSummary";
import { FilterSidebar } from "./FilterSidebar";
import { SortSelect } from "./SortSelect";
import {
  activeFilterChips,
  emptyGamesFilters,
  gamesFiltersToSearch,
  isEmptyGamesFilters,
  parseGamesFiltersFromSearch,
  toListingFilters,
  type GamesFilterState,
} from "./gamesFilters";

function readFiltersFromUrl(): GamesFilterState {
  if (typeof window === "undefined") return emptyGamesFilters();
  return parseGamesFiltersFromSearch(new URLSearchParams(window.location.search));
}

function writeFiltersToUrl(state: GamesFilterState) {
  if (typeof window === "undefined") return;
  const params = gamesFiltersToSearch(state);
  const query = params.toString();
  const nextUrl = `${window.location.pathname}${query ? `?${query}` : ""}`;
  window.history.replaceState(null, "", nextUrl);
}

const GRID = "grid grid-cols-[repeat(auto-fill,minmax(min(100%,240px),1fr))] gap-[22px]";

/** Renders the searchable, filterable listing catalog. */
export function BrowsePage() {
  useDocumentTitle("Browse games");
  const [filters, setFilters] = useState<GamesFilterState>(readFiltersFromUrl);
  const unreadIds = useUnreadListingIds();
  const listingFilters = useMemo(
    () => ({ ...toListingFilters(filters), available: true as const }),
    [filters],
  );
  const listingsQuery = useListings(listingFilters);
  // The unfiltered set, for the subtitle and "n of M" count. Shares its cache entry with
  // `listingsQuery` whenever no filters are active and the sort is the default.
  const totalQuery = useListings({ available: true });
  const shopsQuery = useShops();
  const shops = useMemo(() => shopsQuery.data ?? [], [shopsQuery.data]);
  const { data: filterOptions } = useFilterOptions();
  const categories = filterOptions?.categories ?? [];
  const mechanics = filterOptions?.mechanics ?? [];

  useEffect(() => writeFiltersToUrl(filters), [filters]);

  const updateFilters = (patch: Partial<GamesFilterState>) => {
    setFilters((prev) => ({ ...prev, ...patch }));
  };
  // Clearing filters keeps the chosen sort: it is an order, not a filter.
  const clearFilters = () => setFilters((prev) => ({ ...emptyGamesFilters(), sort: prev.sort }));

  // Mobile only: the filter panel starts collapsed; at lg and up it is always shown.
  const [filtersOpen, setFiltersOpen] = useState(false);
  const filtersPanelId = useId();
  const resultsRef = useRef<HTMLElement>(null);
  const showResults = () => {
    setFiltersOpen(false);
    resultsRef.current?.scrollIntoView({ block: "start" });
  };

  const hasFilters = !isEmptyGamesFilters(filters);
  const chips = activeFilterChips(filters, { categories, mechanics, shops });
  const listings = listingsQuery.data ?? [];
  const total = totalQuery.data?.length;

  const place = useMemo(() => mostCommonPlace(shops), [shops]);
  const subtitle = browseSubtitle(shopsQuery.isPending ? undefined : total, place);
  const countText = listingsQuery.isSuccess
    ? resultCountText(listings.length, total, hasFilters)
    : listingsQuery.isError
      ? null
      : "Finding games…";

  return (
    <>
      <BrowseHeader
        subtitle={subtitle}
        query={filters.query}
        onQueryChange={(query) => updateFilters({ query })}
      >
        <SortSelect value={filters.sort} onChange={(sort) => updateFilters({ sort })} />
      </BrowseHeader>

      <div class="mx-auto grid max-w-[1280px] items-start gap-8 px-4 pt-9 pb-24 sm:px-6 lg:grid-cols-[minmax(260px,300px)_minmax(0,1fr)] lg:px-8">
        <aside aria-label="Filters">
          {/* Below lg the filters collapse behind this toggle so results show first. */}
          <button
            type="button"
            class="flex h-14 w-full cursor-pointer items-center gap-3 rounded-xl border-2 border-ink bg-surface px-4 text-left text-[17px] font-bold text-ink shadow-hard lg:hidden"
            aria-expanded={filtersOpen}
            aria-controls={filtersPanelId}
            onClick={() => setFiltersOpen((open) => !open)}
          >
            <FilterIcon />
            <span class="flex-1">
              Filters
              {chips.length > 0 && (
                <>
                  {" "}
                  <span class="ml-1 inline-grid min-w-6 place-items-center rounded-full bg-ink px-1.5 text-sm text-sun">
                    {chips.length}
                    <span class="sr-only"> active</span>
                  </span>
                </>
              )}
            </span>
            <ChevronIcon open={filtersOpen} />
          </button>
          <div id={filtersPanelId} class={filtersOpen ? "mt-4 lg:mt-0" : "hidden lg:block"}>
            <FilterSidebar
              filters={filters}
              categories={categories}
              mechanics={mechanics}
              shops={shops}
              shopsPending={shopsQuery.isPending}
              hasFilters={hasFilters}
              onChange={updateFilters}
              onClear={clearFilters}
            />
            <Button class="mt-4 w-full lg:hidden" onClick={showResults}>
              {listingsQuery.isSuccess
                ? `Show ${listings.length} ${listings.length === 1 ? "game" : "games"}`
                : "Show games"}
            </Button>
          </div>
        </aside>

        <section
          ref={resultsRef}
          aria-labelledby="browse-results-heading"
          class="min-w-0 scroll-mt-24"
        >
          <h2 id="browse-results-heading" class="sr-only">
            Results
          </h2>
          <ActiveFilters
            countText={countText}
            chips={chips}
            onChange={updateFilters}
            onClearAll={clearFilters}
          />

          {listingsQuery.isPending ? (
            <LoadingGrid />
          ) : listingsQuery.isError ? (
            <div
              role="alert"
              class="rounded-2xl border-2 border-ink bg-surface px-6 py-8 text-center shadow-hard"
            >
              <p class="font-display text-2xl font-extrabold text-flame-strong">
                We couldn't load games right now.
              </p>
              <p class="mt-2 text-ink-muted">Check your connection and try again.</p>
              <Button variant="secondary" class="mt-5" onClick={() => void listingsQuery.refetch()}>
                Try again
              </Button>
            </div>
          ) : listings.length > 0 ? (
            <ul class={GRID}>
              {listings.map((listing, i) => (
                <li key={listing.$id}>
                  <ListingCard listing={listing} index={i} unread={unreadIds.has(listing.$id)} />
                </li>
              ))}
            </ul>
          ) : hasFilters && total !== 0 ? (
            <EmptyState
              title="No games match those filters"
              body="Loosen a filter, or clear them all to see every game for trade."
              action={<Button onClick={clearFilters}>Clear filters</Button>}
            />
          ) : (
            <EmptyState
              title="No listings yet"
              body="Be the first to share a game with your neighbors."
              action={<Button href="/add-listing">Sell a game</Button>}
            />
          )}
        </section>
      </div>
    </>
  );
}

function FilterIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      class="size-5 shrink-0"
      fill="none"
      stroke="currentColor"
      stroke-width="2"
      stroke-linecap="round"
      aria-hidden="true"
    >
      <path d="M4 6h16M7 12h10M10 18h4" />
    </svg>
  );
}

function ChevronIcon({ open }: { open: boolean }) {
  return (
    <svg
      viewBox="0 0 24 24"
      class={`size-5 shrink-0 transition-transform ${open ? "rotate-180" : ""}`}
      fill="none"
      stroke="currentColor"
      stroke-width="2.2"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
    >
      <path d="m6 9 6 6 6-6" />
    </svg>
  );
}

function EmptyState({
  title,
  body,
  action,
}: {
  title: string;
  body: string;
  action: ComponentChildren;
}) {
  return (
    <div class="rounded-2xl border-2 border-ink bg-surface px-8 py-12 text-center shadow-hard">
      <h3 class="font-display text-[30px] leading-tight font-extrabold">{title}</h3>
      <p class="mx-auto mt-2.5 max-w-[420px] text-base leading-normal text-ink-muted">{body}</p>
      <div class="mt-[22px] flex justify-center">{action}</div>
    </div>
  );
}

function LoadingGrid() {
  return (
    <div role="status">
      <span class="sr-only">Loading games…</span>
      <ul class={GRID} aria-hidden="true">
        {Array.from({ length: 6 }, (_, i) => (
          <li
            key={i}
            class="overflow-hidden rounded-[14px] border-2 border-line bg-surface motion-safe:animate-pulse"
          >
            <div class="aspect-[4/3] border-b-2 border-line bg-line/50" />
            <div class="flex flex-col gap-3 px-[18px] pt-4 pb-[18px]">
              <div class="h-5 w-3/4 rounded bg-line" />
              <div class="h-4 w-1/2 rounded bg-line/70" />
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
