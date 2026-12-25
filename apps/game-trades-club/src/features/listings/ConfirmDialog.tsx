import { GtcActionError, useGtcAction } from "@omnium/query";
import type { GtcAction } from "@omnium/schemas";
import { Button, Dialog, errorClass } from "../../components/ui";

export type Confirmation = {
  title: string;
  text: string;
  confirm: string;
  cancel: string;
  action: GtcAction;
};

type Props = Confirmation & {
  /** The listing or its deal changed since this opened, so the question no longer fits. */
  outdated: boolean;
  /** `done` when the action went through. */
  onClose: (done: boolean) => void;
};

/** Asks before one action on a listing, and runs it. */
export function ConfirmDialog({ title, text, confirm, cancel, action, outdated, onClose }: Props) {
  const send = useGtcAction();
  const busy = send.isPending || send.isSuccess;

  // Our own change can arrive before the reply to it does, so that one doesn't count.
  if (outdated && !busy) {
    return (
      <Dialog title="This listing changed" onClose={() => onClose(false)}>
        <p class="mt-2.5 mb-0 text-[15px] leading-normal">
          It was updated while you were deciding, so nothing was done. Check it and try again.
        </p>
        <div class="mt-[18px] flex justify-end">
          <Button size="lg" shadow="flame" onClick={() => onClose(false)}>
            Close
          </Button>
        </div>
      </Dialog>
    );
  }

  return (
    <Dialog title={title} busy={send.isPending} onClose={() => onClose(false)}>
      <p class="mt-2.5 mb-0 text-[15px] leading-normal">{text}</p>
      {send.error ? (
        <p role="alert" class={`${errorClass} mt-3.5 mb-0`}>
          {send.error instanceof GtcActionError
            ? send.error.message
            : "That didn't go through. Try again."}
        </p>
      ) : null}
      <div class="mt-[18px] flex flex-wrap justify-end gap-3">
        <Button
          variant="secondary"
          size="lg"
          shadow="none"
          disabled={busy}
          onClick={() => onClose(false)}
        >
          {cancel}
        </Button>
        <Button
          size="lg"
          shadow="flame"
          disabled={busy}
          onClick={() => send.mutate(action, { onSuccess: () => onClose(true) })}
        >
          {busy ? "Saving…" : confirm}
        </Button>
      </div>
    </Dialog>
  );
}
