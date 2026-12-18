import type { ComponentChildren } from "preact";
import { cx } from "./cx";

export type EyebrowProps = {
  /** `flame` (flame-strong text) on paper/surface; `ink` on mint or sun. Defaults to `flame`. */
  tone?: "flame" | "ink";
  id?: string;
  class?: string;
  children: ComponentChildren;
};

/** Small uppercase label above a section heading. */
export function Eyebrow({ tone = "flame", id, class: className, children }: EyebrowProps) {
  return (
    <p
      id={id}
      class={cx(
        "text-sm font-bold tracking-[0.12em] uppercase",
        tone === "flame" ? "text-flame-strong" : "text-ink",
        className,
      )}
    >
      {children}
    </p>
  );
}
