import type { ComponentChildren } from "preact";
import { LinkButton } from "../../components/ui";

type LoadFailedProps = { text: string; onRetry: () => void };

/** In place of a part of the profile that didn't load. */
export function LoadFailed({ text, onRetry }: LoadFailedProps) {
  return (
    <div
      role="alert"
      class="max-w-[520px] rounded-xl border-2 border-flame-strong bg-white px-4 py-3 text-[15px] font-semibold text-flame-strong"
    >
      <p class="m-0">{text}</p>
      <LinkButton onClick={onRetry}>Try again</LinkButton>
    </div>
  );
}

type NothingYetProps = {
  title: string;
  text?: string;
  /** Buttons that lead somewhere useful. */
  children: ComponentChildren;
};

/** In place of a list with nothing in it. */
export function NothingYet({ title, text, children }: NothingYetProps) {
  return (
    <div class="max-w-[520px] rounded-2xl border-2 border-dashed border-ink px-6 py-7">
      <h3 class="font-display m-0 text-[22px] leading-[1.2] font-extrabold">{title}</h3>
      {text ? <p class="mt-2.5 mb-0 text-[15px] leading-[1.55]">{text}</p> : null}
      <div class="mt-[18px] flex flex-wrap gap-3">{children}</div>
    </div>
  );
}
