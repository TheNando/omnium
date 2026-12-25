import type { ComponentChildren } from "preact";
import { useEffect, useId, useRef } from "preact/hooks";

type Props = {
  title: string;
  /** Called for Escape too. Unmount the dialog in response; the opener gets focus back from you. */
  onClose: () => void;
  /** Ignores Escape, e.g. while something is being sent. */
  busy?: boolean;
  children: ComponentChildren;
};

/**
 * Modal dialog, open for as long as it is mounted. The browser keeps focus inside. Focus starts on
 * the element marked `data-autofocus`, or else on the title.
 */
export function Dialog({ title, onClose, busy = false, children }: Props) {
  const id = useId();
  const ref = useRef<HTMLDialogElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);

  // A new title means new content, so read it out from the top.
  useEffect(() => {
    const first = ref.current?.querySelector<HTMLElement>("[data-autofocus]");
    (first ?? titleRef.current)?.focus();
  }, [title]);

  return (
    <dialog
      ref={ref}
      aria-labelledby={id}
      class="m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-[480px] overflow-y-auto rounded-2xl border-2 border-ink bg-surface p-6 text-ink shadow-hard backdrop:bg-ink/55"
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) onClose();
      }}
    >
      <h2
        ref={titleRef}
        id={id}
        tabIndex={-1}
        class="font-display m-0 text-2xl leading-[1.2] font-extrabold break-words outline-none"
      >
        {title}
      </h2>
      {children}
    </dialog>
  );
}
