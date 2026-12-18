import { RemovableChip } from "../../components/ui";
import type { FilterChip, GamesFilterState } from "./gamesFilters";

type Props = {
  /** Hidden when null, e.g. when the listings failed to load. */
  countText: string | null;
  chips: FilterChip[];
  onChange: (patch: Partial<GamesFilterState>) => void;
  onClearAll: () => void;
};

/** Result count followed by a removable chip per active filter and a "Clear all" button. */
export function ActiveFilters({ countText, chips, onChange, onClearAll }: Props) {
  return (
    <div class="mb-5 flex min-h-10 flex-wrap items-center gap-2.5">
      {countText !== null ? (
        <p class="font-display mr-2 text-xl font-bold" aria-live="polite">
          {countText}
        </p>
      ) : null}
      {chips.map((chip) => (
        <RemovableChip key={chip.key} label={chip.label} onRemove={() => onChange(chip.clear)} />
      ))}
      {chips.length > 0 ? (
        <button
          type="button"
          class="cursor-pointer px-1 py-2.5 text-sm font-bold text-flame-strong decoration-2 underline-offset-4 hover:underline"
          onClick={onClearAll}
        >
          Clear all
        </button>
      ) : null}
    </div>
  );
}
