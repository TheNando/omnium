import type { TargetedSubmitEvent } from "preact";
import { useLocation } from "preact-iso";
import { useHeroListings, useShops } from "@omnium/query";
import { Star } from "../../components/decor/Star";
import { Button, Chip } from "../../components/ui";
import { GamePile } from "./GamePile";
import { mostCommonPlace } from "../../lib/shops";

/** Preset Browse filters offered under the search box. */
export const QUICK_PICKS = [
  { label: "2 players", href: "/browse?players=2" },
  { label: "Under 30 min", href: "/browse?time=short" },
  { label: "Party games", href: "/browse?category=1030" },
  { label: "$5 and under", href: "/browse?price_max=5" },
] as const;

/** Landing page hero: headline, game search, quick picks and a pile of the newest listings. */
export function Hero() {
  const { route } = useLocation();
  const shops = useShops();
  const listings = useHeroListings();
  const city = shops.data ? mostCommonPlace(shops.data) : null;

  const onSearch = (event: TargetedSubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    const value = new FormData(event.currentTarget).get("q");
    const q = typeof value === "string" ? value.trim() : "";
    route(q ? `/browse?q=${encodeURIComponent(q)}` : "/browse");
  };

  return (
    <section class="relative overflow-hidden border-b-2 border-ink bg-ink text-paper">
      <Star class="absolute top-[12%] left-[3%] size-[22px] text-sun" />
      <Star class="absolute top-[8%] left-[47%] size-4 text-mint" />
      <Star class="absolute top-[46%] right-[4%] size-[26px] text-paper" />
      <Star class="absolute bottom-[9%] left-[40%] size-[18px] text-sea" />
      <span aria-hidden="true" class="dots absolute top-[7%] right-[3%] h-16 w-[120px]" />
      <span aria-hidden="true" class="dots dots-mint absolute bottom-[6%] left-[2%] h-12 w-24" />

      <div class="relative mx-auto flex max-w-[1280px] flex-wrap items-center gap-14 px-4 pt-14 pb-16 sm:px-8 lg:pt-[72px] lg:pb-[88px]">
        <div class="rise-in min-w-0 flex-[1_1_520px]">
          {/* The min height holds the chip's space while shops load. */}
          <div class="mb-5 flex min-h-[33px]">
            {(city || !shops.isPending) && (
              <Chip icon={<MapPinIcon />}>
                {city ? `Now trading in ${city}` : "Now trading locally"}
              </Chip>
            )}
          </div>

          <h1 class="font-display text-5xl leading-[0.94] font-extrabold tracking-[-0.035em] sm:text-6xl lg:text-7xl xl:text-[84px]">
            Got games?
            <br />
            Want games?
            <br />
            <span class="text-sun">Join the club.</span>
          </h1>

          <p class="mt-7 max-w-[540px] text-lg leading-normal sm:text-xl">
            Buy, sell and swap board games with players near you. Agree on a price in the app, then
            hand the box over at a local game shop.
          </p>

          <form role="search" onSubmit={onSearch} class="mt-8 flex max-w-[600px] flex-wrap gap-2.5">
            <label class="flex h-[58px] flex-[1_1_320px] items-center gap-2.5 rounded-xl border-2 border-ink bg-surface px-4 text-ink shadow-hard shadow-flame focus-within:outline-3 focus-within:outline-offset-3 focus-within:outline-flame">
              <SearchIcon />
              <span class="sr-only">Search games</span>
              <input
                type="search"
                name="q"
                placeholder="What do you want to play?"
                autocomplete="off"
                class="min-w-0 flex-1 bg-transparent text-[17px] text-ink outline-none placeholder:text-ink-muted"
              />
            </label>
            <Button type="submit" variant="accent" size="lg" shadow="flame" class="h-[58px]">
              Search
            </Button>
          </form>

          <div class="mt-5 flex flex-wrap items-center gap-x-2 gap-y-3 text-sm font-semibold">
            <span class="mr-1">Try:</span>
            {QUICK_PICKS.map((pick) => (
              <Chip key={pick.href} variant="light" href={pick.href}>
                {pick.label}
              </Chip>
            ))}
          </div>
        </div>

        <div class="min-w-0 flex-[1_1_440px]">
          <GamePile listings={listings.data} loading={listings.isPending} />
        </div>
      </div>
    </section>
  );
}

function MapPinIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      class="size-4"
      fill="none"
      stroke="currentColor"
      stroke-width="2"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
    >
      <path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z" />
      <circle cx="12" cy="10" r="3" />
    </svg>
  );
}

function SearchIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      class="size-[22px] shrink-0"
      fill="none"
      stroke="currentColor"
      stroke-width="2"
      stroke-linecap="round"
      aria-hidden="true"
    >
      <circle cx="11" cy="11" r="8" />
      <path d="m21 21-4.3-4.3" />
    </svg>
  );
}
