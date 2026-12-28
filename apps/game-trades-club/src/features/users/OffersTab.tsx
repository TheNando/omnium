import type { InboxThread } from "@omnium/appwrite";
import { useInboxThreads, useMe } from "@omnium/query";
import type { OfferState } from "@omnium/schemas";
import type { ComponentChildren } from "preact";
import { useId, useState } from "preact/hooks";
import { ListingThumb } from "../../components/ListingThumb";
import { Button, ToggleToken } from "../../components/ui";
import { firstName } from "../../lib/format";
import { OfferPill } from "../threads/OfferPill";
import { offerNote } from "../threads/offerNote";
import { isMyTurn, offerSummary, standing } from "../threads/standing";
import { LoadFailed, NothingYet } from "./ProfileStates";

const FILTERS = [
  { value: "all", label: "All", none: "" },
  { value: "selling", label: "Selling", none: "Nobody has made an offer on your games yet." },
  { value: "buying", label: "Buying", none: "You haven't made an offer yet." },
] as const;
type Filter = (typeof FILTERS)[number]["value"];

const GROUPS = ["Your turn", "Agreed, not traded yet", "Waiting", "Finished"] as const;

function groupOf(state: OfferState, isMine: boolean): (typeof GROUPS)[number] {
  if (isMine) return "Your turn";
  if (state === "accepted") return "Agreed, not traded yet";
  return state === "live" || state === "held" ? "Waiting" : "Finished";
}

const GRID =
  "m-0 grid list-none grid-cols-[repeat(auto-fill,minmax(min(100%,460px),1fr))] gap-x-5 gap-y-3 p-0";

/** Everything a row shows. Null for a conversation with only messages. */
function readOffer(thread: InboxThread, meId: string) {
  // The same two functions as Messages, so the amount and the state can't differ from there.
  const now = standing(thread, thread.listing, meId);
  const summary = offerSummary(thread, thread.listing, meId);
  if (!now || !summary) return null;
  return {
    thread,
    summary,
    // In a listing's conversation the buyer is always the person who started it.
    isSeller: thread.senderId !== meId,
    note: offerNote(thread, now, meId),
    group: groupOf(now.state, now.isMyTurn),
  };
}
type OfferRow = NonNullable<ReturnType<typeof readOffer>>;

/** The number on the tab: offers waiting for the member's answer. Nothing when there are none. */
export function WaitingCount() {
  const { data: me } = useMe();
  const { data: threads } = useInboxThreads();
  if (!me || !threads) return null;
  const count = threads.filter((thread) => isMyTurn(thread, me.id)).length;
  if (count === 0) return null;
  return (
    <span class="shrink-0 rounded-full bg-sun px-2 py-px text-[13px] font-bold text-ink">
      {count}
      <span class="sr-only"> waiting for your answer</span>
    </span>
  );
}

/** Every offer the signed-in member made or received. Each opens its conversation to answer it. */
export function OffersTab() {
  const { data: me } = useMe();
  const query = useInboxThreads();
  const [filter, setFilter] = useState<Filter>("all");
  const headingId = useId();

  const offers =
    me && query.data ? query.data.flatMap((thread) => readOffer(thread, me.id) ?? []) : undefined;
  const shown = offers?.filter(
    ({ isSeller }) => filter === "all" || isSeller === (filter === "selling"),
  );

  return (
    <section aria-labelledby={headingId}>
      <div class="mb-[22px] flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <h2
          id={headingId}
          class="font-display m-0 text-[27px] leading-[1.1] font-extrabold sm:text-[32px]"
        >
          Offers and deals
        </h2>
        <p class="m-0 inline-flex items-center gap-[7px] text-[15px] font-semibold text-ink-muted">
          <LockIcon />
          Only you can see this
        </p>
      </div>
      {offers && shown ? (
        offers.length === 0 ? (
          <NothingYet
            title="No offers yet"
            text="Offers you make and offers on your games show up here."
          >
            <Button href="/browse" variant="secondary" shadow="none">
              Browse games
            </Button>
          </NothingYet>
        ) : (
          <>
            <div role="group" aria-label="Show offers" class="mb-6 flex flex-wrap gap-2">
              {FILTERS.map(({ value, label }) => (
                <ToggleToken
                  key={value}
                  pressed={value === filter}
                  onClick={() => setFilter(value)}
                >
                  {label}
                </ToggleToken>
              ))}
            </div>
            <div class="flex flex-col gap-8">
              {GROUPS.map((title) => {
                const rows = shown.filter(({ group }) => group === title);
                return rows.length > 0 ? (
                  <Group key={title} title={title}>
                    {rows.map((row) => (
                      <Row key={row.thread.$id} {...row} />
                    ))}
                  </Group>
                ) : null;
              })}
              {shown.length === 0 ? (
                <p class="m-0 text-ink-muted">
                  {FILTERS.find(({ value }) => value === filter)?.none}
                </p>
              ) : null}
            </div>
          </>
        )
      ) : query.isError ? (
        <LoadFailed text="Your offers didn't load." onRetry={() => void query.refetch()} />
      ) : (
        <div role="status">
          <span class="sr-only">Loading your offers</span>
          <div aria-hidden="true" class={GRID}>
            {Array.from({ length: 4 }, (_, i) => (
              <div key={i} class="h-[106px] rounded-xl bg-line motion-safe:animate-pulse" />
            ))}
          </div>
        </div>
      )}
    </section>
  );
}

function Group({ title, children }: { title: string; children: ComponentChildren }) {
  const id = useId();
  return (
    <section aria-labelledby={id}>
      <h3
        id={id}
        class="mt-0 mb-2.5 text-[13px] font-bold tracking-[0.1em] text-ink-muted uppercase"
      >
        {title}
      </h3>
      <ul class={GRID}>{children}</ul>
    </section>
  );
}

function Row({ thread, summary, isSeller, note }: OfferRow) {
  const game = thread.listing?.gameName ?? thread.listingGameName ?? "A game";
  const them = firstName(thread.otherUser?.name) ?? "a neighbor";
  const done = summary.state === "traded";
  const verb = isSeller ? (done ? "Sold to" : "Selling to") : done ? "Bought from" : "Buying from";
  return (
    <li class="flex">
      <a
        href={`/inbox/${thread.$id}`}
        class="flex w-full items-start gap-3 rounded-xl border-2 border-ink bg-surface px-4 py-3.5 text-[15px] text-ink no-underline hover:bg-white"
      >
        <ListingThumb listing={thread.listing} name={game} class="size-14 rounded-lg text-[22px]" />
        <span class="min-w-0 flex-1">
          <span class="flex flex-wrap items-start gap-x-2.5 gap-y-1">
            <span class="min-w-0 text-[17px] leading-[1.3] font-bold wrap-anywhere">{game}</span>
            <OfferPill pill={summary.pill} />
          </span>
          <span class="mt-0.5 block font-semibold wrap-anywhere">
            {verb} {them} · {summary.detail.toLowerCase()}
          </span>
          <span class="mt-0.5 block text-sm text-ink-muted">{note}</span>
        </span>
      </a>
    </li>
  );
}

const LockIcon = () => (
  <svg
    viewBox="0 0 24 24"
    class="size-[17px] shrink-0"
    fill="none"
    stroke="currentColor"
    stroke-width="2.2"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
  >
    <rect x="4" y="11" width="16" height="10" rx="2" />
    <path d="M8 11V7a4 4 0 0 1 8 0v4" />
  </svg>
);
