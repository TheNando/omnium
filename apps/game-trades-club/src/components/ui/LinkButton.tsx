import type { ButtonHTMLAttributes, Ref } from "preact";
import { cx } from "./cx";

type Props = Omit<ButtonHTMLAttributes<HTMLButtonElement>, "class" | "className" | "type"> & {
  class?: string;
  buttonRef?: Ref<HTMLButtonElement>;
};

/** A button that looks like an underlined link, for the less common actions. */
export function LinkButton({ class: className, buttonRef, children, ...rest }: Props) {
  return (
    <button
      {...rest}
      ref={buttonRef}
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
