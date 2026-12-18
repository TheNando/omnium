import { CONDITION_OPTIONS, type TaxonomyOption } from "@omnium/schemas";
import type { ComponentChildren } from "preact";
import { useEffect, useId, useMemo, useState } from "preact/hooks";
import { ToggleToken, cx } from "../../components/ui";
import { toggleInList } from "../../lib/array";
import {
  PLAYER_TOKENS,
  PLAYERS_PLUS,
  PLAYTIME_BANDS,
  PLAYTIME_LABELS,
  RATING_TOKENS,
  WEIGHT_BANDS,
  WEIGHT_LABELS,
  type GamesFilterState,
  type PlaytimeBand,
  type ShopOption,
} from "./gamesFilters";

type Props = {
  filters: GamesFilterState;
  categories: TaxonomyOption[];
  mechanics: TaxonomyOption[];
  /** Pickup shops to filter by. Empty hides the group unless one is already selected. */
  shops: ShopOption[];
  /** Whether the shops are still loading. */
  shopsPending?: boolean;
  hasFilters: boolean;
  onChange: (patch: Partial<GamesFilterState>) => void;
  onClear: () => void;
};

/** Spoken names for the terse Playtime token labels. */
const PLAYTIME_ARIA_LABELS: Record<PlaytimeBand, string> = {
  short: "Under 30 minutes",
  medium: "30 to 60 minutes",
  long: "60 minutes or more",
};

function playersAriaLabel(n: number): string {
  if (n === PLAYERS_PLUS) return `${n} or more players`;
  return n === 1 ? "1 player" : `${n} players`;
}

const INPUT_CLASS =
  "h-11 w-full rounded-[10px] border-2 border-ink bg-surface px-3 text-[15px] font-medium text-ink placeholder:text-ink-muted";
const CHECK_LABEL_CLASS = "flex cursor-pointer items-center gap-2.5 text-[15px]";
const CHECKBOX_CLASS = "m-0 size-[18px] shrink-0 cursor-pointer accent-flame";

