import type { ComponentChildren } from "preact";
import { useId } from "preact/hooks";

type Props = { title: string; class?: string; children: ComponentChildren };

/** The content of a private tab, under its title and a note that nobody else sees it. */
export function PrivateSection({ title, class: className, children }: Props) {
  const headingId = useId();
  return (
    <section aria-labelledby={headingId} class={className}>
      <div class="mb-[22px] flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <h2
          id={headingId}
          class="font-display m-0 text-[27px] leading-[1.1] font-extrabold sm:text-[32px]"
        >
          {title}
        </h2>
        <p class="m-0 inline-flex items-center gap-[7px] text-[15px] font-semibold text-ink-muted">
          <LockIcon />
          Only you can see this
        </p>
      </div>
      {children}
    </section>
  );
}

const LockIcon = () => (
  <svg
    viewBox="0 0 24 24"
    class="size-[17px] shrink-0"
    fill="none"
    stroke="currentColor"
    stroke-width="2.2"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
  >
    <rect x="4" y="11" width="16" height="10" rx="2" />
    <path d="M8 11V7a4 4 0 0 1 8 0v4" />
  </svg>
);
