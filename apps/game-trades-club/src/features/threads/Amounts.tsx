import { formatPrice } from "../../lib/format";

const plain = (cents: number) => (cents === 0 ? "free" : formatPrice(cents));

/** One amount replacing another inside a sentence. Screen readers hear "from $10 to $12". */
export function AmountChange({ from, to }: { from: number; to: number }) {
  return (
    <>
      <span class="sr-only">
        from {plain(from)} to {plain(to)}
      </span>
      <span aria-hidden="true">
        <del class="font-medium text-ink-muted">{plain(from)}</del> →{" "}
        <ins class="font-extrabold no-underline">{plain(to)}</ins>
      </span>
    </>
  );
}

type OfferAmountProps = {
  amount: number;
  /** Shown crossed out in front. Null when nothing was replaced. */
  previous: number | null;
  /** Short label behind it, e.g. "Changed". */
  tag?: string | null;
  class?: string;
};

/** An offer's amount in large type. Screen readers hear "Was $10, now $12." */
export function OfferAmount({ amount, previous, tag, class: className = "" }: OfferAmountProps) {
  const now = amount === 0 ? "Free" : formatPrice(amount);
  return (
    <p
      class={`font-display m-0 flex flex-wrap items-baseline gap-x-3.5 gap-y-1.5 text-5xl leading-none font-extrabold ${className}`}
    >
      {previous === null ? (
        <span>{now}</span>
      ) : (
        <>
          <span class="sr-only">
            Was {plain(previous)}, now {plain(amount)}.
          </span>
          <del aria-hidden="true" class="text-[28px] font-bold text-ink-muted decoration-[3px]">
            {plain(previous)}
          </del>
          <ins aria-hidden="true" class="no-underline">
            {now}
          </ins>
        </>
      )}
      {tag ? (
        <span class="rounded-full bg-ink px-3 py-1 font-sans text-[13px] leading-[1.2] font-bold tracking-normal text-sun">
          {tag}
        </span>
      ) : null}
    </p>
  );
}
