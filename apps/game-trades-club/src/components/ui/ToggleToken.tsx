import type { ButtonHTMLAttributes, ComponentChildren } from "preact";
import { cx } from "./cx";

export type ToggleTokenProps = Omit<
  ButtonHTMLAttributes<HTMLButtonElement>,
  "class" | "className" | "type" | "aria-pressed"
> & {
  pressed: boolean;
  class?: string;
  children: ComponentChildren;
};

/** Round 44px toggle button (e.g. player counts); navy with sun text when pressed. */
export function ToggleToken({ pressed, class: className, children, ...rest }: ToggleTokenProps) {
  return (
    <button
      {...rest}
      type="button"
      aria-pressed={pressed}
      class={cx(
        "inline-flex h-11 min-w-11 cursor-pointer items-center justify-center rounded-full border-2 border-ink px-3 text-[15px] font-semibold transition-colors",
        "disabled:cursor-not-allowed disabled:opacity-50",
        pressed ? "bg-ink text-sun" : "bg-surface text-ink hover:bg-paper",
        className,
      )}
    >
      {children}
    </button>
  );
}
