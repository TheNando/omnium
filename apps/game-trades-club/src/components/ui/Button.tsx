import type {
  AnchorAriaRoles,
  ButtonHTMLAttributes,
  ComponentChildren,
  PartialAnchorHTMLAttributes,
} from "preact";
import { cx } from "./cx";

export type ButtonVariant = "primary" | "secondary" | "ghost" | "accent" | "danger" | "outline";
export type ButtonSize = "sm" | "md" | "lg";
/** Color of the hard offset shadow, or `none`. */
export type ButtonShadow = "ink" | "flame" | "sea" | "sun" | "none";

type ButtonStyleProps = {
  /** Defaults to `primary`. */
  variant?: ButtonVariant;
  /** Defaults to `md`. */
  size?: ButtonSize;
  /** Hard offset shadow. Defaults to `ink` for `secondary`, `none` otherwise. */
  shadow?: ButtonShadow;
  class?: string;
};

const VARIANTS: Record<ButtonVariant, string> = {
  primary: "lift border-ink bg-ink text-surface",
  secondary: "lift border-ink bg-surface text-ink",
  ghost: "border-transparent text-ink decoration-2 underline-offset-4 hover:underline",
  accent: "lift border-ink bg-sun text-ink",
  danger: "lift border-ink bg-flame-strong text-surface",
  /** For ink backgrounds. */
  outline: "lift border-paper bg-transparent text-paper",
};

const SIZES: Record<ButtonSize, string> = {
  sm: "rounded-lg px-3 py-[7px] text-sm font-semibold",
  md: "rounded-[10px] px-[18px] py-[11px] text-[15px] font-semibold",
  lg: "rounded-xl px-[26px] py-4 text-[17px] font-bold",
};

const SHADOWS: Record<ButtonShadow, string> = {
  ink: "shadow-hard",
  flame: "shadow-hard shadow-flame",
  sea: "shadow-hard shadow-sea",
  sun: "shadow-hard shadow-sun",
  none: "",
};

/** Class string for an Orbit button, for elements that cannot use `<Button>`. */
export function buttonClass({
  variant = "primary",
  size = "md",
  shadow,
  class: className,
}: ButtonStyleProps = {}): string {
  return cx(
    "inline-flex cursor-pointer items-center justify-center gap-2 border-2 leading-[1.2] no-underline select-none",
    "disabled:pointer-events-none disabled:opacity-50",
    VARIANTS[variant],
    SIZES[size],
    SHADOWS[shadow ?? (variant === "secondary" ? "ink" : "none")],
    className,
  );
}

type Common = ButtonStyleProps & { children?: ComponentChildren };
type AnchorProps = Common &
  Omit<PartialAnchorHTMLAttributes<HTMLAnchorElement>, "class" | "className" | "role"> & {
    href: string;
    role?: Exclude<AnchorAriaRoles, { href?: never }>["role"];
  };
type NativeButtonProps = Common &
  Omit<ButtonHTMLAttributes<HTMLButtonElement>, "class" | "className"> & { href?: undefined };
export type ButtonProps = AnchorProps | NativeButtonProps;

/** Orbit button: an `<a>` when `href` is given, otherwise a `<button type="button">`. */
export function Button(props: ButtonProps) {
  if (props.href !== undefined) {
    const { variant, size, shadow, class: className, children, ...rest } = props;
    return (
      <a {...rest} class={buttonClass({ variant, size, shadow, class: className })}>
        {children}
      </a>
    );
  }
  const { variant, size, shadow, class: className, children, type = "button", ...rest } = props;
  return (
    <button {...rest} type={type} class={buttonClass({ variant, size, shadow, class: className })}>
      {children}
    </button>
  );
}
