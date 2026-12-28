import type { ComponentChildren, RefObject } from "preact";
import { useEffect, useRef } from "preact/hooks";
import { CARD, cx } from "../../components/ui";

type Props = {
  title: string;
  text?: string;
  /** Whether this replaces something they pressed, and so should get focus. */
  acted: RefObject<boolean>;
  /** Buttons. */
  children?: ComponentChildren;
};

/** Where the import stands, when there is no list to show. Give each state its own `key`. */
export function StateCard({ title, text, acted, children }: Props) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (acted.current) headingRef.current?.focus();
  }, [acted]);
  return (
    <section class={cx(CARD, "max-w-[520px]")}>
      <h2
        ref={headingRef}
        tabIndex={-1}
        class="font-display m-0 text-2xl leading-[1.2] font-extrabold outline-none"
      >
        {title}
      </h2>
      {text ? <p class="mt-2.5 mb-0 text-[15px] leading-[1.55] break-words">{text}</p> : null}
      {children ? <div class="mt-[18px] flex flex-wrap gap-3 *:flex-auto">{children}</div> : null}
    </section>
  );
}

/** A `StateCard` for waiting. */
export function LoadingCard(props: Omit<Props, "children">) {
  return (
    <div role="status">
      <StateCard {...props} />
      <div aria-hidden="true" class="mt-4 flex max-w-[520px] flex-col gap-2">
        <div class="h-[52px] rounded-xl bg-line motion-safe:animate-pulse" />
        <div class="h-[52px] rounded-xl bg-line motion-safe:animate-pulse" />
      </div>
    </div>
  );
}
