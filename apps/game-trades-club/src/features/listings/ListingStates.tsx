import type { ComponentChildren } from "preact";
import { Button } from "../../components/ui";

export const PAGE = "mx-auto max-w-[1280px] px-4 pt-7 pb-24 sm:px-6 lg:px-8";
export const COLUMNS =
  "grid items-start gap-x-10 gap-y-7 lg:grid-cols-[minmax(0,1fr)_minmax(340px,440px)] lg:grid-rows-[auto_1fr]";

type BackLinkProps = { href?: string; children?: ComponentChildren };

/** Link back, to Browse by default. */
export function BackLink({ href = "/browse", children = "All listings" }: BackLinkProps) {
  return (
    <a
      href={href}
      class="mb-3 inline-flex min-h-11 items-center gap-2 text-[15px] font-bold underline decoration-2 underline-offset-4"
    >
      <svg
        viewBox="0 0 24 24"
        class="size-[18px] fill-none stroke-current"
        stroke-width="2"
        stroke-linecap="round"
        stroke-linejoin="round"
        aria-hidden="true"
      >
        <path d="M19 12H5M11 6l-6 6 6 6" />
      </svg>
      {children}
    </a>
  );
}

/** Placeholder blocks in the shape of the two columns. */
export function ListingSkeleton() {
  const block = "rounded-2xl bg-line motion-safe:animate-pulse";
  return (
    <div class={PAGE}>
      <BackLink />
      <p role="status" class="sr-only">
        Loading listing
      </p>
      <div class={COLUMNS} aria-hidden="true">
        <div class={`${block} aspect-[4/3]`} />
        <div class={`${block} h-80 lg:row-span-2`} />
        <div class={`${block} h-56`} />
      </div>
    </div>
  );
}

/** Centered card for a listing that is missing or failed to load. */
export function ListingProblem({ onRetry }: { onRetry?: () => void }) {
  return (
    <div class={PAGE}>
      <div class="mx-auto mt-10 max-w-lg rounded-2xl border-2 border-ink bg-surface p-8 text-center shadow-hard">
        <h1 class="font-display m-0 text-3xl font-extrabold">
          {onRetry ? "This listing didn't load" : "We can't find that listing"}
        </h1>
        <p class="mt-3 mb-6 text-ink-muted">
          {onRetry
            ? "Check your connection and try again."
            : "It may have been deleted, or the link is wrong."}
        </p>
        <div class="flex flex-wrap justify-center gap-3">
          {onRetry ? (
            <>
              <Button onClick={onRetry}>Try again</Button>
              <Button href="/browse" variant="secondary">
                All listings
              </Button>
            </>
          ) : (
            <Button href="/browse">Browse games</Button>
          )}
        </div>
      </div>
    </div>
  );
}
