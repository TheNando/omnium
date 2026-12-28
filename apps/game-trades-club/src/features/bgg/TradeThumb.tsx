import type { BggTradeItem } from "@omnium/schemas";
import { coverColor, gameInitial } from "../../components/ListingCard";
import { cx } from "../../components/ui";

/** The game's picture on BGG, or its first letter. */
export const TradeThumb = ({ trade }: { trade: BggTradeItem }) => (
  <span
    aria-hidden="true"
    class={cx(
      "font-display grid size-11 shrink-0 place-items-center overflow-hidden rounded-lg border-2 border-ink text-[22px] font-extrabold",
      coverColor(trade.gameId),
    )}
  >
    {trade.imageUrl ? (
      <img
        src={trade.imageUrl}
        alt=""
        referrerpolicy="no-referrer"
        loading="lazy"
        class="size-full object-cover"
      />
    ) : (
      gameInitial(trade.name)
    )}
  </span>
);
