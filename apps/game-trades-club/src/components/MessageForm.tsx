import { useEffect, useId, useRef, useState } from "preact/hooks";
import { GtcActionError, useExistingConversation, useGtcAction, useListings } from "@omnium/query";
import { MAX_MESSAGE_LENGTH } from "@omnium/schemas";
import { Button, errorClass, fieldClass, labelClass } from "./ui";

type Props = {
  recipientId: string;
  recipientName: string;
  /** Asks about this listing. Without it, the person can pick one of the recipient's listings. */
  listingId?: string | null;
  onSuccess?: (conversationId: string) => void;
  onCancel?: () => void;
};

/** Form for messaging another member. Draws no box of its own, so it fits inside a card. */
export function MessageForm({
  recipientId,
  recipientName,
  listingId: initialListingId,
  onSuccess,
  onCancel,
}: Props) {
  const id = useId();
  const textRef = useRef<HTMLTextAreaElement>(null);
  const [text, setText] = useState("");
  const [listingId, setListingId] = useState<string | null>(initialListingId ?? null);
  const { data: listings = [] } = useListings(
    { userId: recipientId, status: "open" },
    { enabled: !initialListingId },
  );
  const { data: existing } = useExistingConversation(recipientId, listingId);
  const send = useGtcAction();
  const sending = send.isPending;

  useEffect(() => textRef.current?.focus(), []);

  const handleSubmit = (event: Event) => {
    event.preventDefault();
    if (!text.trim() || sending) return;
    send.mutate(
      { action: "startConversation", recipientId, listingId, text: text.trim() },
      { onSuccess: (conversationId) => onSuccess?.(conversationId) },
    );
  };

  return (
    <form onSubmit={handleSubmit}>
      {existing ? (
        <p class="mt-0 mb-4 rounded-xl border-2 border-ink bg-paper px-3.5 py-2.5 text-[15px] leading-normal">
          You're already talking with {recipientName} about this.{" "}
          <a href={`/inbox/${existing.$id}`} class="font-bold underline underline-offset-4">
            Open the conversation
          </a>
        </p>
      ) : null}

      {!initialListingId && listings.length > 0 ? (
        <div class="mb-4">
          <label class={labelClass} for={`${id}-listing`}>
            About a game (optional)
          </label>
          <select
            id={`${id}-listing`}
            class={`${fieldClass} h-12`}
            value={listingId ?? ""}
            disabled={sending}
            onChange={(event) => setListingId(event.currentTarget.value || null)}
          >
            <option value="">None</option>
            {listings.map((listing) => (
              <option key={listing.$id} value={listing.$id}>
                {listing.gameName}
              </option>
            ))}
          </select>
        </div>
      ) : null}

      <label class={labelClass} for={`${id}-text`}>
        {initialListingId ? "Question for" : "Message"} {recipientName}
      </label>
      <textarea
        ref={textRef}
        id={`${id}-text`}
        class={`${fieldClass} py-3`}
        rows={3}
        maxLength={MAX_MESSAGE_LENGTH}
        placeholder={initialListingId ? "Hi! Is the box in good shape?" : "Hi! I'm interested in…"}
        value={text}
        readOnly={sending}
        onInput={(event) => setText(event.currentTarget.value)}
        required
      />

      {send.error ? (
        <p role="alert" class={`${errorClass} mt-2 mb-0`}>
          {send.error instanceof GtcActionError
            ? send.error.message
            : "Your message didn't send. Try again."}
        </p>
      ) : null}

      <div class="mt-4 flex flex-wrap gap-3">
        {onCancel ? (
          <Button
            variant="secondary"
            size="lg"
            shadow="none"
            class="flex-auto"
            onClick={onCancel}
            disabled={sending}
          >
            Cancel
          </Button>
        ) : null}
        <Button
          type="submit"
          size="lg"
          shadow="flame"
          class="flex-auto"
          disabled={sending || !text.trim()}
        >
          {sending ? "Sending…" : "Send message"}
        </Button>
      </div>
    </form>
  );
}

/** Shown in place of the form once a message is sent. Takes focus, because the form is gone. */
export function MessageSent({ conversationId }: { conversationId: string }) {
  const ref = useRef<HTMLParagraphElement>(null);
  useEffect(() => ref.current?.focus(), []);
  return (
    <p
      ref={ref}
      tabIndex={-1}
      role="status"
      class="mt-4 mb-0 text-[15px] leading-normal outline-none first:mt-0"
    >
      <strong>Message sent.</strong>{" "}
      <a href={`/inbox/${conversationId}`} class="font-bold underline underline-offset-4">
        Open the conversation
      </a>
    </p>
  );
}
