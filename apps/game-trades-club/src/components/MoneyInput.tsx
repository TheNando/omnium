import type { Ref } from "preact";
import { cx, fieldClass } from "./ui";

type Props = {
  id: string;
  /** The dollar amount as typed. */
  value: string;
  onValue: (value: string) => void;
  invalid: boolean;
  /** Id of the hint or error below it. */
  describedBy?: string;
  /** Its name, when there is no visible label. */
  label?: string;
  placeholder?: string;
  /** For rows with many fields. */
  small?: boolean;
  disabled?: boolean;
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
  label,
  placeholder,
  small = false,
  disabled = false,
  readOnly = false,
  autofocus = false,
  inputRef,
}: Props) {
  return (
    <div class="flex min-w-0 flex-1">
      <span
        aria-hidden="true"
        class={cx(
          "grid h-12 shrink-0 place-items-center rounded-l-[10px] border-2 border-r-0 border-ink bg-line font-bold",
          small ? "w-9" : "w-12",
        )}
      >
        $
      </span>
      <input
        ref={inputRef}
        id={id}
        class={cx(
          fieldClass,
          "h-12 min-w-0 scroll-my-32 rounded-l-none font-bold disabled:bg-line",
          small ? "px-2" : "text-xl",
        )}
        aria-label={label}
        placeholder={placeholder}
        disabled={disabled}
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
