import { useFilterOptions, useListings } from "@omnium/query";
import { useEffect, useMemo, useState } from "preact/hooks";
import { ListingCard } from "../../components/ListingCard";
import {
  emptyGamesFilters,
  gamesFiltersToSearch,
  isEmptyGamesFilters,
  parseGamesFiltersFromSearch,
  toListingFilters,
  type GamesFilterState,
} from "./gamesFilters";
import { FilterSidebar } from "./FilterSidebar";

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

/** Renders the searchable, filterable listing catalog. */
export function BrowsePage() {
  const [filters, setFilters] = useState<GamesFilterState>(readFiltersFromUrl);
  const listingFilters = useMemo(() => toListingFilters(filters), [filters]);
  const listingsQuery = useListings(listingFilters);
  const listings = listingsQuery.data ?? [];
  const loading = listingsQuery.isPending;
  const error = listingsQuery.isError ? "Unable to load listings right now." : "";
  const { data: filterOptions } = useFilterOptions();
  const categories = filterOptions?.categories ?? [];
  const mechanics = filterOptions?.mechanics ?? [];

  useEffect(() => writeFiltersToUrl(filters), [filters]);

  const updateFilters = (patch: Partial<GamesFilterState>) => {
    setFilters((prev) => ({ ...prev, ...patch }));
  };

  const clearFilters = () => setFilters(emptyGamesFilters());

  const onChangeQuery = (query: string) => updateFilters({ query });

  const hasFilters = !isEmptyGamesFilters(filters);

  return (
    <div class="min-h-screen bg-base-100 text-base-content">
      <section class="relative overflow-hidden border-b border-base-300 bg-base-200 bg-paper">
        <div class="absolute inset-0 bg-dotgrid opacity-[0.25] pointer-events-none" />
        <div class="relative z-10 max-w-6xl mx-auto px-4 md:px-8 pt-14 pb-10">
          <p class="text-xs uppercase tracking-[0.22em] text-primary/80 font-semibold">Browse</p>
          <h1 class="font-display text-4xl md:text-5xl font-medium mt-2 leading-tight">
            All Listings
          </h1>
          <p class="mt-3 text-base-content/70 max-w-xl">
            See what neighbors are trading. Pick a game, message the owner, and set up a meetup at a
            local shop.
          </p>
        </div>
      </section>

      <section class="max-w-6xl mx-auto px-4 md:px-8 py-10 grid gap-8 lg:grid-cols-[1fr_18rem]">
        <div>
          <div class="mb-5">
            <label class="input input-bordered flex items-center gap-3 h-12 rounded-xl bg-base-100 shadow-sm">
              <span class="text-base-content/45" aria-hidden="true">
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="2"
                  stroke-linecap="round"
                  stroke-linejoin="round"
                  class="size-5"
                >
                  <circle cx="11" cy="11" r="8" />
                  <path d="m21 21-4.3-4.3" />
                </svg>
              </span>
              <input
                type="search"
                class="grow min-w-0"
                placeholder="Search games or listing notes"
                aria-label="Search listings"
                value={filters.query}
                onInput={(event) => onChangeQuery(event.currentTarget.value)}
              />
            </label>
          </div>

          {loading ? (
            <div class="rounded-2xl border border-base-300 bg-base-200/60 p-4 text-base-content/75">
              <span>Loading listings...</span>
            </div>
          ) : error ? (
            <div class="alert alert-error rounded-xl">
              <span>{error}</span>
            </div>
          ) : listings.length === 0 ? (
            <div class="rounded-2xl border border-base-300 bg-base-200/60 p-8 shadow-sm text-center">
              <h2 class="font-display text-2xl">
                {hasFilters ? "No listings match your filters" : "No listings yet"}
              </h2>
              <p class="mt-2 text-base-content/70">
                {hasFilters
                  ? "Try loosening or clearing your filters to see more listings."
                  : "Be the first to share a game with your neighbors."}
              </p>
              <div class="mt-6 flex justify-center gap-2">
                {hasFilters ? (
                  <button type="button" class="btn btn-outline rounded-xl" onClick={clearFilters}>
                    Clear filters
                  </button>
                ) : null}
                <a href="/add-listing" class="btn btn-primary rounded-xl">
                  List a game
                </a>
              </div>
            </div>
          ) : (
            <ul class="grid sm:grid-cols-2 xl:grid-cols-3 gap-5">
              {listings.map((listing) => (
                <li key={listing.$id}>
                  <ListingCard listing={listing} showDescription />
                </li>
              ))}
            </ul>
          )}
        </div>

        <aside class="lg:sticky lg:top-20 lg:self-start">
          <FilterSidebar
            filters={filters}
            categories={categories}
            mechanics={mechanics}
            hasFilters={hasFilters}
            onChange={updateFilters}
            onClear={clearFilters}
          />
        </aside>
      </section>
    </div>
  );
}
