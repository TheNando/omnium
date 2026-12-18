import type { Listing } from "@omnium/schemas";
import { useHeroListings, useMe } from "@omnium/query";
import { Button, Eyebrow, cx } from "../../components/ui";
import { formatCondition, formatPrice } from "../../lib/format";
import { signInHref } from "../../lib/signIn";

const IMPORT_PATH = "/import/bgg";

/** Names for the example rows when there are fewer than three listings. Not game titles. */
const PLACEHOLDER_NAMES = [
  "A game from your shelf",
  "One that never hits the table",
  "Your next game",
];

/** How many example rows the import list shows. */
const ROW_COUNT = 3;

type ExampleListing = Pick<Listing, "$id" | "gameName" | "condition" | "price">;
type Row = { key: string; name: string; detail: string; done: boolean };

/**
 * Example import rows: real open listing names, the first two "priced" and the third waiting
 * for a price; empty slots get generic placeholder rows.
 */
export function importExampleRows(listings: readonly ExampleListing[] | undefined): Row[] {
  return Array.from({ length: ROW_COUNT }, (_, index): Row => {
    const listing = listings?.[index];
    if (!listing) {
      return {
        key: `placeholder-${index}`,
        name: PLACEHOLDER_NAMES[index]!,
        detail: "Set a price",
        done: false,
      };
    }
    const done = index < ROW_COUNT - 1;
    return {
      key: listing.$id,
      name: listing.gameName,
      detail: done
        ? `${formatCondition(listing.condition)} · ${formatPrice(listing.price)}`
        : "Set a price",
      done,
    };
  });
}

/** Sun card about importing a BoardGameGeek For Trade list. */
export function BggImportCard() {
  const { data: me } = useMe();
  const { data: listings } = useHeroListings();
  const rows = importExampleRows(listings);

  return (
    <div class="focus-ink flex flex-col gap-[18px] rounded-[18px] border-2 border-ink bg-sun p-6 text-ink shadow-hard-lg sm:p-10">
      <Eyebrow tone="ink">BoardGameGeek import</Eyebrow>
      <h2 class="font-display text-3xl leading-[1.05] font-extrabold sm:text-[38px]">
        Your For Trade list, listed in a minute.
      </h2>
      <p class="text-[17px] leading-[1.55]">
        Link your BGG username and we bring in every game you've marked For Trade. Set a condition
        and price for each, and they go live.
      </p>

      <div
        role="img"
        aria-label="Example import list"
        class="mt-1 overflow-hidden rounded-xl border-2 border-ink bg-surface"
      >
        {rows.map((row, index) => (
          <div
            key={row.key}
            class={cx(
              "flex items-center gap-3 px-4 py-3.5",
              index < rows.length - 1 && "border-b-2 border-line",
            )}
          >
            <Checkbox checked={row.done} />
            <span class="min-w-0 flex-1 truncate font-semibold">{row.name}</span>
            <span class="shrink-0 text-sm text-ink-muted">{row.detail}</span>
          </div>
        ))}
      </div>

      <Button
        href={me ? IMPORT_PATH : signInHref(IMPORT_PATH)}
        size="lg"
        shadow="flame"
        class="mt-1.5 self-start"
      >
        Link your BGG account
      </Button>
    </div>
  );
}

function Checkbox({ checked }: { checked: boolean }) {
  return checked ? (
    <span aria-hidden="true" class="grid size-6 shrink-0 place-items-center rounded-md bg-ink">
      <svg
        viewBox="0 0 24 24"
        class="size-4 stroke-sun"
        fill="none"
        stroke-width="3"
        stroke-linecap="round"
        stroke-linejoin="round"
      >
        <path d="m5 12 5 5L20 7" />
      </svg>
    </span>
  ) : (
    <span aria-hidden="true" class="size-6 shrink-0 rounded-md border-2 border-ink" />
  );
}
