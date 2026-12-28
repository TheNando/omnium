import { useUnreadListingIds } from "@omnium/query";
import { LISTING_STATUS_VALUES, STATUS_LABELS, type Listing } from "@omnium/schemas";
import { useState } from "preact/hooks";
import { ListingCard } from "../../components/ListingCard";
import { Button, LinkButton, ToggleToken } from "../../components/ui";

const GRID =
  "m-0 grid list-none grid-cols-[repeat(auto-fill,minmax(min(100%,270px),1fr))] gap-6 p-0";

type Props = {
  /** The member's first name, or null when they have none. */
  name: string | null;
  isOwner: boolean;
  /** Undefined until they load. */
  listings: Listing[] | undefined;
  failed: boolean;
  onRetry: () => void;
};

/** A member's games, one status at a time. */
export function ProfileListings({ name, isOwner, listings, failed, onRetry }: Props) {
  const [chosen, setChosen] = useState<Listing["status"]>("open");
  const unreadIds = useUnreadListingIds();

  const groups = LISTING_STATUS_VALUES.map((status) => ({
    status,
    games: (listings ?? []).filter((listing) => listing.status === status),
  })).filter((group) => group.games.length > 0);
  // The chosen status can run out of games, or have none to begin with.
  const shown = groups.find((group) => group.status === chosen) ?? groups[0];
  const onlyOpen = groups.every((group) => group.status === "open");

  return (
    <section aria-labelledby="profile-listings">
      <div class="mb-[22px] flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <h2
          id="profile-listings"
          class="font-display m-0 text-[27px] leading-[1.1] font-extrabold wrap-anywhere sm:text-[32px]"
        >
          {isOwner ? "Your listings" : name ? `${name}'s games` : "Games"}
        </h2>
        {onlyOpen ? null : (
          <div role="group" aria-label="Show listings by status" class="flex flex-wrap gap-2">
            {groups.map(({ status, games }) => (
              <ToggleToken
                key={status}
                pressed={status === shown?.status}
                onClick={() => setChosen(status)}
              >
                {STATUS_LABELS[status]} {games.length}
              </ToggleToken>
            ))}
          </div>
        )}
      </div>
      {shown ? (
        <ul class={GRID}>
          {shown.games.map((listing, i) => (
            <li key={listing.$id}>
              <ListingCard
                listing={listing}
                // Four colors in four columns would make each column one color, so shift each row.
                index={i + Math.floor(i / 4)}
                unread={unreadIds.has(listing.$id)}
              />
            </li>
          ))}
        </ul>
      ) : listings ? (
        <NoListings name={name} isOwner={isOwner} />
      ) : failed ? (
        <div
          role="alert"
          class="max-w-[520px] rounded-xl border-2 border-flame-strong bg-white px-4 py-3 text-[15px] font-semibold text-flame-strong"
        >
          <p class="m-0">These games didn't load.</p>
          <LinkButton onClick={onRetry}>Try again</LinkButton>
        </div>
      ) : (
        <div role="status">
          <span class="sr-only">Loading games</span>
          <SkeletonCards />
        </div>
      )}
    </section>
  );
}

function NoListings({ name, isOwner }: Pick<Props, "name" | "isOwner">) {
  return (
    <div class="max-w-[520px] rounded-2xl border-2 border-dashed border-ink px-6 py-7">
      <h3 class="font-display m-0 text-[22px] leading-[1.2] font-extrabold">
        {isOwner
          ? "You haven't listed anything yet"
          : `${name ?? "This member"} has nothing for sale right now`}
      </h3>
      {isOwner ? (
        <p class="mt-2.5 mb-0 text-[15px] leading-[1.55]">
          List one game, or bring in the ones you marked For Trade on BoardGameGeek.
        </p>
      ) : null}
      <div class="mt-[18px] flex flex-wrap gap-3">
        {isOwner ? (
          <>
            <Button href="/add-listing">Sell a game</Button>
            <Button href="/import/bgg" variant="secondary" shadow="none">
              Import from BGG
            </Button>
          </>
        ) : (
          <Button href="/browse" variant="secondary" shadow="none">
            Browse other games
          </Button>
        )}
      </div>
    </div>
  );
}

/** Heading and cards while the profile loads. */
export function ListingsSkeleton() {
  return (
    <div aria-hidden="true">
      <div class="mb-[22px] h-9 w-52 rounded-lg bg-line motion-safe:animate-pulse" />
      <SkeletonCards />
    </div>
  );
}

function SkeletonCards() {
  return (
    <div aria-hidden="true" class={`${GRID} motion-safe:animate-pulse`}>
      {Array.from({ length: 4 }, (_, i) => (
        <div key={i}>
          <div class="aspect-[4/3] rounded-[14px] bg-line" />
          <div class="mt-3 h-5 w-3/4 rounded bg-line" />
          <div class="mt-2.5 h-4 w-1/2 rounded bg-line" />
        </div>
      ))}
    </div>
  );
}
