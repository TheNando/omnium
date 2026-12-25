import type { ListingDetail, ListingThread } from "@omnium/appwrite";
import { useListingThreads } from "@omnium/query";
import {
  conversationOffer,
  currentOfferState,
  isConversationUnread,
  offerTurn,
  type OfferState,
} from "@omnium/schemas";
import { useEffect, useId, useRef, useState } from "preact/hooks";
import { Avatar } from "../../components/Avatar";
import { Button, CARD, cx, errorClass, hintClass } from "../../components/ui";
import { firstName, formatPrice } from "../../lib/format";
import { Thread } from "../threads/Thread";
import { BackLink, PAGE } from "./ListingStates";

type Props = {
  listing: ListingDetail;
  meId: string;
  /** Tabs with the conversation beside them. Otherwise a list whose entries open their own screen. */
  wide: boolean;
  /** The thread to open first, or in the list, the one the person just came back from. */
  threadId: string | null;
};

/** The seller's conversations about a listing, one per person. */
export function OffersSection({ listing, meId, wide, threadId }: Props) {
  const id = useId();
  const query = useListingThreads(listing.$id);
  const threads = query.data ? sortThreads(query.data, listing, meId) : [];
  const listRef = useRef<HTMLDivElement>(null);

  // Back from a person's screen: put focus on their entry again.
  const loaded = query.data !== undefined;
  useEffect(() => {
    if (wide || !threadId || !loaded) return;
    listRef.current?.querySelector<HTMLElement>(`[data-thread="${threadId}"]`)?.focus();
  }, [wide, threadId, loaded]);

  const intro = !wide
    ? "Tap a person to open your conversation."
    : threads.length > 1
      ? "Each person has a private conversation with you. Nobody sees anyone else's offer."
      : "Each person has a private conversation with you.";

  return (
    <section aria-labelledby={id} class={cx(CARD, "mb-7 md:mb-9", !wide && "px-4! py-5!")}>
      <h2 id={id} class="font-display m-0 text-[26px] font-extrabold md:text-3xl">
        Offers and questions
      </h2>
      {query.data === undefined ? (
        query.isError ? (
          <div role="alert">
            <p class={`${errorClass} mt-2 mb-3`}>Your offers didn't load.</p>
            <Button variant="secondary" shadow="none" onClick={() => void query.refetch()}>
              Try again
            </Button>
          </div>
        ) : (
          <p role="status" class={`${hintClass} mt-1.5 mb-0`}>
            Checking for offers…
          </p>
        )
      ) : threads.length === 0 ? (
        <p class="mt-1.5 mb-0 text-[15px] leading-normal text-ink-muted">
          Nobody has written yet. When someone makes an offer or asks a question, they show up here.
        </p>
      ) : (
        <>
          <p class="mt-1 mb-4 text-[15px] leading-normal text-ink-muted md:mb-5">{intro}</p>
          {wide ? (
            <ThreadTabs threads={threads} listing={listing} meId={meId} initialId={threadId} />
          ) : (
            <div ref={listRef} class="flex flex-col gap-2.5">
              {threads.map((thread) => (
                <a
                  key={thread.$id}
                  href={`/listings/${listing.$id}?thread=${thread.$id}`}
                  data-thread={thread.$id}
                  class={cx(TAB, "bg-surface text-ink no-underline")}
                >
                  <TabContent thread={thread} listing={listing} meId={meId} />
                </a>
              ))}
            </div>
          )}
        </>
      )}
    </section>
  );
}

const TAB =
  "flex min-h-[76px] w-full cursor-pointer items-center gap-3 rounded-xl border-2 border-ink px-4 py-3 text-left text-[15px]";

type ThreadTabsProps = {
  threads: ListingThread[];
  listing: ListingDetail;
  meId: string;
  initialId: string | null;
};

function ThreadTabs({ threads, listing, meId, initialId }: ThreadTabsProps) {
  const id = useId();
  const listRef = useRef<HTMLDivElement>(null);
  // Fixed once picked: a new offer moves to the top of the tabs, but not under the reader.
  const [pickedId, setPickedId] = useState(initialId ?? threads[0]!.$id);
  const selected = threads.find((thread) => thread.$id === pickedId) ?? threads[0]!;

  // Arrows only move focus. Opening a thread marks it read, so that takes Enter or a click.
  const handleKeyDown = (event: KeyboardEvent) => {
    const tabs = [...listRef.current!.querySelectorAll<HTMLElement>("[role=tab]")];
    const at = tabs.indexOf(document.activeElement as HTMLElement);
    const next = {
      ArrowDown: (at + 1) % tabs.length,
      ArrowUp: (at - 1 + tabs.length) % tabs.length,
      Home: 0,
      End: tabs.length - 1,
    }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    tabs[next]?.focus();
  };

  return (
    <div class="grid items-start gap-6 md:grid-cols-[minmax(230px,1fr)_minmax(0,1.7fr)] lg:grid-cols-[minmax(300px,1fr)_minmax(0,2.4fr)]">
      <div
        ref={listRef}
        role="tablist"
        aria-label="Conversations about this listing"
        aria-orientation="vertical"
        class="flex flex-col gap-2.5"
        onKeyDown={handleKeyDown}
      >
        {threads.map((thread) => {
          const isSelected = thread === selected;
          return (
            <button
              key={thread.$id}
              type="button"
              role="tab"
              id={`${id}-tab-${thread.$id}`}
              aria-selected={isSelected}
              aria-controls={isSelected ? `${id}-panel` : undefined}
              tabIndex={isSelected ? 0 : -1}
              class={cx(TAB, isSelected ? "bg-ink text-surface" : "bg-surface text-ink")}
              onClick={() => setPickedId(thread.$id)}
            >
              <TabContent thread={thread} listing={listing} meId={meId} isSelected={isSelected} />
            </button>
          );
        })}
      </div>
      <div
        role="tabpanel"
        id={`${id}-panel`}
        aria-labelledby={`${id}-tab-${selected.$id}`}
        class="min-w-0"
      >
        <Thread
          key={selected.$id}
          conversation={selected}
          listing={listing}
          meId={meId}
          headingLevel={3}
          flat
        />
      </div>
    </div>
  );
}

