import type { Listing } from "@omnium/schemas";
import { Button, PriceSticker, cx } from "../../components/ui";
import { formatPlayers, formatPlaytime } from "../../lib/gameStats";
import { formatPrice } from "../../lib/format";

export type PileListing = Pick<
  Listing,
  "$id" | "gameName" | "price" | "minPlayers" | "maxPlayers" | "minPlaytime" | "maxPlaytime"
>;

/** Most boxes in the pile. */
export const PILE_SIZE = 5;

type BoxStyle = {
  /** Width, stacking order and spacing of the `<li>`. */
  item: string;
  /** Height, color, shadow, tilt and padding of the box. */
  box: string;
  name: string;
  meta: string;
};

/** The artboard's five boxes, top to bottom. The last one sits flat at the bottom. */
const BOX_STYLES: readonly BoxStyle[] = [
  {
    item: "w-[64%] z-5",
    box: "h-[62px] bg-surface shadow-[5px_5px_0_var(--color-sea)] -rotate-3 px-[18px]",
    name: "text-lg sm:text-[22px]",
    meta: "text-ink-muted",
  },
  {
    item: "w-[80%] z-4",
    box: "h-[86px] bg-flame shadow-[5px_5px_0_var(--color-sea)] rotate-2 px-[22px]",
    name: "text-2xl sm:text-[30px]",
    // Ink on flame fails AA at 13px, so the stats sit on a surface pill.
    meta: "rounded-full bg-surface px-2 py-0.5",
  },
  {
    item: "w-[92%] z-3",
    box: "h-[72px] bg-sea shadow-[5px_5px_0_var(--color-sun)] -rotate-[1.5deg] px-[22px]",
    name: "text-xl sm:text-[26px]",
    meta: "",
  },
  {
    item: "w-[84%] z-2",
    box: "h-[92px] bg-mint shadow-[5px_5px_0_var(--color-sea)] rotate-1 px-[22px]",
    name: "text-2xl sm:text-[30px]",
    meta: "",
  },
  {
    item: "w-full z-1",
    box: "h-[84px] bg-surface shadow-[5px_5px_0_var(--color-flame)] px-4 sm:px-6",
    name: "text-2xl sm:text-[30px]",
    meta: "text-ink-muted",
  },
];
const BOTTOM = BOX_STYLES.length - 1;

/** Style index for box `index` of `count`: the artboard order, with the last box flat. */
const styleIndex = (index: number, count: number) => (index === count - 1 ? BOTTOM : index);

const BOX_BASE =
  "relative flex items-center justify-between gap-3 rounded-lg border-2 border-ink text-ink";
const NAME_BASE = "font-display min-w-0 truncate leading-tight font-extrabold";
const META_BASE = "shrink-0 text-[13px] font-semibold whitespace-nowrap";

const meta = (listing: PileListing) =>
  [
    formatPlayers(listing.minPlayers, listing.maxPlayers),
    formatPlaytime(listing.minPlaytime, listing.maxPlaytime),
  ]
    .filter(Boolean)
    .join(" · ");

export type GamePileProps = {
  /** Newest open listings; the first {@link PILE_SIZE} are shown. */
  listings: readonly PileListing[] | undefined;
  /** Shows a neutral skeleton pile. */
  loading?: boolean;
};

/** Stacked pile of game boxes, one per listing, each linking to its listing. */
export function GamePile({ listings, loading = false }: GamePileProps) {
  if (loading) return <SkeletonPile />;
  const shown = (listings ?? []).slice(0, PILE_SIZE);
  if (shown.length === 0) return <EmptyPile />;

  return (
    <ul aria-label="Just listed" class="flex flex-col items-center pt-3">
      {shown.map((listing, index) => {
        const style = BOX_STYLES[styleIndex(index, shown.length)]!;
        const isTop = index === 0 && shown.length > 1;
        const isBottom = index === shown.length - 1;
        const price = formatPrice(listing.price);
        const stats = meta(listing);
        return (
          // Raised while focused, so the whole focus ring paints over the neighboring boxes.
          <li
            key={listing.$id}
            class={cx("relative focus-within:z-10", index > 0 && "mt-0.5", style.item)}
          >
            <a
              href={`/listings/${listing.$id}`}
              aria-label={`${listing.gameName}, ${price}`}
              class={cx(
                BOX_BASE,
                style.box,
                "no-underline transition-[translate] duration-150 motion-safe:hover:-translate-y-1 motion-safe:focus-visible:-translate-y-1",
              )}
            >
              <span class={cx(NAME_BASE, style.name)}>{listing.gameName}</span>
              {isBottom ? (
                <span class="flex shrink-0 items-center gap-3.5">
                  {stats && <span class={cx(META_BASE, style.meta)}>{stats}</span>}
                  <PriceSticker price={price} size={64} />
                </span>
              ) : (
                stats && <span class={cx(META_BASE, style.meta)}>{stats}</span>
              )}
              {isTop && (
                <PriceSticker
                  price={price}
                  color="flame"
                  rotate={10}
                  class="absolute -top-[22px] -right-[26px]"
                />
              )}
            </a>
          </li>
        );
      })}
    </ul>
  );
}

/** Neutral outline boxes in the pile's shape while listings load. */
function SkeletonPile() {
  return (
    <div class="flex flex-col items-center pt-3">
      <p role="status" class="sr-only">
        Loading games
      </p>
      {BOX_STYLES.map((style, index) => (
        <div
          key={index}
          aria-hidden="true"
          class={cx(
            "relative h-[78px] rounded-lg border-2 border-paper/25 bg-paper/10 motion-safe:animate-pulse",
            index > 0 && "mt-0.5",
            style.item,
          )}
        />
      ))}
    </div>
  );
}

/** Three open slots and a "List a game" prompt when nothing is listed yet. */
function EmptyPile() {
  const [top, middle, bottom] = [BOX_STYLES[0]!, BOX_STYLES[2]!, BOX_STYLES[BOTTOM]!];
  return (
    <div class="flex flex-col items-center pt-3">
      <div class={cx("relative", top.item)}>
        <div class={cx(BOX_BASE, top.box)}>
          <span class={cx(NAME_BASE, top.name)}>Your game here</span>
        </div>
      </div>
      <div class={cx("relative mt-0.5", middle.item)}>
        <div class={cx(BOX_BASE, middle.box)}>
          <span class={cx(NAME_BASE, middle.name)}>Nothing listed yet</span>
        </div>
      </div>
      <div class={cx("relative mt-0.5", bottom.item)}>
        <div class={cx(BOX_BASE, bottom.box)}>
          <span class={cx(NAME_BASE, bottom.name)}>Be the first</span>
          <Button href="/add-listing" variant="primary" class="shrink-0">
            List a game
          </Button>
        </div>
      </div>
    </div>
  );
}
