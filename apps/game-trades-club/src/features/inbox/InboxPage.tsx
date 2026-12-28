import type { InboxThread } from "@omnium/appwrite";
import { useInboxThreads, useListing, useMe } from "@omnium/query";
import type { ComponentChildren } from "preact";
import { useEffect, useRef } from "preact/hooks";
import { Avatar } from "../../components/Avatar";
import { Button, CARD, cx } from "../../components/ui";
import { firstName } from "../../lib/format";
import { signInHref } from "../../lib/signIn";
import { useDocumentTitle } from "../../lib/useDocumentTitle";
import { useMediaQuery } from "../../lib/useMediaQuery";
import { BackLink, PAGE } from "../listings/ListingStates";
import { isMyTurn } from "../threads/standing";
import { Thread } from "../threads/Thread";
import { ConversationList } from "./ConversationList";
import { ConversationListing } from "./ConversationListing";

/** The member's conversations across all listings, with the open one beside or instead of the list. */
export function InboxPage({ id }: { id?: string }) {
  const me = useMe();
  const query = useInboxThreads();
  const wide = useMediaQuery("(min-width: 768px)");
  useDocumentTitle("Messages");

  // Back from a person's screen on a phone: put focus on their row again.
  const listRef = useRef<HTMLElement>(null);
  const lastId = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (!id && !wide && lastId.current) {
      listRef.current?.querySelector<HTMLElement>(`[data-thread="${lastId.current}"]`)?.focus();
    }
    lastId.current = id;
  }, [id, wide]);

  if (me.data === null) {
    return (
      <Page>
        <Notice
          title="Sign in to see your messages"
          text="Offers and questions about games are private to the two people in them."
        >
          <Button href={signInHref(id ? `/inbox/${id}` : "/inbox")}>Sign in</Button>
        </Notice>
      </Page>
    );
  }
  if (!me.data || !query.data) {
    const failed = me.isError || query.isError;
    return (
      <Page>
        {failed ? (
          <Notice
            alert
            title="Your messages didn't load"
            text="Check your connection and try again."
          >
            <Button onClick={() => void (me.isError ? me : query).refetch()}>Try again</Button>
          </Notice>
        ) : (
          <ListSkeleton />
        )}
      </Page>
    );
  }

  const meId = me.data.id;
  const threads = query.data;
  const thread = threads.find((item) => item.$id === id);
  const conversation = thread ? (
    <Conversation key={thread.$id} thread={thread} meId={meId} />
  ) : id && query.isFetching ? (
    <p role="status" class="m-0 text-ink-muted">
      Loading conversation…
    </p>
  ) : id ? (
    <Notice
      alert
      title="We can't find that conversation"
      text="The link may be wrong, or it belongs to another account."
    >
      <Button href="/inbox">All messages</Button>
    </Notice>
  ) : null;

  if (id && !wide) {
    return (
      <div class={PAGE}>
        <BackLink href="/inbox">All messages</BackLink>
        {thread ? <PersonHeading key={thread.$id} thread={thread} /> : null}
        {conversation}
      </div>
    );
  }

  if (threads.length === 0 && !id) {
    return (
      <Page>
        <Notice
          title="No messages yet"
          text="Ask about a game or make an offer, and the conversation shows up here. So does anyone who writes about a game you list."
        >
          <Button href="/browse">Browse games</Button>
          <Button href="/add-listing" variant="secondary" shadow="none">
            Sell a game
          </Button>
        </Notice>
      </Page>
    );
  }

  const list = <ConversationList threads={threads} meId={meId} openId={id} />;
  if (!wide) {
    return (
      <Page>
        <nav ref={listRef} aria-label="Conversations">
          {list}
        </nav>
      </Page>
    );
  }
  return (
    <Page>
      <div class="grid items-start gap-7 md:grid-cols-[minmax(270px,1fr)_minmax(0,1.6fr)] lg:grid-cols-[minmax(340px,1fr)_minmax(0,2fr)]">
        {/* Scrolls by itself, so a long list never pushes the open conversation out of reach. */}
        <nav
          aria-label="Conversations"
          class="sticky top-24 -m-1 max-h-[calc(100dvh-7rem)] overflow-y-auto p-1"
        >
          {list}
        </nav>
        <div class="min-w-0">
          {conversation ?? (
            <NothingOpen waiting={threads.filter((item) => isMyTurn(item, meId)).length} />
          )}
        </div>
      </div>
    </Page>
  );
}

