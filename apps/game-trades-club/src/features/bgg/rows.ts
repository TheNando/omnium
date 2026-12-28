import type { BggImportItem } from "@omnium/query";
import {
  MAX_LISTING_DESCRIPTION_LENGTH,
  type BggTradeItem,
  type ListingCondition,
} from "@omnium/schemas";
import { dollarsToCents, formatCondition, priceLabel } from "../../lib/format";
import { priceProblem } from "../listings/ListingFields";

/** What the member entered for one game. */
export type Row = {
  selected: boolean;
  /** Empty until chosen, so nothing goes up as "Good" by accident. */
  condition: ListingCondition | "";
  /** As typed. Kept while Free is chosen, in case they change their mind. */
  price: string;
  free: boolean;
  description: string;
};

export const newRow = (trade: BggTradeItem): Row => ({
  selected: true,
  condition: "",
  price: "",
  free: false,
  description: (trade.comment ?? "").slice(0, MAX_LISTING_DESCRIPTION_LENGTH),
});

export const needsCondition = (row: Row) => row.condition === "";
export const needsPrice = (row: Row) => !row.free && priceProblem(row.price) !== null;
export const isReady = (row: Row) => !needsCondition(row) && !needsPrice(row);

/** "a condition and a price", for a row that isn't ready. */
export const missingText = (row: Row) =>
  [needsCondition(row) && "a condition", needsPrice(row) && "a price"]
    .filter(Boolean)
    .join(" and ");

/** A game on its way to being listed. */
export type Entry = { trade: BggTradeItem; item: BggImportItem };

/** Only for rows that are ready. */
export const toEntry = (trade: BggTradeItem, row: Row, shopId: string): Entry => ({
  trade,
  item: {
    gameId: trade.gameId,
    condition: row.condition as ListingCondition,
    price: row.free ? 0 : dollarsToCents(row.price)!,
    status: "open",
    description: row.description.trim(),
    preferredShopId: shopId || null,
  },
});

/** "Like New · $5" */
export const entrySummary = ({ item }: Entry) =>
  `${formatCondition(item.condition)} · ${priceLabel(Number(item.price))}`;

export const countGames = (count: number) => `${count} ${count === 1 ? "game" : "games"}`;
