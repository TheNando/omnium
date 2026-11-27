import { CONDITION_OPTIONS, type TaxonomyOption } from "@omnium/schemas";
import type { ComponentChildren } from "preact";
import { toggleInList } from "../../lib/array";
import { type GamesFilterState } from "./gamesFilters";

type Props = {
  filters: GamesFilterState;
  categories: TaxonomyOption[];
  mechanics: TaxonomyOption[];
  hasFilters: boolean;
  onChange: (patch: Partial<GamesFilterState>) => void;
  onClear: () => void;
};

export function FilterSidebar({
  filters,
  categories,
  mechanics,
  hasFilters,
  onChange,
  onClear,
}: Props) {
  return (
    <div class="rounded-2xl border border-base-300 bg-base-100 shadow-sm p-4 flex flex-col gap-5">
      <div class="flex items-center justify-between gap-2">
        <h2 class="font-display text-lg">Filters</h2>
        <button type="button" class="btn btn-ghost btn-xs" onClick={onClear} disabled={!hasFilters}>
          Clear all
        </button>
      </div>

      <FilterSection title="Condition">
        <div class="flex flex-col gap-1.5">
          {CONDITION_OPTIONS.map((option) => (
            <label key={option.value} class="label cursor-pointer justify-start gap-2 py-1">
              <input
                type="checkbox"
                class="checkbox checkbox-sm"
                checked={filters.conditions.includes(option.value)}
                onChange={() =>
                  onChange({ conditions: toggleInList(filters.conditions, option.value) })
                }
              />
              <span class="label-text text-sm">{option.label}</span>
            </label>
          ))}
        </div>
      </FilterSection>

      <FilterSection title="Price">
        <RangeInputs
          minValue={filters.priceMin}
          maxValue={filters.priceMax}
          minPlaceholder="$ min"
          maxPlaceholder="$ max"
          onMinChange={(value) => onChange({ priceMin: value })}
          onMaxChange={(value) => onChange({ priceMax: value })}
        />
      </FilterSection>

      <FilterSection title="Year published">
        <RangeInputs
          minValue={filters.yearMin}
          maxValue={filters.yearMax}
          minPlaceholder="From"
          maxPlaceholder="To"
          onMinChange={(value) => onChange({ yearMin: value })}
          onMaxChange={(value) => onChange({ yearMax: value })}
        />
      </FilterSection>

      <FilterSection title="Player count">
        <input
          type="number"
          min="1"
          inputMode="numeric"
          class="input input-bordered input-sm w-full"
          placeholder="Number of players"
          value={filters.players}
          onInput={(event) =>
            onChange({ players: (event.currentTarget as HTMLInputElement).value })
          }
        />
      </FilterSection>

      <FilterSection title="Playtime (minutes)">
        <input
          type="number"
          min="1"
          inputMode="numeric"
          class="input input-bordered input-sm w-full"
          placeholder="e.g. 60"
          value={filters.playtime}
          onInput={(event) =>
            onChange({ playtime: (event.currentTarget as HTMLInputElement).value })
          }
        />
      </FilterSection>

      <FilterSection title="Complexity / Weight">
        <RangeInputs
          minValue={filters.weightMin}
          maxValue={filters.weightMax}
          minPlaceholder="Min (1–5)"
          maxPlaceholder="Max (1–5)"
          onMinChange={(value) => onChange({ weightMin: value })}
          onMaxChange={(value) => onChange({ weightMax: value })}
        />
      </FilterSection>

      <FilterSection title="Minimum Rating">
        <input
          type="number"
          min="1"
          max="10"
          step="0.1"
          inputMode="decimal"
          class="input input-bordered input-sm w-full"
          placeholder="e.g. 7.0"
          value={filters.minRating}
          onInput={(event) =>
            onChange({ minRating: (event.currentTarget as HTMLInputElement).value })
          }
        />
        <div class="flex rounded-lg border border-base-300 overflow-hidden text-xs mt-1">
          <button
            type="button"
            class={`flex-1 py-1 px-2 transition-colors ${filters.ratingType === "average" ? "bg-primary text-primary-content font-semibold" : "bg-base-100 text-base-content/70 hover:bg-base-200"}`}
            onClick={() => onChange({ ratingType: "average" })}
          >
            Avg Rating
          </button>
          <button
            type="button"
            class={`flex-1 py-1 px-2 transition-colors ${filters.ratingType === "adjusted" ? "bg-primary text-primary-content font-semibold" : "bg-base-100 text-base-content/70 hover:bg-base-200"}`}
            onClick={() => onChange({ ratingType: "adjusted" })}
          >
            Geek Rating
          </button>
        </div>
      </FilterSection>

      <TaxonomyFilterSection
        title="Categories"
        options={categories}
        selected={filters.categoryIds}
        onToggle={(id) => onChange({ categoryIds: toggleInList(filters.categoryIds, id) })}
      />

      <TaxonomyFilterSection
        title="Mechanics"
        options={mechanics}
        selected={filters.mechanicIds}
        onToggle={(id) => onChange({ mechanicIds: toggleInList(filters.mechanicIds, id) })}
      />
    </div>
  );
}

function FilterSection({ title, children }: { title: string; children: ComponentChildren }) {
  return (
    <div class="flex flex-col gap-2">
      <p class="text-xs uppercase tracking-[0.16em] text-base-content/60 font-semibold">{title}</p>
      {children}
    </div>
  );
}

type RangeInputsProps = {
  minValue: string;
  maxValue: string;
  minPlaceholder: string;
  maxPlaceholder: string;
  onMinChange: (value: string) => void;
  onMaxChange: (value: string) => void;
};

function RangeInputs({
  minValue,
  maxValue,
  minPlaceholder,
  maxPlaceholder,
  onMinChange,
  onMaxChange,
}: RangeInputsProps) {
  return (
    <div class="grid grid-cols-2 gap-2">
      <input
        type="number"
        inputMode="numeric"
        class="input input-bordered input-sm w-full"
        placeholder={minPlaceholder}
        value={minValue}
        onInput={(event) => onMinChange((event.currentTarget as HTMLInputElement).value)}
      />
      <input
        type="number"
        inputMode="numeric"
        class="input input-bordered input-sm w-full"
        placeholder={maxPlaceholder}
        value={maxValue}
        onInput={(event) => onMaxChange((event.currentTarget as HTMLInputElement).value)}
      />
    </div>
  );
}

type TaxonomyFilterSectionProps = {
  title: string;
  options: TaxonomyOption[];
  selected: number[];
  onToggle: (id: number) => void;
};

function TaxonomyFilterSection({ title, options, selected, onToggle }: TaxonomyFilterSectionProps) {
  return (
    <FilterSection title={title}>
      {options.length === 0 ? (
        <p class="text-xs text-base-content/55">No options available yet.</p>
      ) : (
        <div class="max-h-56 overflow-y-auto pr-1 flex flex-col gap-1">
          {options.map((option) => (
            <label key={option.id} class="label cursor-pointer justify-start gap-2 py-0.5">
              <input
                type="checkbox"
                class="checkbox checkbox-xs"
                checked={selected.includes(option.id)}
                onChange={() => onToggle(option.id)}
              />
              <span class="label-text text-sm">{option.name}</span>
            </label>
          ))}
        </div>
      )}
    </FilterSection>
  );
}
