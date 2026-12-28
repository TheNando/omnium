import type { Ref } from "preact";
import { useId } from "preact/hooks";
import { cx } from "./ui";

type Props<T extends string> = {
  options: readonly { value: T; label: string }[];
  /** Null while nothing is chosen. */
  value: T | null;
  onValue: (value: T) => void;
  disabled?: boolean;
  /** The first choice, for moving focus here. */
  firstRef?: Ref<HTMLInputElement>;
};

/** Pick-one choices as round tokens. Put them in a `<fieldset>` with a `<legend>`. */
export function RadioTokens<T extends string>({
  options,
  value,
  onValue,
  disabled = false,
  firstRef,
}: Props<T>) {
  const name = useId();
  return (
    <div class="flex flex-wrap gap-2">
      {options.map((option, index) => {
        const checked = value === option.value;
        return (
          <label
            key={option.value}
            class={cx(
              "inline-flex h-11 items-center gap-2 rounded-full border-2 border-ink px-3.5 text-[15px] font-semibold transition-colors",
              checked ? "bg-ink text-sun" : "bg-surface text-ink",
              disabled ? "cursor-not-allowed" : "cursor-pointer",
              disabled && !checked && "opacity-50",
              !disabled && !checked && "hover:bg-paper",
            )}
          >
            <input
              ref={index === 0 ? firstRef : undefined}
              type="radio"
              name={name}
              class="m-0 size-4 scroll-mt-40 accent-flame"
              value={option.value}
              checked={checked}
              disabled={disabled}
              onChange={() => onValue(option.value)}
            />
            {option.label}
          </label>
        );
      })}
    </div>
  );
}
