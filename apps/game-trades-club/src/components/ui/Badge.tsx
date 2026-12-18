import type { ComponentChildren } from "preact";
import { cx } from "./cx";

export type BadgeProps = {
  /** Leading icon, e.g. a 13px SVG with `aria-hidden`. */
  icon?: ComponentChildren;
  /** Tooltip, e.g. "BoardGameGeek rating". */
  title?: string;
  class?: string;
  children: ComponentChildren;
};

/** Small surface pill with an ink outline, for condition and rating labels. */
export function Badge({ icon, title, class: className, children }: BadgeProps) {
  return (
    <span
      title={title}
      class={cx(
        "inline-flex items-center gap-1 rounded-full border-2 border-ink bg-surface px-2.5 py-[3px] text-xs leading-[1.2] font-bold text-ink",
        className,
      )}
    >
      {icon}
      {children}
    </span>
  );
}
