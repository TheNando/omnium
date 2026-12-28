import { CONDITION_OPTIONS, type ListingCondition } from "@omnium/schemas";
import { useId, useState } from "preact/hooks";
import { MoneyInput } from "../../components/MoneyInput";
import { Button, cx, errorClass, fieldClass, hintClass, labelClass } from "../../components/ui";
import { priceProblem } from "../listings/ListingFields";
import type { Row } from "./rows";

type Props = {
  /** What to set on every selected game. Fields left empty aren't in it. */
  onFill: (change: Partial<Row>) => void;
  /** No games are selected. */
  disabled: boolean;
  /** In a dialog: stacked, with a way out. */
  onCancel?: () => void;
};

/** One condition and price for all the selected games. */
export function FillIn({ onFill, disabled, onCancel }: Props) {
  const id = useId();
  const [condition, setCondition] = useState<ListingCondition | "">("");
  const [price, setPrice] = useState("");
  const problem = price.trim() ? priceProblem(price) : null;
  const stacked = onCancel !== undefined;

  const fill = () => {
    if (problem) {
      document.getElementById(`${id}-price`)?.focus();
      return;
    }
    onFill({
      ...(condition ? { condition } : {}),
      ...(price.trim() ? { price: price.trim(), free: false } : {}),
    });
  };

  return (
    <div class={cx("flex gap-4", stacked ? "mt-4 flex-col" : "flex-wrap items-start")}>
      <div class={cx(!stacked && "flex-[1_1_150px]")}>
        <label class={labelClass} for={`${id}-condition`}>
          Condition
        </label>
        <select
          id={`${id}-condition`}
          class={`${fieldClass} h-12`}
          value={condition}
          onChange={(event) => setCondition(event.currentTarget.value as ListingCondition | "")}
        >
          <option value="">Leave as is</option>
          {CONDITION_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      </div>
      <div class={cx(!stacked && "flex-[1_1_130px]")}>
        <label class={labelClass} for={`${id}-price`}>
          Price
        </label>
        <MoneyInput
          id={`${id}-price`}
          value={price}
          onValue={setPrice}
          invalid={problem !== null}
          describedBy={`${id}-hint`}
        />
        <p
          id={`${id}-hint`}
          class={cx(
            problem ? errorClass : hintClass,
            "mt-2 mb-0",
            !stacked && !problem && "sr-only",
          )}
        >
          {problem ?? "Leave it empty to keep the prices you have."}
        </p>
      </div>
      <div class={stacked ? "mt-1 flex gap-3 *:flex-1" : "pt-[27px]"}>
        {onCancel ? (
          <Button variant="secondary" shadow="none" onClick={onCancel}>
            Cancel
          </Button>
        ) : null}
        <Button
          variant={stacked ? "primary" : "secondary"}
          shadow="none"
          class="min-h-12"
          disabled={disabled}
          onClick={fill}
        >
          Fill in
        </Button>
      </div>
    </div>
  );
}
