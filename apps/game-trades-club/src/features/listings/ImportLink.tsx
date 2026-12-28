import type { ComponentChildren } from "preact";
import { cx } from "../../components/ui";

/** Link to listing a whole BoardGameGeek For Trade list at once. */
export function ImportLink({
  class: className,
  children,
}: {
  class?: string;
  children: ComponentChildren;
}) {
  return (
    <a
      href="/import/bgg"
      class={cx(
        "inline-flex min-h-11 items-center gap-1.5 text-[15px] font-bold underline decoration-2 underline-offset-4",
        className,
      )}
    >
      {children}
      <svg
        viewBox="0 0 24 24"
        class="size-[18px] fill-none stroke-current"
        stroke-width="2"
        stroke-linecap="round"
        stroke-linejoin="round"
        aria-hidden="true"
      >
        <path d="M5 12h14M13 6l6 6-6 6" />
      </svg>
    </a>
  );
}
