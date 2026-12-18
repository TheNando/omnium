import type { ComponentChildren } from "preact";
import { cx } from "./cx";

export type ChipVariant = "light" | "surface" | "mint";

const VARIANTS: Record<ChipVariant, string> = {
  light: "border-paper bg-transparent text-paper",
  surface: "border-ink bg-surface text-ink",
  mint: "border-ink bg-mint text-ink",
};

const LINK_HOVER: Record<ChipVariant, string> = {
  light: "transition-colors hover:bg-paper hover:text-ink",
  surface: "lift",
  mint: "lift",
};

/** Stretches a link chip's tap target to 44px tall (33px drawn); wrap rows need a 12px gap. */
const LINK_TAP_TARGET = "relative before:absolute before:inset-x-0 before:-inset-y-1.5";

export type ChipProps = {
  /** `light` sits on dark (ink) backgrounds. Defaults to `surface`. */
  variant?: ChipVariant;
  /** Renders a link when given. */
  href?: string;
  /** Leading icon, e.g. a 16px SVG with `aria-hidden`. */
  icon?: ComponentChildren;
  class?: string;
  children: ComponentChildren;
};

/** Orbit pill chip: a label, or a link when `href` is given. */
export function Chip({ variant = "surface", href, icon, class: className, children }: ChipProps) {
  const classes = cx(
    "inline-flex items-center gap-2 rounded-full border-2 px-3.5 py-1.5 text-sm leading-[1.2] font-semibold no-underline",
    VARIANTS[variant],
    href && LINK_HOVER[variant],
    href && LINK_TAP_TARGET,
    className,
  );
  return href ? (
    <a href={href} class={classes}>
      {icon}
      {children}
    </a>
  ) : (
    <span class={classes}>
      {icon}
      {children}
    </span>
  );
}

export type RemovableChipProps = {
  /** Filter label; the button is named "Remove filter {label}". */
  label: string;
  onRemove: () => void;
  class?: string;
};

/**
 * Mint filter chip; the whole chip is a button that removes the filter. It is drawn 36px tall
 * with a 44px tap target, so wrap rows need an 8px gap.
 */
export function RemovableChip({ label, onRemove, class: className }: RemovableChipProps) {
  return (
    <button
      type="button"
      onClick={onRemove}
      aria-label={`Remove filter ${label}`}
      class={cx(
        "relative before:absolute before:inset-x-0 before:-inset-y-1",
        "inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-full border-2 border-ink bg-mint pr-2.5 pl-3.5 text-sm font-semibold text-ink",
        "transition-colors hover:bg-surface",
        className,
      )}
    >
      {label}
      <svg
        viewBox="0 0 24 24"
        class="size-3.5"
        fill="none"
        stroke="currentColor"
        stroke-width="2.5"
        stroke-linecap="round"
        aria-hidden="true"
      >
        <path d="M18 6 6 18M6 6l12 12" />
      </svg>
    </button>
  );
}
