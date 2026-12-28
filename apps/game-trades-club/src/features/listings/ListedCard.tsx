import { useEffect, useRef } from "preact/hooks";
import { ListingPreview } from "../../components/ListingCard";
import { Button, labelClass } from "../../components/ui";
import { formatPrice } from "../../lib/format";
import type { NewListing } from "./SellForm";

/** What a seller sees once their game is listed: the card buyers get, and what happens next. */
export function ListedCard({ listing }: { listing: NewListing }) {
  const { id, game, condition, price, photos } = listing;
  const free = price === 0;
  const headingRef = useRef<HTMLHeadingElement>(null);
  // The form or the uploads were here a moment ago.
  useEffect(() => headingRef.current?.focus(), []);

  const next = [
    ...(free
      ? ["Anyone who wants it will ask you in Messages."]
      : [
          `Buyers can take it for ${formatPrice(price)} or offer less.`,
          "Offers and questions arrive in Messages.",
        ]),
    "You can edit the price and photos until you agree a deal.",
  ];

  return (
    <section class="mx-auto max-w-[1016px] overflow-hidden rounded-2xl border-2 border-ink bg-surface shadow-hard">
      <div class="border-b-2 border-ink bg-mint px-5 py-6 sm:px-9 sm:py-8">
        <h1
          ref={headingRef}
          tabIndex={-1}
          class="font-display m-0 text-4xl leading-[1.05] font-extrabold break-words outline-none sm:text-5xl"
        >
          {game.name} is listed
        </h1>
        <p class="mt-2.5 mb-0 text-base leading-normal sm:text-[17px]">
          {free ? "It's on Browse as “Free” now." : "Buyers near you can find it on Browse now."}
        </p>
      </div>
      <div class="flex flex-wrap items-center gap-8 p-5 sm:gap-10 sm:p-9">
        <div class="min-w-0 flex-[0_1_320px]">
          <ListingPreview
            game={game}
            condition={condition}
            price={price}
            photo={photos[0] ?? null}
          />
        </div>
        <div class="min-w-0 flex-[1_1_280px]">
          <h2 class={labelClass}>What happens next</h2>
          <ul class="m-0 flex list-none flex-col gap-3 p-0 text-base leading-normal">
            {next.map((line) => (
              <li key={line} class="flex gap-3">
                <span
                  aria-hidden="true"
                  class="mt-1.5 size-3 shrink-0 rounded-full border-2 border-ink bg-flame"
                />
                {line}
              </li>
            ))}
          </ul>
          <div class="mt-7 flex flex-wrap gap-3 max-sm:flex-col">
            <Button href={`/listings/${id}`} size="lg" shadow="flame">
              See your listing
            </Button>
            <Button href="/add-listing" size="lg" variant="secondary" shadow="none">
              Sell another game
            </Button>
          </div>
        </div>
      </div>
    </section>
  );
}
