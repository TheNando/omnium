import { useState } from "preact/hooks";
import { useExistingConversation, useGtcAction, useListings } from "@omnium/query";
import { errorMessage } from "../lib/format";

type Props = {
  recipientId: string;
  recipientName: string;
  listingId?: string | null;
  onSuccess?: (conversationId: string) => void;
  onCancel?: () => void;
};

/** Renders a form for starting a conversation with another user. */
export function MessageForm({
  recipientId,
  recipientName,
  listingId: initialListingId,
  onSuccess,
  onCancel,
}: Props) {
  const [text, setText] = useState("");
  const [listingId, setListingId] = useState<string | null>(initialListingId ?? null);
  const { data: listings = [] } = useListings(
    { userId: recipientId, status: "open" },
    { enabled: !initialListingId },
  );
  const { data: existing } = useExistingConversation(recipientId, listingId);
  const send = useGtcAction();
  const loading = send.isPending;
  const error = send.error ? errorMessage(send.error, "Failed to send message") : "";

  const handleSubmit = (e: Event) => {
    e.preventDefault();
    if (!text.trim()) return;
    send.mutate(
      { action: "startConversation", recipientId, listingId, text: text.trim() },
      { onSuccess: (conversationId) => onSuccess?.(conversationId) },
    );
  };

  return (
    <div class="bg-base-100 p-6 rounded-xl border border-base-300 shadow-sm">
      <h3 class="text-lg font-bold mb-4">Message {recipientName}</h3>

      {existing && (
        <div class="mb-6 p-4 bg-info/10 text-info-content rounded-lg border border-info/20 text-sm">
          <p class="font-semibold mb-2">You've talked to {recipientName} about this before:</p>
          <ul class="space-y-1">
            <li>
              <a href={`/inbox/${existing.$id}`} class="link link-primary">
                Resume conversation from {new Date(existing.$createdAt).toLocaleDateString()}
              </a>
            </li>
          </ul>
        </div>
      )}

      <form onSubmit={handleSubmit} class="space-y-4">
        {!initialListingId && listings.length > 0 && (
          <div class="form-control w-full">
            <label class="label">
              <span class="label-text">Attach a listing (optional)</span>
            </label>
            <select
              class="select select-bordered w-full"
              value={listingId || ""}
              onChange={(e) => setListingId((e.target as HTMLSelectElement).value || null)}
            >
              <option value="">None</option>
              {listings.map((l) => (
                <option key={l.$id} value={l.$id}>
                  {l.gameName}
                </option>
              ))}
            </select>
          </div>
        )}

        <div class="form-control w-full">
          <label class="label">
            <span class="label-text">Message</span>
          </label>
          <textarea
            class="textarea textarea-bordered h-32 w-full"
            placeholder={`Hi ${recipientName}, I'm interested in...`}
            value={text}
            onInput={(e) => setText((e.target as HTMLTextAreaElement).value)}
            required
          />
        </div>

        {error && <p class="text-error text-sm">{error}</p>}

        <div class="flex justify-end gap-3 mt-6">
          {onCancel && (
            <button type="button" class="btn btn-ghost" onClick={onCancel} disabled={loading}>
              Cancel
            </button>
          )}
          <button type="submit" class="btn btn-primary px-8" disabled={loading || !text.trim()}>
            {loading ? <span class="loading loading-spinner loading-xs" /> : "Send Message"}
          </button>
        </div>
      </form>
    </div>
  );
}
