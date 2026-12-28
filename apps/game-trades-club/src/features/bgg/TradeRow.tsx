import {
  CONDITION_OPTIONS,
  MAX_LISTING_DESCRIPTION_LENGTH,
  type BggTradeItem,
  type ListingCondition,
} from "@omnium/schemas";
import { MoneyInput } from "../../components/MoneyInput";
import { Badge, cx, errorClass, fieldClass } from "../../components/ui";
import { priceProblem } from "../listings/ListingFields";
import { TradeThumb } from "./TradeThumb";
import { needsCondition, needsPrice, type Row } from "./rows";

/** One column on phones, a table-like row on wide screens. */
const GRID =
  "grid grid-cols-[24px_minmax(0,1fr)] items-center gap-x-3 gap-y-2.5 px-4 py-3.5 lg:grid-cols-[24px_minmax(180px,1.2fr)_148px_210px_minmax(180px,1fr)] lg:gap-x-4 lg:px-5 lg:py-4";
export const CHECKBOX = "m-0 size-6 shrink-0 cursor-pointer accent-ink";

type Props = {
  trade: BggTradeItem;
  row: Row;
  /** Its fields are `{id}-condition` and `{id}-price`, for moving focus to them. */
  id: string;
  /** They tried to list, so what's missing is now an error. */
  tried: boolean;
  onChange: (change: Partial<Row>) => void;
};

/** A game that can be listed. Filling anything in also selects it. */
export function TradeRow({ trade, row, id, tried, onChange }: Props) {
  const { name, year } = trade;
  const noCondition = tried && row.selected && needsCondition(row);
  // A wrong price is wrong right away, an empty one only once they try.
  const badPrice = row.selected && needsPrice(row) && (tried || row.price.trim() !== "");
  const errors = [
    noCondition && "Choose a condition.",
    badPrice && (row.price.trim() ? priceProblem(row.price) : "Add a price, or choose Free."),
  ].filter(Boolean);
  const describedBy = errors.length > 0 ? `${id}-errors` : undefined;
  // On phones a game that's left out is just its name.
  const field = cx("col-span-2 lg:col-span-1", !row.selected && "max-lg:hidden");

  return (
    <li class={cx(GRID, !row.selected && "bg-paper")}>
      <input
        id={id}
        type="checkbox"
        class={CHECKBOX}
        aria-label={`List ${name}`}
        checked={row.selected}
        onChange={(event) => onChange({ selected: event.currentTarget.checked })}
      />
      <label for={id} class="flex min-w-0 cursor-pointer items-center gap-3">
        <TradeThumb trade={trade} />
        <TradeName name={name} year={year} />
      </label>
      <select
        id={`${id}-condition`}
        class={cx(fieldClass, "h-12 scroll-my-32", field)}
        aria-label={`Condition for ${name}`}
        aria-invalid={noCondition}
        aria-describedby={describedBy}
        value={row.condition}
        onChange={(event) =>
          onChange({
            condition: event.currentTarget.value as ListingCondition | "",
            selected: true,
          })
        }
      >
        <option value="">Condition</option>
        {CONDITION_OPTIONS.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
      <div class={cx("flex items-center gap-3", field)}>
        <MoneyInput
          id={`${id}-price`}
          small
          label={`Price for ${name}`}
          placeholder="Price"
          value={row.free ? "" : row.price}
          onValue={(price) => onChange({ price, selected: true })}
          invalid={badPrice}
          describedBy={describedBy}
          disabled={row.free}
        />
        <label class="inline-flex min-h-11 cursor-pointer items-center gap-1.5 text-sm font-semibold">
          <input
            type="checkbox"
            class="m-0 size-5 cursor-pointer accent-ink"
            aria-label={`${name} is free`}
            checked={row.free}
            onChange={(event) => onChange({ free: event.currentTarget.checked, selected: true })}
          />
          Free
        </label>
      </div>
      {errors.length > 0 ? (
        <p
          id={`${id}-errors`}
          class={cx(errorClass, "col-span-2 m-0 lg:order-1 lg:col-span-3 lg:col-start-3")}
        >
          {errors.join(" ")}
        </p>
      ) : null}
      <input
        type="text"
        class={cx(fieldClass, "h-12", field)}
        aria-label={`Description for ${name}`}
        placeholder="Description (optional)"
        maxLength={MAX_LISTING_DESCRIPTION_LENGTH}
        value={row.description}
        onInput={(event) => onChange({ description: event.currentTarget.value, selected: true })}
      />
    </li>
  );
}

/** A game that has a listing already. */
export function ListedRow({ trade, listingId }: { trade: BggTradeItem; listingId: string | null }) {
  return (
    <li class={cx(GRID, "bg-paper")}>
      <span aria-hidden="true" class="max-lg:hidden" />
      <span class="flex min-w-0 items-center gap-3 max-lg:col-span-2">
        <TradeThumb trade={trade} />
        <TradeName name={trade.name} year={trade.year} />
      </span>
      <span class="col-span-2 flex flex-wrap items-center gap-x-3 lg:col-span-3">
        <Badge class="bg-line!">Already listed</Badge>
        {listingId ? (
          <a
            href={`/listings/${listingId}`}
            aria-label={`See your listing for ${trade.name}`}
            class="inline-flex min-h-11 items-center text-[15px] font-bold underline decoration-2 underline-offset-3"
          >
            See your listing
          </a>
        ) : null}
      </span>
    </li>
  );
}

const TradeName = ({ name, year }: { name: string; year: number | null }) => (
  <span class="min-w-0 break-words">
    <span class="block leading-[1.3] font-bold">{name}</span>
    {year ? <span class="block text-sm text-ink-muted">{year}</span> : null}
  </span>
);
