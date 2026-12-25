import { offerAmountError } from "@omnium/schemas";
import { useId } from "preact/hooks";
import { dollarsToCents, formatPrice } from "../lib/format";
import { errorClass, fieldClass, hintClass, labelClass } from "./ui";

type Props = {
  label: string;
  /** The dollar amount as typed. */
  value: string;
  onValue: (value: string) => void;
  listedPrice: number;
  hint: string;
  readOnly?: boolean;
  /** Start here when a dialog opens. */
  autofocus?: boolean;
};

/** Whole-dollar input for an offer, with its hint or what's wrong with the amount. */
export function AmountField({
  label,
  value,
  onValue,
  listedPrice,
  hint,
  readOnly = false,
  autofocus = false,
}: Props) {
  const id = useId();
  const error = amountProblem(value, listedPrice);
  return (
    <>
      <label class={labelClass} for={`${id}-amount`}>
        {label}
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
          value={value}
          readOnly={readOnly}
          data-autofocus={autofocus || undefined}
          aria-invalid={error !== null}
          aria-describedby={`${id}-hint`}
          onInput={(event) => onValue(event.currentTarget.value)}
        />
      </div>
      <p id={`${id}-hint`} class={`${error ? errorClass : hintClass} mt-2 mb-0`}>
        {error ?? hint}
      </p>
    </>
  );
}

/** The typed amount in cents, or null when it can't be offered. */
export function offerCents(typed: string, listedPrice: number): number | null {
  const cents = dollarsToCents(typed);
  return cents !== null && !offerAmountError(cents, listedPrice) ? cents : null;
}

/** What's wrong with the typed amount, or null when it's fine or still empty. */
function amountProblem(typed: string, listedPrice: number): string | null {
  if (!typed.trim() || offerCents(typed, listedPrice) !== null) return null;
  if (dollarsToCents(typed) === null) return "Offer a whole dollar amount.";
  return `Offer ${formatPrice(listedPrice)} or less. That's the listed price.`;
}
