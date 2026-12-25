import type { ButtonHTMLAttributes } from "preact";
import { cx } from "./cx";

type Props = Omit<ButtonHTMLAttributes<HTMLButtonElement>, "class" | "className" | "type"> & {
  class?: string;
};

/** A button that looks like an underlined link, for the less common actions. */
export function LinkButton({ class: className, children, ...rest }: Props) {
  return (
    <button
      {...rest}
      type="button"
      class={cx(
        "inline-flex min-h-11 cursor-pointer items-center text-[15px] font-bold underline decoration-2 underline-offset-4",
        "disabled:pointer-events-none disabled:opacity-50",
        className,
      )}
    >
      {children}
    </button>
  );
}
