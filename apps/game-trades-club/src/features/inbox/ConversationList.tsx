import type { InboxThread } from "@omnium/appwrite";
import { isConversationUnread } from "@omnium/schemas";
import { useId } from "preact/hooks";
import { Avatar } from "../../components/Avatar";
import { cx } from "../../components/ui";
import { formatDay, formatTime } from "../../lib/format";
import { offerSummary, standing } from "../threads/standing";

/** Whether an offer in this thread waits for the reader's answer. */
export const isMyTurn = (thread: InboxThread, meId: string) =>
  standing(thread, thread.listing, meId)?.isMyTurn ?? false;

type ListProps = { threads: InboxThread[]; meId: string; openId: string | undefined };

/** Every conversation: the offers to answer first, then the rest, each newest first. */
export function ConversationList({ threads, meId, openId }: ListProps) {
  const mine = threads.filter((thread) => isMyTurn(thread, meId));
  const rest = threads.filter((thread) => !mine.includes(thread));
  const group = (list: InboxThread[]) =>
    list.map((thread) => (
      <Row key={thread.$id} thread={thread} meId={meId} isOpen={thread.$id === openId} />
    ));
  return (
    <div class="flex flex-col gap-[26px]">
      {mine.length > 0 ? <Group title="Your turn">{group(mine)}</Group> : null}
      {rest.length > 0 ? (
        <Group title={mine.length > 0 ? "Everything else" : "Conversations"}>{group(rest)}</Group>
      ) : null}
    </div>
  );
}

function Group({ title, children }: { title: string; children: preact.ComponentChildren }) {
  const id = useId();
  return (
    <section aria-labelledby={id}>
      <h2
        id={id}
        class="mt-0 mb-2.5 text-[13px] font-bold tracking-[0.1em] text-ink-muted uppercase"
      >
        {title}
      </h2>
      <ul class="m-0 flex list-none flex-col gap-2.5 p-0">{children}</ul>
    </section>
  );
}

const PILL =
  "shrink-0 rounded-full border-2 border-ink px-2.5 py-0.5 text-[13px] leading-[1.2] font-bold text-ink";

function Row({ thread, meId, isOpen }: { thread: InboxThread; meId: string; isOpen: boolean }) {
  const name = thread.otherUser?.name?.trim() || "A neighbor";
  const offer = offerSummary(thread, thread.listing, meId);
  const unread = !isOpen && isConversationUnread(thread, meId);
  const game = thread.listing?.gameName ?? thread.listingGameName;
  // In a listing's conversation the buyer is always the person who started it.
  const verb = thread.senderId === meId ? "Buying" : "Selling";
  const about = game ? `${verb} ${game} · ${(offer?.detail ?? "question").toLowerCase()}` : null;
  const muted = isOpen ? "text-line" : "text-ink-muted";
  return (
    <li>
      <a
        href={`/inbox/${thread.$id}`}
        data-thread={thread.$id}
        aria-current={isOpen ? "page" : undefined}
        class={cx(
          "flex items-start gap-3 rounded-xl border-2 border-ink px-4 py-3.5 no-underline",
          isOpen ? "bg-ink text-surface" : "bg-surface text-ink",
        )}
      >
        <Avatar id={thread.otherUserId} name={name} imageUrl={thread.otherUser?.avatarUrl} />
        <span class="min-w-0 flex-1">
          <span class="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span class="min-w-0 truncate text-base leading-[1.3] font-bold">{name}</span>
            {unread ? (
              <span class="shrink-0 rounded-full bg-ink px-2.5 py-0.5 text-xs font-bold text-sun">
                New
              </span>
            ) : null}
            {offer ? (
              <span class={cx(PILL, "ml-auto", offer.pill.color)}>{offer.pill.label}</span>
            ) : null}
          </span>
          {about ? (
            <span class="mt-[3px] block text-sm leading-[1.4] font-semibold break-words">
              {about}
            </span>
          ) : null}
          <span class={cx("mt-[3px] flex gap-2.5 text-sm leading-[1.4]", muted)}>
            <span class="min-w-0 flex-1 truncate">
              {thread.lastSenderId === meId ? "You: " : ""}
              {thread.lastMessageText ?? "No messages yet"}
            </span>
            {thread.lastMessageAt ? (
              <time dateTime={thread.lastMessageAt} class="shrink-0">
                {shortWhen(thread.lastMessageAt)}
              </time>
            ) : null}
          </span>
        </span>
      </a>
    </li>
  );
}

/** The time for today, the day for anything older. */
const shortWhen = (value: string) =>
  new Date(value).toDateString() === new Date().toDateString()
    ? formatTime(value)
    : formatDay(value);