/** Browse filters: token groups, price and condition, then collapsible sections. */
export function FilterSidebar({
  filters,
  categories,
  mechanics,
  shops,
  shopsPending = false,
  hasFilters,
  onChange,
  onClear,
}: Props) {
  const ratingTypeName = useId();
  // Single-select tokens: picking the pressed token clears the group.
  const pick = <K extends "players" | "time" | "weight" | "minRating">(
    key: K,
    value: GamesFilterState[K],
  ) => onChange({ [key]: filters[key] === value ? "" : value });

  return (
    <div class="rounded-2xl border-2 border-ink bg-surface p-[22px] text-ink shadow-hard">
      <div class="flex items-center justify-between gap-2">
        <h2 class="font-display text-2xl font-extrabold">Filters</h2>
        <button
          type="button"
          class="cursor-pointer py-3 text-sm font-bold text-flame-strong hover:underline disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:no-underline"
          onClick={onClear}
          disabled={!hasFilters}
        >
          Clear all
        </button>
      </div>

      <FilterGroup legend="Players" class="mt-4">
        <TokenRow>
          {PLAYER_TOKENS.map((n) => (
            <ToggleToken
              key={n}
              pressed={filters.players === String(n)}
              aria-label={playersAriaLabel(n)}
              onClick={() => pick("players", String(n))}
            >
              {n === PLAYERS_PLUS ? `${n}+` : n}
            </ToggleToken>
          ))}
        </TokenRow>
      </FilterGroup>

      <FilterGroup legend="Playtime">
        <TokenRow>
          {PLAYTIME_BANDS.map((band) => (
            <ToggleToken
              key={band}
              pressed={filters.time === band}
              aria-label={PLAYTIME_ARIA_LABELS[band]}
              onClick={() => pick("time", band)}
            >
              {PLAYTIME_LABELS[band]}
            </ToggleToken>
          ))}
        </TokenRow>
      </FilterGroup>

      <FilterGroup legend="Complexity">
        <TokenRow>
          {WEIGHT_BANDS.map((band) => (
            <ToggleToken
              key={band}
              pressed={filters.weight === band}
              onClick={() => pick("weight", band)}
            >
              {WEIGHT_LABELS[band]}
            </ToggleToken>
          ))}
        </TokenRow>
      </FilterGroup>

      <FilterGroup legend="Price">
        <div class="grid grid-cols-2 gap-2">
          <NumberInput
            label="Minimum price in dollars"
            placeholder="$ min"
            inputMode="decimal"
            value={filters.priceMin}
            onValue={(priceMin) => onChange({ priceMin })}
          />
          <NumberInput
            label="Maximum price in dollars"
            placeholder="$ max"
            inputMode="decimal"
            value={filters.priceMax}
            onValue={(priceMax) => onChange({ priceMax })}
          />
        </div>
      </FilterGroup>

      <FilterGroup legend="Condition" legendClass="mb-1.5">
        {CONDITION_OPTIONS.map((option) => (
          <label key={option.value} class={cx(CHECK_LABEL_CLASS, "py-1.5")}>
            <input
              type="checkbox"
              class={CHECKBOX_CLASS}
              checked={filters.conditions.includes(option.value)}
              onChange={() =>
                onChange({ conditions: toggleInList(filters.conditions, option.value) })
              }
            />
            {option.label}
          </label>
        ))}
      </FilterGroup>

      <ShopRadios
        shops={shops}
        pending={shopsPending}
        selected={filters.shopId}
        onSelect={(shopId) => onChange({ shopId })}
      />

      <div class="mt-3.5 border-t-2 border-line">
        <Collapsible title="BGG rating" active={filters.minRating !== ""}>
          <div class="flex flex-wrap gap-1.5">
            <ToggleToken
              pressed={filters.minRating === ""}
              aria-label="Any rating"
              onClick={() => onChange({ minRating: "" })}
            >
              Any
            </ToggleToken>
            {RATING_TOKENS.map((n) => (
              <ToggleToken
                key={n}
                pressed={filters.minRating === String(n)}
                aria-label={`Rated ${n} or higher`}
                onClick={() => pick("minRating", String(n))}
              >
                {n}+
              </ToggleToken>
            ))}
          </div>
          <FilterGroup legend="Rating type" class="mt-3" legendClass="mb-1">
            <div class="flex flex-wrap gap-x-5">
              {(
                [
                  ["average", "Average"],
                  ["adjusted", "Adjusted (Geek)"],
                ] as const
              ).map(([value, label]) => (
                <label key={value} class={cx(CHECK_LABEL_CLASS, "py-1.5")}>
                  <input
                    type="radio"
                    name={ratingTypeName}
                    class={CHECKBOX_CLASS}
                    checked={filters.ratingType === value}
                    onChange={() => onChange({ ratingType: value })}
                  />
                  {label}
                </label>
              ))}
            </div>
          </FilterGroup>
        </Collapsible>

        <Collapsible
          title="Year published"
          active={filters.yearMin !== "" || filters.yearMax !== ""}
        >
          <div class="grid grid-cols-2 gap-2">
            <NumberInput
              label="Published from year"
              placeholder="From"
              value={filters.yearMin}
              onValue={(yearMin) => onChange({ yearMin })}
            />
            <NumberInput
              label="Published to year"
              placeholder="To"
              value={filters.yearMax}
              onValue={(yearMax) => onChange({ yearMax })}
            />
          </div>
        </Collapsible>

        <Collapsible title="Categories" active={filters.categoryIds.length > 0}>
          <TaxonomyChecklist
            legend="Categories"
            options={categories}
            selected={filters.categoryIds}
            onToggle={(id) => onChange({ categoryIds: toggleInList(filters.categoryIds, id) })}
          />
        </Collapsible>

        <Collapsible title="Mechanics" active={filters.mechanicIds.length > 0}>
          <TaxonomyChecklist
            legend="Mechanics"
            options={mechanics}
            selected={filters.mechanicIds}
            onToggle={(id) => onChange({ mechanicIds: toggleInList(filters.mechanicIds, id) })}
          />
        </Collapsible>
      </div>
    </div>
  );
}

type FilterGroupProps = {
  legend: string;
  /** Spacing above the group. Defaults to 22px. */
  class?: string;
  /** Spacing below the legend. Defaults to 10px. */
  legendClass?: string;
  children: ComponentChildren;
};

function FilterGroup({ legend, class: className, legendClass, children }: FilterGroupProps) {
  return (
    <fieldset class={cx("m-0 min-w-0 border-0 p-0", className ?? "mt-[22px]")}>
      <legend
        class={cx(
          "p-0 text-[13px] font-bold tracking-[0.1em] text-ink-muted uppercase",
          legendClass ?? "mb-2.5",
        )}
      >
        {legend}
      </legend>
      {children}
    </fieldset>
  );
}

function TokenRow({ children }: { children: ComponentChildren }) {
  return <div class="flex flex-wrap gap-1.5">{children}</div>;
}

