import type { ComponentChildren } from "preact";
import { gtc } from "@omnium/appwrite";
import { STATUS_LABELS, type Listing } from "@omnium/schemas";
import { formatCondition, formatPrice } from "../lib/format";
import { formatPlayers, formatPlaytime, weightLabel } from "../lib/gameStats";
import { Badge, cx } from "./ui";

/** Listing fields rendered by a listing card. */
export type ListingCardData = Pick<
  Listing,
  | "$id"
  | "gameName"
  | "rating"
  | "coverImageId"
  | "gameImageFileId"
  | "condition"
  | "price"
  | "status"
  | "minPlayers"
  | "maxPlayers"
  | "minPlaytime"
  | "maxPlaytime"
  | "weight"
>;

export type ListingCardProps = {
  listing: ListingCardData;
  /** Position in the grid; picks the cover color. Defaults to a hash of the listing id. */
  index?: number;
  /** The viewer owns the listing and has an unread thread about it. */
  unread?: boolean;
};

/** Cover colors, cycled by position: flame, sun, navy (ink), teal (sea). */
const COVER_COLORS = [
  "bg-flame text-ink",
  "bg-sun text-ink",
  "bg-ink text-sun",
  "bg-sea text-ink",
] as const;

/** Stable small hash of a string, so a card keeps its color without a grid index. */
function hashString(value: string): number {
  let hash = 0;
  for (let i = 0; i < value.length; i++) hash = (hash * 31 + value.charCodeAt(i)) | 0;
  return Math.abs(hash);
}

export function coverColor(listingId: string, index?: number): string {
  const position = index ?? hashString(listingId);
  return COVER_COLORS[((position % 4) + 4) % 4]!;
}

const ICON_PROPS = {
  viewBox: "0 0 24 24",
  class: "size-4 shrink-0",
  fill: "none",
  stroke: "currentColor",
  "stroke-width": 2,
  "aria-hidden": true,
} as const;

const PlayersIcon = () => (
  <svg {...ICON_PROPS} stroke-linecap="round" stroke-linejoin="round">
    <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
    <circle cx="9" cy="7" r="4" />
    <path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" />
  </svg>
);

const PlaytimeIcon = () => (
  <svg {...ICON_PROPS} stroke-linecap="round">
    <circle cx="12" cy="12" r="10" />
    <path d="M12 6v6l4 2" />
  </svg>
);

const WeightIcon = () => (
  <svg {...ICON_PROPS} stroke-linejoin="round">
    <path d="m12 2 10 5-10 5L2 7l10-5Z" />
    <path d="m2 17 10 5 10-5M2 12l10 5 10-5" />
  </svg>
);

const StarIcon = () => (
  <svg
    viewBox="0 0 24 24"
    class="size-[13px] shrink-0 fill-sun stroke-ink"
    stroke-width="2"
    stroke-linejoin="round"
    aria-hidden="true"
  >
    <path d="m12 2 3.1 6.3 6.9 1-5 4.9 1.2 6.8L12 17.8 5.8 21l1.2-6.8-5-4.9 6.9-1L12 2Z" />
  </svg>
);

/** Pulsing dot for the unread badge; the global reduced-motion rule stops the ping. */
const UnreadDot = () => (
  <span class="relative flex size-2 shrink-0" aria-hidden="true">
    <span class="absolute inline-flex size-full animate-ping rounded-full bg-flame opacity-75 motion-reduce:hidden" />
    <span class="relative inline-flex size-2 rounded-full bg-flame-strong" />
  </span>
);

type Stat = { label: string; value: string; icon: ComponentChildren };

