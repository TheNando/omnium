import { useEffect, useId, useRef, useState } from "preact/hooks";
import { MAX_MESSAGE_LENGTH, type Offer, type OfferState } from "@omnium/schemas";
import { Button, errorClass, fieldClass, hintClass, labelClass } from "../../components/ui";
import { dollarsToCents, formatPrice } from "../../lib/format";

type Props = {
  /** `buy` sends the listed price; `offer` asks for an amount. */
  kind: "buy" | "offer";
  listedPrice: number;
  sellerName: string | null;
  /** The buyer's offer so far, when this changes it. */
  current: { offer: Offer; state: OfferState } | null;
  /** The dollar amount as typed. Kept by the parent, which still needs it if the form closes. */
  amount: string;
  onAmount: (amount: string) => void;
  sending: boolean;
  /** Why the last send failed. */
  error: string | null;
  onSend: (cents: number, note: string) => void;
  onCancel: () => void;
};

/** Sends or changes an offer. Lives inside the buy card. */
export function OfferForm({
  kind,
  listedPrice,
  sellerName,
  current,
  amount,
  onAmount,
  sending,
  error,
  onSend,
  onCancel,
}: Props) {
  const id = useId();
  const formRef = useRef<HTMLFormElement>(null);
  const [note, setNote] = useState("");
  const free = listedPrice === 0;
  const buying = kind === "buy" || free;
  const seller = sellerName ?? "the seller";
  const price = formatPrice(listedPrice);

  useEffect(() => formRef.current?.querySelector<HTMLElement>("input, textarea")?.focus(), []);

  const cents = buying ? listedPrice : dollarsToCents(amount);
  const amountError = buying ? null : amountProblem(amount, cents, listedPrice);
  // The form opens on the current amount, so that isn't a mistake, just nothing to send yet.
  const unchanged = current?.state === "live" && cents === current.offer.amount;
  const ready = cents !== null && !amountError && !unchanged;

  const handleSubmit = (event: Event) => {
    event.preventDefault();
    if (ready && !sending) onSend(cents, note.trim());
  };

  const label = buying
    ? `Send to ${seller}`
    : !ready
      ? "Send offer"
      : `${current ? "Change to" : "Offer"} ${formatPrice(cents)}`;

  return (
    <form ref={formRef} class="mt-5" onSubmit={handleSubmit}>
      {buying ? (
        <div id={`${id}-about`}>
          <p class="m-0 text-base leading-normal font-bold">
            {free ? "Ask for this game" : `Buy at the full price of ${price}`}
          </p>
          <p class={`${hintClass} mt-1 mb-0`}>
            {free
              ? `${sellerName ?? "The seller"} picks who gets it, so the game isn't yours yet.`
              : `${sellerName ?? "The seller"} still has to accept, so the game isn't yours yet.`}
          </p>
        </div>
      ) : (
        <>
          <label class={labelClass} for={`${id}-amount`}>
            Your offer
          </label>
          <div class="flex">
            <span
              aria-hidden="true"
              class="grid size-12 shrink-0 place-items-center rounded-l-[10px] border-2 border-r-0 border-ink bg-line font-bold"
            >
              $
            </span>
            <input
              id={`${id}-amount`}
              class={`${fieldClass} h-12 rounded-l-none text-xl font-bold`}
              inputMode="numeric"
              autocomplete="off"
              value={amount}
              readOnly={sending}
              aria-invalid={amountError !== null}
              aria-describedby={`${id}-hint`}
              onInput={(event) => onAmount(event.currentTarget.value)}
            />
          </div>
          <p id={`${id}-hint`} class={`${amountError ? errorClass : hintClass} mt-2 mb-0`}>
            {amountError ?? `Any whole dollar amount up to ${price}.`}
          </p>
        </>
      )}

      <label class={`${labelClass} mt-4`} for={`${id}-note`}>
        Message (optional)
      </label>
      <textarea
        id={`${id}-note`}
        class={`${fieldClass} py-3`}
        rows={2}
        maxLength={MAX_MESSAGE_LENGTH}
        placeholder="I can meet this weekend"
        value={note}
        readOnly={sending}
        aria-describedby={buying ? `${id}-about` : undefined}
        onInput={(event) => setNote(event.currentTarget.value)}
      />

      {error ? (
        <p role="alert" class={`${errorClass} mt-3.5 mb-0`}>
          {error}
        </p>
      ) : null}

      <div class="mt-[18px] flex flex-wrap gap-3">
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
        <Button
          type="submit"
          size="lg"
          shadow="flame"
          class="flex-auto"
          disabled={!ready || sending}
        >
          {sending ? "Sending…" : label}
        </Button>
      </div>
    </form>
  );
}

/** What's wrong with the typed amount, or null when it's fine or still empty. */
function amountProblem(typed: string, cents: number | null, listedPrice: number): string | null {
  if (!typed.trim()) return null;
  if (cents === null) return "Offer a whole dollar amount.";
  if (cents <= listedPrice) return null;
  return `Offer ${formatPrice(listedPrice)} or less. That's the listed price.`;
}