type NumberInputProps = {
  /** Accessible name; the placeholder is only a hint. */
  label: string;
  placeholder: string;
  value: string;
  /** Defaults to `numeric`; prices use `decimal`. */
  inputMode?: "numeric" | "decimal";
  onValue: (value: string) => void;
};

function NumberInput({
  label,
  placeholder,
  value,
  inputMode = "numeric",
  onValue,
}: NumberInputProps) {
  return (
    <input
      type="number"
      min="0"
      inputMode={inputMode}
      aria-label={label}
      placeholder={placeholder}
      class={INPUT_CLASS}
      value={value}
      onInput={(event) => onValue(event.currentTarget.value)}
    />
  );
}

type CollapsibleProps = {
  title: string;
  /** Whether the section holds an active filter. Opens the section; never closes it. */
  active: boolean;
  children: ComponentChildren;
};

/** A `<details>` section that starts open when it holds an active filter. */
function Collapsible({ title, active, children }: CollapsibleProps) {
  const [open, setOpen] = useState(active);
  useEffect(() => {
    if (active) setOpen(true);
  }, [active]);

  return (
    <details
      open={open}
      onToggle={(event) => setOpen(event.currentTarget.open)}
      class="group border-b-2 border-line last:border-b-0"
    >
      <summary class="flex cursor-pointer list-none items-center justify-between gap-2 py-3 text-[15px] font-bold [&::-webkit-details-marker]:hidden">
        {title}
        <svg
          viewBox="0 0 24 24"
          class="size-4 shrink-0 transition-transform group-open:rotate-180 motion-reduce:transition-none"
          fill="none"
          stroke="currentColor"
          stroke-width="2.5"
          stroke-linecap="round"
          stroke-linejoin="round"
          aria-hidden="true"
        >
          <path d="m6 9 6 6 6-6" />
        </svg>
      </summary>
      <div class="pb-3.5">{children}</div>
    </details>
  );
}

type ShopRadiosProps = {
  shops: ShopOption[];
  pending: boolean;
  /** The selected shop's id, or "" for any shop. */
  selected: string;
  onSelect: (shopId: string) => void;
};

/**
 * "Any shop" plus one radio per shop, by name. A selected id missing from the list (a deleted
 * shop, or a stale link) still gets a checked "Selected shop" radio so it can be cleared.
 */
function ShopRadios({ shops, pending, selected, onSelect }: ShopRadiosProps) {
  const name = useId();
  const sorted = useMemo(() => [...shops].sort((a, b) => a.name.localeCompare(b.name)), [shops]);
  const options: ShopOption[] =
    selected !== "" && !pending && !shops.some((shop) => shop.$id === selected)
      ? [...sorted, { $id: selected, name: "Selected shop" }]
      : sorted;

  if (!pending && options.length === 0) return null;
  return (
    <FilterGroup legend="Pickup shop" class="mt-[18px]" legendClass="mb-1.5">
      {pending ? (
        <p class="m-0 py-1.5 text-[15px] text-ink-muted">Loading shops…</p>
      ) : (
        [{ $id: "", name: "Any shop" } as ShopOption, ...options].map((shop) => (
          <label key={shop.$id} class={cx(CHECK_LABEL_CLASS, "py-1.5")}>
            <input
              type="radio"
              name={name}
              class={CHECKBOX_CLASS}
              checked={selected === shop.$id}
              onChange={() => onSelect(shop.$id)}
            />
            <span class="min-w-0">
              {shop.name}
              {shop.city ? <span class="text-ink-muted"> · {shop.city}</span> : null}
            </span>
          </label>
        ))
      )}
    </FilterGroup>
  );
}

type TaxonomyChecklistProps = {
  legend: string;
  options: TaxonomyOption[];
  selected: number[];
  onToggle: (id: number) => void;
};

function TaxonomyChecklist({ legend, options, selected, onToggle }: TaxonomyChecklistProps) {
  if (options.length === 0) {
    return <p class="m-0 text-sm text-ink-muted">No {legend.toLowerCase()} in listings yet.</p>;
  }
  return (
    <fieldset class="m-0 min-w-0 border-0 p-0">
      <legend class="sr-only">{legend}</legend>
      {/* Side padding keeps the checkbox focus rings inside the scroll box, which clips. */}
      <div class="-mx-2 max-h-60 overflow-y-auto px-2">
        {options.map((option) => (
          <label key={option.id} class={cx(CHECK_LABEL_CLASS, "py-1")}>
            <input
              type="checkbox"
              class={CHECKBOX_CLASS}
              checked={selected.includes(option.id)}
              onChange={() => onToggle(option.id)}
            />
            {option.name}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
