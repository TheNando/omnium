import { GtcActionError, useSetBggUsername } from "@omnium/query";
import { bggUsernameSchema } from "@omnium/schemas";
import type { RefObject } from "preact";
import { useEffect, useId, useRef, useState } from "preact/hooks";
import {
  Button,
  CARD,
  cx,
  errorClass,
  fieldClass,
  hintClass,
  labelClass,
} from "../../components/ui";

type Props = {
  /** The username that is linked now, when it's being changed. */
  linked: string | null;
  /**
   * Whether they pressed something, so focus has to follow what replaces it. True takes focus to
   * the field when the form opens, and pressing the button sets it.
   */
  acted: RefObject<boolean>;
  /** Why to link an account. */
  intro?: string;
  /** Level of the title. */
  heading?: "h2" | "h3";
  onLinked: () => void;
  onCancel: () => void;
};

/** Links a BoardGameGeek account by its username. BGG is asked whether it exists. */
export function LinkAccountForm({
  linked,
  acted,
  intro = "We read the games you marked For Trade.",
  heading: Heading = "h2",
  onLinked,
  onCancel,
}: Props) {
  const id = useId();
  const save = useSetBggUsername();
  const [username, setUsername] = useState(linked ?? "");
  const [error, setError] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  const busy = save.isPending;

  // Only when a button opened this, not when the page did.
  useEffect(() => {
    if (acted.current) inputRef.current?.focus();
  }, []);
  // The field loses focus while it's disabled.
  useEffect(() => {
    if (error && !busy) inputRef.current?.focus();
  }, [error, busy]);

  const submit = async (event: Event) => {
    event.preventDefault();
    if (busy) return;
    const parsed = bggUsernameSchema.safeParse(username);
    if (!parsed.success) {
      setError(parsed.error.issues[0]!.message);
      inputRef.current?.focus();
      return;
    }
    setError("");
    acted.current = true;
    try {
      await save.mutateAsync(parsed.data);
      onLinked();
    } catch (cause) {
      setError(linkProblem(cause, parsed.data));
    }
  };

  return (
    <form
      class={cx(CARD, "max-w-[520px]")}
      aria-labelledby={`${id}-title`}
      noValidate
      onSubmit={submit}
    >
      <Heading id={`${id}-title`} class="font-display m-0 text-2xl leading-[1.2] font-extrabold">
        {linked === null ? "Link your BoardGameGeek account" : "Change your BoardGameGeek account"}
      </Heading>
      <p class="mt-2.5 mb-4 text-[15px] leading-[1.55]">{intro} We never need your BGG password.</p>
      <label class={labelClass} for={`${id}-username`}>
        BGG username
      </label>
      <input
        ref={inputRef}
        id={`${id}-username`}
        class={`${fieldClass} h-12 disabled:opacity-60`}
        type="text"
        autocomplete="off"
        autocapitalize="none"
        spellcheck={false}
        maxLength={50}
        value={username}
        disabled={busy}
        aria-invalid={error !== ""}
        aria-describedby={`${id}-hint`}
        onInput={(event) => {
          setUsername(event.currentTarget.value);
          setError("");
        }}
      />
      <p
        id={`${id}-hint`}
        role="status"
        class={cx(error ? errorClass : hintClass, "mt-2 mb-0 break-words")}
      >
        {error ||
          (busy ? "This can take a few seconds." : "Your collection on BGG has to be public.")}
      </p>
      <div class="mt-[18px] flex flex-wrap gap-3 *:flex-auto">
        <Button type="submit" size="lg" shadow="flame" disabled={busy}>
          {busy ? "Checking BGG…" : "Link account"}
        </Button>
        {linked === null ? null : (
          <Button size="lg" variant="secondary" shadow="none" disabled={busy} onClick={onCancel}>
            Cancel
          </Button>
        )}
      </div>
    </form>
  );
}

function linkProblem(cause: unknown, username: string): string {
  if (!(cause instanceof GtcActionError)) return "The account wasn't linked. Try again.";
  if (cause.kind === "not_found") return `BoardGameGeek has no user named “${username}”.`;
  return cause.message;
}