type TabContentProps = {
  thread: ListingThread;
  listing: ListingDetail;
  meId: string;
  isSelected?: boolean;
};

/** Who, what they offered, and where it stands. */
function TabContent({ thread, listing, meId, isSelected = false }: TabContentProps) {
  const name = thread.otherUser?.name?.trim() || "A neighbor";
  const { detail, pill } = summarize(thread, listing, meId);
  return (
    <>
      <Avatar id={thread.otherUserId} name={name} imageUrl={thread.otherUser?.avatarUrl} />
      <span class="min-w-0">
        <span class="block text-base font-bold break-words">{name}</span>
        <span class={cx("mt-0.5 block text-sm", isSelected ? "text-line" : "text-ink-muted")}>
          {detail}
        </span>
      </span>
      {pill ? (
        <span
          class={cx(
            "ml-auto shrink-0 rounded-full border-2 border-ink px-2.5 py-[3px] text-[13px] leading-[1.2] font-bold text-ink",
            pill.color,
          )}
        >
          {pill.label}
        </span>
      ) : null}
    </>
  );
}

/** The offer's state now, and whether the seller is the one to answer it. */
export function standing(thread: ListingThread, listing: ListingDetail, meId: string) {
  const offer = conversationOffer(thread);
  if (!offer) return null;
  const state = currentOfferState(offer, listing.status, new Date());
  return { offer, state, isMyTurn: state === "live" && offerTurn(thread, offer) === meId };
}

/** The seller's turn first, or the deal, once there is one. The rest stays newest first. */
function sortThreads(threads: ListingThread[], listing: ListingDetail, meId: string) {
  const isFirst = (thread: ListingThread) => {
    const now = standing(thread, listing, meId);
    return now !== null && (now.isMyTurn || now.state === "accepted" || now.state === "traded");
  };
  return [...threads].sort((a, b) => Number(isFirst(b)) - Number(isFirst(a)));
}

const STATE_PILLS: Record<OfferState, { label: string; color: string }> = {
  live: { label: "Waiting", color: "bg-line" },
  held: { label: "On hold", color: "bg-line" },
  accepted: { label: "Deal", color: "bg-mint" },
  traded: { label: "Traded", color: "bg-mint" },
  rejected: { label: "Rejected", color: "bg-line" },
  withdrawn: { label: "Withdrawn", color: "bg-line" },
  expired: { label: "Expired", color: "bg-line" },
  cancelled: { label: "Cancelled", color: "bg-line" },
  closed: { label: "Closed", color: "bg-line" },
};

function summarize(thread: ListingThread, listing: ListingDetail, meId: string) {
  const now = standing(thread, listing, meId);
  const unread = isConversationUnread(thread, meId) ? { label: "New", color: "bg-surface" } : null;
  if (!now) return { detail: "Question", pill: unread };
  const { offer, state, isMyTurn } = now;
  const amount = formatPrice(offer.amount);
  const previous = thread.offerPreviousAmount;
  const detail =
    offer.amount === 0
      ? "Asked for it"
      : offer.by === meId
        ? `${amount}, your counter`
        : previous !== null && previous !== offer.amount
          ? `${amount}, was ${formatPrice(previous)}`
          : offer.amount === listing.price
            ? `${amount}, full price`
            : amount;
  const pill = isMyTurn
    ? { label: "Your turn", color: "bg-sun" }
    : state === "accepted"
      ? STATE_PILLS.accepted
      : (unread ?? STATE_PILLS[state]);
  return { detail, pill };
}

type ThreadScreenProps = { listing: ListingDetail; meId: string; threadId: string };

/** One person's conversation on its own screen, for phones. */
export function ThreadScreen({ listing, meId, threadId }: ThreadScreenProps) {
  const query = useListingThreads(listing.$id);
  const thread = query.data?.find((item) => item.$id === threadId);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const name = thread?.otherUser?.name?.trim() || "A neighbor";

  useEffect(() => {
    // The router only scrolls up when the path changes, and this is the same listing.
    window.scrollTo(0, 0);
    headingRef.current?.focus({ preventScroll: true });
  }, [threadId, thread !== undefined]);

  return (
    <div class={PAGE}>
      <BackLink href={`/listings/${listing.$id}`}>All offers for {listing.gameName}</BackLink>
      {thread ? (
        <>
          <div class="mb-4 flex items-center gap-3">
            <Avatar id={thread.otherUserId} name={name} imageUrl={thread.otherUser?.avatarUrl} />
            <h1
              ref={headingRef}
              tabIndex={-1}
              class="font-display m-0 min-w-0 text-[28px] font-extrabold break-words outline-none"
            >
              {firstName(thread.otherUser?.name) ?? name}
            </h1>
          </div>
          <Thread key={thread.$id} conversation={thread} listing={listing} meId={meId} />
        </>
      ) : query.isPending ? (
        <p role="status" class="text-ink-muted">
          Loading conversation…
        </p>
      ) : (
        <p role="alert" class="text-base font-semibold">
          {query.isError ? "This conversation didn't load." : "We can't find that conversation."}
        </p>
      )}
    </div>
  );
}
