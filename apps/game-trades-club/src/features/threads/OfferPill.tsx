import { cx } from "../../components/ui";

/** Where an offer stands, from `offerSummary`, at the end of a row. */
export function OfferPill({ pill }: { pill: { label: string; color: string } }) {
  return (
    <span
      class={cx(
        "ml-auto shrink-0 rounded-full border-2 border-ink px-2.5 py-0.5 text-[13px] leading-[1.2] font-bold text-ink",
        pill.color,
      )}
    >
      {pill.label}
    </span>
  );
}
