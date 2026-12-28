import type { Ref } from "preact";
import { fieldClass } from "./ui";

type Props = {
  id: string;
  /** The dollar amount as typed. */
  value: string;
  onValue: (value: string) => void;
  invalid: boolean;
  /** Id of the hint or error below it. */
  describedBy: string;
  readOnly?: boolean;
  /** Start here when a dialog opens. */
  autofocus?: boolean;
  inputRef?: Ref<HTMLInputElement>;
};

/** Text input for whole dollars, with a "$" in front. */
export function MoneyInput({
  id,
  value,
  onValue,
  invalid,
  describedBy,
  readOnly = false,
  autofocus = false,
  inputRef,
}: Props) {
  return (
    <div class="flex">
      <span
        aria-hidden="true"
        class="grid size-12 shrink-0 place-items-center rounded-l-[10px] border-2 border-r-0 border-ink bg-line font-bold"
      >
        $
      </span>
      <input
        ref={inputRef}
        id={id}
        class={`${fieldClass} h-12 scroll-mt-32 rounded-l-none text-xl font-bold`}
        inputMode="numeric"
        autocomplete="off"
        value={value}
        readOnly={readOnly}
        data-autofocus={autofocus || undefined}
        aria-invalid={invalid}
        aria-describedby={describedBy}
        onInput={(event) => onValue(event.currentTarget.value)}
      />
    </div>
  );
}
