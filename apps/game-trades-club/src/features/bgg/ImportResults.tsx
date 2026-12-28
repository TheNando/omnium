import type { BggImportOutcome } from "@omnium/query";
import type { ComponentChildren } from "preact";
import { useEffect, useRef } from "preact/hooks";
import { Badge, Button, CARD, LinkButton, ProgressBar, cx, hintClass } from "../../components/ui";
import { TradeThumb } from "./TradeThumb";
import { countGames, entrySummary, type Entry } from "./rows";

const TITLE = "font-display m-0 scroll-mt-28 font-extrabold outline-none";

/** The heading of what just replaced the form, or the progress, gets focus. */
function useFocusedHeading() {
  const ref = useRef<HTMLHeadingElement>(null);
  useEffect(() => ref.current?.focus(), []);
  return ref;
}

/** How far the listing of `entries` is. They finish in order. */
export function ImportProgress({
  entries,
  outcomes,
}: {
  entries: Entry[];
  outcomes: BggImportOutcome[];
}) {
  const headingRef = useFocusedHeading();
  const done = outcomes.length;
  const current = Math.min(done, entries.length - 1);
  return (
    <section class={cx(CARD, "max-w-[520px]")}>
      <h2 ref={headingRef} tabIndex={-1} class={cx(TITLE, "text-2xl leading-[1.2]")}>
        Listing {current + 1} of {entries.length}
      </h2>
      <ProgressBar label="Games listed" done={done} total={entries.length} />
      <p role="status" class="sr-only">
        Listing {entries[current]!.trade.name}…
      </p>
      <ul class="m-0 mt-3 list-none p-0">
        {entries.map((entry, index) => {
          const outcome = outcomes[index];
          return (
            <EntryRow key={entry.trade.gameId} entry={entry}>
              {outcome ? (
                <Badge class={outcome.ok ? "bg-mint!" : "bg-white!"}>
                  {outcome.ok ? "Listed" : "Not listed"}
                </Badge>
              ) : (
                <Badge class={index === current ? "bg-sun!" : "bg-line!"}>
                  {index === current ? "Listing…" : "Waiting"}
                </Badge>
              )}
            </EntryRow>
          );
        })}
      </ul>
      <p class={`${hintClass} mt-3 mb-0`}>Keep this page open until they're all listed.</p>
    </section>
  );
}

export type Listed = { entry: Entry; listingId: string };
export type Failed = { entry: Entry; message: string | null };

type ResultsProps = {
  listed: Listed[];
  failed: Failed[];
  profileHref: string;
  onRetry: (entries: Entry[]) => void;
  /** Null when there is nothing left to list. */
  onBack: (() => void) | null;
};

/** What was listed, what wasn't, and what to do about each. */
export function ImportResults({ listed, failed, profileHref, onRetry, onBack }: ResultsProps) {
  const headingRef = useFocusedHeading();
  const one = failed.length === 1 ? failed[0]!.entry.trade.name : null;
  let title = `${countGames(listed.length)} listed`;
  if (failed.length > 0) {
    title =
      listed.length > 0
        ? `${title}, ${failed.length} ${one ? "wasn't" : "weren't"}`
        : one
          ? `${one} wasn't listed`
          : `${countGames(failed.length)} weren't listed`;
  }

  return (
    <section class="max-w-[820px] overflow-hidden rounded-2xl border-2 border-ink bg-surface shadow-hard">
      <div
        class={cx(
          "border-b-2 border-ink px-5 py-5 sm:px-7 sm:py-6",
          failed.length > 0 ? "bg-sun" : "bg-mint",
        )}
      >
        <h2
          ref={headingRef}
          tabIndex={-1}
          class={cx(TITLE, "text-[28px] leading-[1.1] break-words sm:text-[34px]")}
        >
          {title}
        </h2>
        {listed.length > 0 ? (
          <p class="mt-1.5 mb-0 leading-normal">Add photos next, so buyers can see your copies.</p>
        ) : null}
      </div>
      <div class="px-5 pt-2 pb-6 sm:px-7">
        {failed.length > 0 ? (
          <ul aria-label="Not listed" class="m-0 list-none p-0">
            {failed.map(({ entry, message }) => (
              <EntryRow
                key={entry.trade.gameId}
                entry={entry}
                note={message ?? "Something went wrong on our side."}
              >
                {one ? (
                  <Badge class="bg-white!">Not listed</Badge>
                ) : (
                  <LinkButton
                    aria-label={`Try ${entry.trade.name} again`}
                    onClick={() => onRetry([entry])}
                  >
                    Try again
                  </LinkButton>
                )}
              </EntryRow>
            ))}
          </ul>
        ) : null}
        {listed.length > 0 ? (
          <ul aria-label="Listed" class="m-0 list-none p-0">
            {listed.map(({ entry, listingId }) => (
              <EntryRow key={entry.trade.gameId} entry={entry}>
                <a
                  href={`/listings/${listingId}?edit`}
                  aria-label={`Add photos to ${entry.trade.name}`}
                  class="inline-flex min-h-11 items-center text-[15px] font-bold underline decoration-2 underline-offset-3"
                >
                  Add photos
                </a>
              </EntryRow>
            ))}
          </ul>
        ) : null}
        {failed.length > 0 ? (
          <p class="mt-3 mb-0 text-[15px] leading-normal">
            What you entered is kept, here and in the list.
          </p>
        ) : null}
        <div class="mt-5 flex flex-wrap gap-3 max-sm:flex-col">
          {failed.length > 0 ? (
            <Button
              size="lg"
              shadow="flame"
              onClick={() => onRetry(failed.map((failure) => failure.entry))}
            >
              Try {one ?? `all ${failed.length}`} again
            </Button>
          ) : null}
          {listed.length > 0 ? (
            <Button
              href={profileHref}
              size="lg"
              variant={failed.length > 0 ? "secondary" : "primary"}
              shadow={failed.length > 0 ? "none" : "flame"}
            >
              See all your listings
            </Button>
          ) : null}
          {onBack ? (
            <Button size="lg" variant="secondary" shadow="none" onClick={onBack}>
              Back to the list
            </Button>
          ) : null}
        </div>
      </div>
    </section>
  );
}

type EntryRowProps = {
  entry: Entry;
  /** Why it wasn't listed. */
  note?: string;
  /** Its status or action, on the right. */
  children: ComponentChildren;
};

const EntryRow = ({ entry, note, children }: EntryRowProps) => (
  <li class="flex items-center gap-3 border-b-2 border-line py-2.5">
    <TradeThumb trade={entry.trade} />
    <span class="min-w-0 flex-1 text-[15px] break-words">
      <span class="block font-bold">{entry.trade.name}</span>
      <span class="block text-sm font-medium text-ink-muted">{entrySummary(entry)}</span>
      {note ? <span class="block text-sm font-semibold text-flame-strong">{note}</span> : null}
    </span>
    {children}
  </li>
);