/** Renders a linked summary card for a marketplace listing. */
export function ListingCard({ listing, index, unread = false }: ListingCardProps) {
  const imageUrl = listing.coverImageId
    ? gtc.listingThumbUrl(listing.coverImageId)
    : listing.gameImageFileId
      ? gtc.gameThumbUrl(listing.gameImageFileId)
      : null;
  const rating =
    typeof listing.rating === "number" && Number.isFinite(listing.rating)
      ? listing.rating.toFixed(1)
      : null;
  const initial = Array.from(listing.gameName.trim())[0]?.toUpperCase() ?? "?";

  const players = formatPlayers(listing.minPlayers, listing.maxPlayers);
  const playtime = formatPlaytime(listing.minPlaytime, listing.maxPlaytime);
  const weight = weightLabel(listing.weight);
  const stats: Stat[] = [];
  if (players) stats.push({ label: "Players", value: players, icon: <PlayersIcon /> });
  if (playtime) stats.push({ label: "Playtime", value: playtime, icon: <PlaytimeIcon /> });
  if (weight) stats.push({ label: "Complexity", value: weight, icon: <WeightIcon /> });

  // Badges sit on the cover's corners; with a photo they straddle the frame's corners.
  const badgeInset = imageUrl ? "top-2.5" : "top-3.5";

  return (
    <a
      href={`/listings/${listing.$id}`}
      class="lift flex h-full flex-col overflow-hidden rounded-[14px] border-2 border-ink bg-surface text-ink no-underline shadow-hard"
    >
      {/* The details come first in the DOM so the link's name starts with the game name;
          `order-first` draws the cover above them. */}
      <div class="flex flex-1 flex-col gap-3 px-[18px] pt-4 pb-[18px]">
        <div class="flex items-start justify-between gap-3">
          <h3 class="font-display m-0 line-clamp-2 text-[19px] leading-[1.2] font-bold">
            {listing.gameName}
          </h3>
          <span class="font-display shrink-0 text-2xl leading-none font-extrabold">
            {formatPrice(listing.price)}
          </span>
        </div>
        {stats.length > 0 && (
          <ul class="m-0 mt-auto flex list-none flex-wrap gap-x-3 gap-y-1.5 p-0 text-sm font-medium text-ink-muted">
            {stats.map((stat) => (
              <li key={stat.label} class="inline-flex items-center gap-[5px]">
                {stat.icon}
                <span class="sr-only">{stat.label}: </span>
                {stat.value}
              </li>
            ))}
          </ul>
        )}
      </div>
      <div
        class={cx(
          "halftone-circle relative order-first flex aspect-[4/3] items-end overflow-hidden border-b-2 border-ink p-[18px]",
          coverColor(listing.$id, index),
        )}
      >
        <div
          class={cx(
            "absolute z-[2] flex flex-col items-start gap-1.5",
            badgeInset,
            imageUrl ? "left-2.5" : "left-3.5",
          )}
        >
          <Badge>{formatCondition(listing.condition)}</Badge>
          {/* Open is the default, so only Pending and Complete get a badge. */}
          {listing.status !== "open" && <Badge>{STATUS_LABELS[listing.status]}</Badge>}
          {unread && (
            <Badge icon={<UnreadDot />} title="Unread messages">
              Unread
            </Badge>
          )}
        </div>
        {rating && (
          <Badge
            title="BoardGameGeek rating"
            icon={<StarIcon />}
            class={cx("absolute z-[2]", badgeInset, imageUrl ? "right-2.5" : "right-3.5")}
          >
            BGG {rating}
          </Badge>
        )}
        {imageUrl ? (
          // Framed photo inset in the colored cover. The right/bottom inset is 6px larger to
          // make room for the hard shadow, so the colored margin reads even on all sides and
          // the halftone circle shows in the bottom-right margin, behind the frame.
          <div class="absolute top-4 right-[22px] bottom-[22px] left-4 z-[1] overflow-hidden rounded-[10px] border-2 border-ink bg-paper shadow-hard">
            {/* Decorative: the game name is the card's heading. Anchored at the top so box
                titles stay visible. */}
            <img
              src={imageUrl}
              alt=""
              class="size-full object-cover object-top"
              loading="lazy"
              decoding="async"
            />
          </div>
        ) : (
          <span
            class="font-display text-[112px] leading-[0.78] font-extrabold select-none"
            aria-hidden="true"
          >
            {initial}
          </span>
        )}
      </div>
    </a>
  );
}