function Page({ children }: { children: ComponentChildren }) {
  return (
    <div class={PAGE}>
      <h1 class="font-display mt-0 mb-[18px] text-4xl leading-[1.05] font-extrabold md:mb-6 md:text-[44px]">
        Messages
      </h1>
      {children}
    </div>
  );
}

type ConversationProps = { thread: InboxThread; meId: string };

function Conversation({ thread, meId }: ConversationProps) {
  return thread.listingId ? (
    <ListedConversation thread={thread} listingId={thread.listingId} meId={meId} />
  ) : (
    <div class="flex flex-col gap-4">
      {thread.listingGameName ? (
        <ConversationListing thread={thread} listing={null} meId={meId} onRetry={() => {}} />
      ) : null}
      <Thread
        conversation={thread}
        listing={null}
        meId={meId}
        headingLevel={thread.listingGameName ? 3 : 2}
      />
    </div>
  );
}

/** Follows the listing itself, like the listing page, so both show the same offer and controls. */
function ListedConversation({
  thread,
  listingId,
  meId,
}: ConversationProps & { listingId: string }) {
  const query = useListing(listingId);
  if (query.isPending) {
    return (
      <p role="status" class="m-0 text-ink-muted">
        Loading conversation…
      </p>
    );
  }
  return (
    <div class="flex flex-col gap-4">
      <ConversationListing
        thread={thread}
        listing={query.data}
        meId={meId}
        onRetry={() => void query.refetch()}
      />
      <Thread conversation={thread} listing={query.data} meId={meId} headingLevel={3} />
    </div>
  );
}

/** Names the phone's conversation screen, and takes focus because the list is gone. */
function PersonHeading({ thread }: { thread: InboxThread }) {
  const ref = useRef<HTMLHeadingElement>(null);
  const name = thread.otherUser?.name?.trim() || "A neighbor";
  useEffect(() => ref.current?.focus({ preventScroll: true }), []);
  return (
    <div class="mb-4 flex items-center gap-3">
      <Avatar id={thread.otherUserId} name={name} imageUrl={thread.otherUser?.avatarUrl} />
      <h1
        ref={ref}
        tabIndex={-1}
        class="font-display m-0 min-w-0 text-[28px] font-extrabold break-words outline-none"
      >
        {firstName(thread.otherUser?.name) ?? name}
      </h1>
    </div>
  );
}

/** Nothing opens by itself, because opening a conversation marks it read. */
function NothingOpen({ waiting }: { waiting: number }) {
  return (
    <div class="rounded-2xl border-2 border-dashed border-ink px-7 py-14 text-center">
      <p class="font-display m-0 text-2xl font-extrabold">Pick a conversation</p>
      {waiting > 0 ? (
        <p class="mt-2 mb-0 text-ink-muted">
          {waiting === 1 ? "1 offer is" : `${waiting} offers are`} waiting for your answer.
        </p>
      ) : null}
    </div>
  );
}

type NoticeProps = { title: string; text: string; alert?: boolean; children: ComponentChildren };

function Notice({ title, text, alert = false, children }: NoticeProps) {
  return (
    <div
      role={alert ? "alert" : undefined}
      class={cx(CARD, "mx-auto max-w-lg px-7! py-9! text-center")}
    >
      <h2 class="font-display m-0 text-[26px] leading-[1.15] font-extrabold">{title}</h2>
      <p class="mt-2.5 mb-[22px] text-ink-muted">{text}</p>
      <div class="flex flex-wrap justify-center gap-3">{children}</div>
    </div>
  );
}

function ListSkeleton() {
  const block = "h-[98px] rounded-xl bg-line motion-safe:animate-pulse";
  return (
    <div class="max-w-[400px]">
      <p role="status" class="sr-only">
        Loading your messages
      </p>
      <div aria-hidden="true" class="flex flex-col gap-2.5">
        <div class={block} />
        <div class={block} />
        <div class={block} />
      </div>
    </div>
  );
}
