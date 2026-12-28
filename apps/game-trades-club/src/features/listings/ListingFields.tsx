import {
  MAX_LISTING_DESCRIPTION_LENGTH,
  MAX_LISTING_PRICE_CENTS,
  type Shop,
} from "@omnium/schemas";
import { useId } from "preact/hooks";
import { fieldClass, hintClass, labelClass } from "../../components/ui";
import { dollarsToCents, formatShopOptionLabel } from "../../lib/format";

/** What's wrong with the typed price, or null when it can be saved. */
export function priceProblem(typed: string): string | null {
  const cents = dollarsToCents(typed);
  if (cents === null) return "Enter a whole dollar amount.";
  if (cents <= MAX_LISTING_PRICE_CENTS) return null;
  return `Enter $${(MAX_LISTING_PRICE_CENTS / 100).toLocaleString("en-US")} or less.`;
}

type ShopFieldProps = {
  label: string;
  hint?: string;
  shops: Pick<Shop, "$id" | "name" | "city" | "state">[];
  /** A shop's id, or "" for no preference. */
  value: string;
  onValue: (value: string) => void;
  disabled?: boolean;
};

export function ShopField({ label, hint, shops, value, onValue, disabled }: ShopFieldProps) {
  const id = useId();
  return (
    <>
      <label class={labelClass} for={`${id}-shop`}>
        {label}
      </label>
      <select
        id={`${id}-shop`}
        class={`${fieldClass} h-12`}
        value={value}
        disabled={disabled}
        aria-describedby={hint ? `${id}-hint` : undefined}
        onChange={(event) => onValue(event.currentTarget.value)}
      >
        <option value="">No preference</option>
        {shops.map((shop) => (
          <option key={shop.$id} value={shop.$id}>
            {formatShopOptionLabel(shop)}
          </option>
        ))}
      </select>
      {hint ? (
        <p id={`${id}-hint`} class={`${hintClass} mt-2 mb-0`}>
          {hint}
        </p>
      ) : null}
    </>
  );
}

type DescriptionFieldProps = {
  label: string;
  value: string;
  onValue: (value: string) => void;
  readOnly?: boolean;
};

export function DescriptionField({ label, value, onValue, readOnly }: DescriptionFieldProps) {
  const id = useId();
  return (
    <>
      <label class={labelClass} for={`${id}-description`}>
        {label}
      </label>
      <textarea
        id={`${id}-description`}
        class={`${fieldClass} resize-y py-3 leading-normal`}
        rows={5}
        maxLength={MAX_LISTING_DESCRIPTION_LENGTH}
        placeholder="What's in the box, wear, missing pieces, sleeves."
        value={value}
        readOnly={readOnly}
        aria-describedby={`${id}-count`}
        onInput={(event) => onValue(event.currentTarget.value)}
      />
      <p id={`${id}-count`} class={`${hintClass} mt-1.5 mb-0 text-right`}>
        {value.length.toLocaleString("en-US")} /{" "}
        {MAX_LISTING_DESCRIPTION_LENGTH.toLocaleString("en-US")}
      </p>
    </>
  );
}
