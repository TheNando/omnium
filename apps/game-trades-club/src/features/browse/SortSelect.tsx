import { SORT_OPTIONS, type ListingSort } from "./gamesFilters";

type Props = {
  value: ListingSort;
  onChange: (sort: ListingSort) => void;
};

/** "Sort" box for the Browse search row: the visible text labels the select. */
export function SortSelect({ value, onChange }: Props) {
  return (
    <label class="flex h-14 shrink-0 items-center gap-2.5 rounded-xl border-2 border-ink bg-surface pr-2 pl-4 text-[15px] font-semibold text-ink focus-within:outline-3 focus-within:outline-offset-3 focus-within:outline-flame">
      Sort
      <select
        class="h-11 cursor-pointer bg-transparent text-[15px] font-semibold text-ink outline-none focus-visible:outline-none"
        value={value}
        onChange={(event) => onChange(event.currentTarget.value as ListingSort)}
      >
        {SORT_OPTIONS.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </label>
  );
}
