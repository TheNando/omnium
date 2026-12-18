import type { ComponentChildren } from "preact";

type Props = {
  subtitle: string;
  query: string;
  onQueryChange: (query: string) => void;
  /** Controls placed after the search box in the same row, e.g. a sort select. */
  children?: ComponentChildren;
};

/** Navy Browse band: heading, live subtitle and the search row. */
export function BrowseHeader({ subtitle, query, onQueryChange, children }: Props) {
  return (
    <section class="relative overflow-hidden border-b-2 border-ink bg-ink text-paper">
      <span
        class="dots pointer-events-none absolute top-[18%] right-[4%] hidden h-[72px] w-40 sm:block"
        aria-hidden="true"
      />
      <div class="relative mx-auto max-w-[1280px] px-4 pt-9 pb-8 sm:px-6 sm:pt-11 sm:pb-9 lg:px-8">
        <h1 class="font-display text-[44px] leading-none font-extrabold sm:text-[60px]">
          Browse games
        </h1>
        <p class="mt-2.5 text-[17px] text-paper">{subtitle}</p>

        <div role="search" class="mt-7 flex flex-wrap gap-3">
          <label class="flex h-14 min-w-0 flex-[1_1_420px] items-center gap-2.5 rounded-xl border-2 border-ink bg-surface px-4 text-ink shadow-hard shadow-flame focus-within:outline-3 focus-within:outline-offset-3 focus-within:outline-flame">
            <svg
              viewBox="0 0 24 24"
              class="size-[22px] shrink-0"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
              stroke-linecap="round"
              aria-hidden="true"
            >
              <circle cx="11" cy="11" r="8" />
              <path d="m21 21-4.3-4.3" />
            </svg>
            <input
              type="search"
              aria-label="Search games or listing notes"
              placeholder="Search games or listing notes"
              class="min-w-0 flex-1 bg-transparent text-[17px] text-ink outline-none placeholder:text-ink-muted focus-visible:outline-none"
              value={query}
              onInput={(event) => onQueryChange(event.currentTarget.value)}
            />
          </label>
          {children}
        </div>
      </div>
    </section>
  );
}
