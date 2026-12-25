import type { ComponentChildren } from "preact";
import { cx } from "./cx";

/** The standard box: ink outline and hard shadow. */
export const CARD = "rounded-2xl border-2 border-ink bg-surface p-6 shadow-hard";

const TONES = {
  /** Something for the reader to notice or answer. */
  turn: "bg-sun text-ink",
  wait: "bg-line text-ink",
  good: "bg-mint text-ink",
  shut: "bg-ink text-sun",
};
export type StripTone = keyof typeof TONES;

/** Colored band across the top of a `CARD`. */
export function Strip({ tone, children }: { tone: StripTone; children: ComponentChildren }) {
  return (
    <p
      role="status"
      class={cx(
        "-mx-6 -mt-6 mb-5 rounded-t-[14px] border-b-2 border-ink px-6 py-3 text-[15px] leading-snug font-bold",
        TONES[tone],
      )}
    >
      {children}
    </p>
  );
}
