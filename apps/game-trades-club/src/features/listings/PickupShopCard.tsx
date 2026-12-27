import type { Shop } from "@omnium/schemas";
import { PinMap } from "../../components/PinMap";
import { Button, CARD } from "../../components/ui";
import { formatCityStateZip } from "../../lib/format";
import { buildGoogleMapsUrl } from "../../lib/shops";

type Props = {
  shop: Shop;
  /** Tells a buyer the spot is only a suggestion. */
  canPropose: boolean;
};

/** The shop where the seller would like to meet. */
export function PickupShopCard({ shop, canPropose }: Props) {
  const located = shop.latitude !== null && shop.longitude !== null;
  return (
    <section class={CARD}>
      <h2 class="m-0 mb-3 text-[13px] font-bold tracking-[0.1em] text-ink-muted uppercase">
        Preferred pickup shop
      </h2>
      {located ? (
        <PinMap pins={[{ id: shop.$id, x: 50, y: 62.5 }]} class="mb-3.5 h-[150px]" />
      ) : null}
      <p class="font-display m-0 text-[22px] leading-tight font-bold break-words">{shop.name}</p>
      <p class="mt-1 mb-0 text-[15px] leading-normal break-words text-ink-muted">
        {shop.address ? <span class="block">{shop.address}</span> : null}
        <span class="block">{formatCityStateZip(shop.city, shop.state, shop.zip)}</span>
      </p>
      <div class="mt-3.5 flex flex-wrap items-center gap-x-[18px] gap-y-2">
        <Button
          href={buildGoogleMapsUrl(shop)}
          target="_blank"
          rel="noreferrer"
          variant="secondary"
          shadow="none"
          class="min-h-12"
        >
          Open in Google Maps
        </Button>
        {shop.websiteUrl ? (
          <a
            href={shop.websiteUrl}
            target="_blank"
            rel="noreferrer"
            class="inline-flex min-h-11 items-center text-[15px] font-bold underline decoration-2 underline-offset-4"
          >
            Shop website
          </a>
        ) : null}
      </div>
      {canPropose ? (
        <p class="mt-3 mb-0 text-sm leading-normal text-ink-muted">
          The seller suggested this spot. You can propose another in your message.
        </p>
      ) : null}
    </section>
  );
}
