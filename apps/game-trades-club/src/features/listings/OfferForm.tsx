import { useEffect, useId, useRef, useState } from "preact/hooks";
import { MAX_MESSAGE_LENGTH } from "@omnium/schemas";
import { AmountField, offerCents } from "../../components/AmountField";
import { Button, errorClass, fieldClass, hintClass, labelClass } from "../../components/ui";
import { formatPrice } from "../../lib/format";

type Props = {
  /** `buy` sends the listed price; `offer` asks for an amount. */
  kind: "buy" | "offer";
  listedPrice: number;
  sellerName: string | null;
  /** The dollar amount as typed. Kept by the parent, which still needs it if the form closes. */
  amount: string;
  onAmount: (amount: string) => void;
  sending: boolean;
  /** Why the last send failed. */
  error: string | null;
  onSend: (cents: number, note: string) => void;
  onCancel: () => void;
};

/** Makes an offer. Lives inside the buy card. */
export function OfferForm({
  kind,
  listedPrice,
  sellerName,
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

  const cents = buying ? listedPrice : offerCents(amount, listedPrice);

  const handleSubmit = (event: Event) => {
    event.preventDefault();
    if (cents !== null && !sending) onSend(cents, note.trim());
  };

  const label = buying
    ? `Send to ${seller}`
    : cents === null
      ? "Send offer"
      : `Offer ${formatPrice(cents)}`;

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
        <AmountField
          label="Your offer"
          value={amount}
          onValue={onAmount}
          listedPrice={listedPrice}
          hint={`Any whole dollar amount up to ${price}.`}
          readOnly={sending}
        />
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
          disabled={cents === null || sending}
        >
          {sending ? "Sending…" : label}
        </Button>
      </div>
    </form>
  );
}
