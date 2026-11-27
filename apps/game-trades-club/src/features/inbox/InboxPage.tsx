import { useConversation, useConversations, useGtcAction, useMe } from "@omnium/query";
import { isConversationUnread } from "@omnium/schemas";
import { useState } from "preact/hooks";
import { errorMessage } from "../../lib/format";

/** Renders the current user's conversation inbox and active message thread. */
export function InboxPage({ id }: { id?: string }) {
  const { data: me } = useMe();
  const conversationsQuery = useConversations();
  const conversations = conversationsQuery.data ?? [];
  const thread = useConversation(id);
  const activeConversation = thread.data ?? null;
  const send = useGtcAction();
  const [replyText, setReplyText] = useState("");
  const sending = send.isPending;
  const loading = conversationsQuery.isPending || (!!id && thread.isPending);
  const error = conversationsQuery.isError
    ? "Failed to load inbox"
    : thread.isError || (id && thread.data === null)
      ? "Failed to load conversation"
      : "";

  const handleReply = (e: Event) => {
    e.preventDefault();
    if (!id || !replyText.trim() || sending) return;
    send.mutate(
      { action: "sendMessage", conversationId: id, text: replyText.trim() },
      {
        onSuccess: () => setReplyText(""),
        onError: (err) => alert(errorMessage(err, "Failed to send message")),
      },
    );
  };

  if (!me && !conversationsQuery.isPending) {
    return <div class="p-8 text-center">Sign in to see your messages.</div>;
  }

  if (loading && conversations.length === 0) {
    return <div class="p-8 text-center">Loading inbox...</div>;
  }

  return (
    <div class="max-w-6xl mx-auto px-4 md:px-8 py-8 flex flex-col md:flex-row gap-6 h-[calc(100vh-8rem)]">
      {/* Sidebar */}
      <div class={`w-full md:w-80 shrink-0 flex flex-col ${id ? "hidden md:flex" : "flex"}`}>
        <h1 class="text-2xl font-bold mb-6">Messages</h1>
        <div class="flex-1 overflow-y-auto space-y-2 pr-2">
          {conversations.length === 0 ? (
            <p class="text-base-content/50 italic text-sm">No messages yet.</p>
          ) : (
            conversations.map((conv) => {
              const unread = !!me && conv.$id !== id && isConversationUnread(conv, me.id);
              return (
                <a
                  key={conv.$id}
                  href={`/inbox/${conv.$id}`}
                  class={`block p-4 rounded-xl border transition-colors ${
                    conv.$id === id
                      ? "bg-primary text-primary-content border-primary"
                      : "bg-base-100 border-base-300 hover:bg-base-200"
                  }`}
                >
                  <div class="flex justify-between items-start mb-1">
                    <span class={`font-bold truncate ${unread ? "text-primary" : ""}`}>
                      {conv.otherUser?.name || "Neighbor"}
                    </span>
                    {unread && <span class="badge badge-primary badge-sm">new</span>}
                  </div>
                  {conv.listingId && conv.listingGameName && (
                    <p
                      class={`text-xs truncate mb-1 ${conv.$id === id ? "text-primary-content/70" : "text-base-content/50"}`}
                    >
                      {conv.listingGameName}
                    </p>
                  )}
                  <p
                    class={`text-sm truncate ${conv.$id === id ? "text-primary-content/80" : "text-base-content/60"}`}
                  >
                    {conv.lastMessageText || "No messages yet"}
                  </p>
                  {conv.lastMessageAt && (
                    <span
                      class={`text-[10px] mt-2 block ${conv.$id === id ? "text-primary-content/60" : "text-base-content/40"}`}
                    >
                      {new Date(conv.lastMessageAt).toLocaleDateString()}
                    </span>
                  )}
                </a>
              );
            })
          )}
        </div>
      </div>

      {/* Main Content */}
      <div
        class={`flex-1 flex flex-col bg-base-100 rounded-2xl border border-base-300 overflow-hidden ${!id ? "hidden md:flex items-center justify-center italic text-base-content/40" : "flex"}`}
      >
        {!id ? (
          <p>Select a conversation to start chatting</p>
        ) : thread.isPending ? (
          <div class="p-8 text-center">Loading conversation...</div>
        ) : activeConversation ? (
          <>
            <div class="p-4 border-b border-base-300 flex items-center justify-between bg-base-200/50">
              <div class="flex items-center gap-3">
                <a href="/inbox" class="md:hidden btn btn-ghost btn-sm btn-circle">
                  <svg
                    xmlns="http://www.w3.org/2000/svg"
                    class="h-5 w-5"
                    fill="none"
                    viewBox="0 0 24 24"
                    stroke="currentColor"
                  >
                    <path
                      stroke-linecap="round"
                      stroke-linejoin="round"
                      stroke-width="2"
                      d="M15 19l-7-7 7-7"
                    />
                  </svg>
                </a>
                <div>
                  <h2 class="font-bold">
                    {activeConversation.conversation.otherUser?.name || "Neighbor"}
                  </h2>
                  {activeConversation.conversation.listingId &&
                    activeConversation.conversation.listingGameName && (
                      <a
                        href={`/listings/${activeConversation.conversation.listingId}`}
                        class="text-xs link link-primary"
                      >
                        {activeConversation.conversation.listingGameName}
                      </a>
                    )}
                </div>
              </div>
            </div>

            <div class="flex-1 overflow-y-auto p-4 flex flex-col-reverse">
              <div class="space-y-4">
                {activeConversation.messages.map((msg) => {
                  const fromOther = msg.senderId !== me?.id;
                  return (
                    <div
                      key={msg.$id}
                      class={`flex items-end gap-2 ${fromOther ? "justify-start" : "justify-start flex-row-reverse"}`}
                    >
                      <MessageAvatar
                        name={msg.sender?.name ?? null}
                        avatarUrl={msg.sender?.avatarUrl ?? null}
                        title={fromOther ? (msg.sender?.name ?? "Neighbor") : "Me"}
                      />
                      <div
                        class={`max-w-[75%] p-3 rounded-2xl text-sm border whitespace-pre-wrap ${
                          fromOther
                            ? "bg-base-100 text-base-content border-base-300 rounded-bl-none"
                            : "bg-primary text-primary-content border-primary rounded-br-none"
                        }`}
                      >
                        {msg.text}
                        <div
                          class={`text-[10px] mt-1 ${fromOther ? "text-base-content/40" : "text-primary-content/60"}`}
                        >
                          {new Date(msg.$createdAt).toLocaleTimeString([], {
                            hour: "2-digit",
                            minute: "2-digit",
                          })}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <form
              onSubmit={handleReply}
              class="p-4 border-t border-base-300 bg-base-100 flex gap-2"
            >
              <input
                type="text"
                class="input input-bordered flex-1"
                placeholder="Type a message..."
                maxLength={5000}
                value={replyText}
                onInput={(e) => setReplyText((e.target as HTMLInputElement).value)}
                disabled={sending}
              />
              <button type="submit" class="btn btn-primary" disabled={sending || !replyText.trim()}>
                {sending ? <span class="loading loading-spinner loading-xs" /> : "Send"}
              </button>
            </form>
          </>
        ) : (
          <div class="p-8 text-center text-error">{error || "Failed to load conversation"}</div>
        )}
      </div>
    </div>
  );
}

function MessageAvatar({
  name,
  avatarUrl,
  title,
}: {
  name: string | null;
  avatarUrl: string | null;
  title: string;
}) {
  const initial = (name ?? "N").slice(0, 1).toUpperCase();
  return (
    <div
      title={title}
      class="w-8 h-8 shrink-0 rounded-full overflow-hidden border border-base-300 bg-base-200 grid place-items-center"
    >
      {avatarUrl ? (
        <img
          alt={name ?? "User"}
          src={avatarUrl}
          referrerpolicy="no-referrer"
          class="w-full h-full object-cover"
        />
      ) : (
        <span class="text-xs font-semibold text-base-content/70">{initial}</span>
      )}
    </div>
  );
}
