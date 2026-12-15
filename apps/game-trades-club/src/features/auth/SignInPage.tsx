import { useMe, useSendSignInCode, useSetDisplayName, useVerifySignInCode } from "@omnium/query";
import { displayNameSchema, type SignInCode } from "@omnium/schemas";
import { useEffect, useState } from "preact/hooks";
import { useLocation } from "preact-iso";
import { errorMessage } from "../../lib/format";
import { safeReturnTo } from "../../lib/signIn";

const RESEND_COOLDOWN_SECONDS = 30;

type Sent = SignInCode & { email: string };

/**
 * Email sign-in: send a one-time code, enter it, and pick a display name if the account has none.
 * Returns to `?returnTo=` once the member is signed in and named.
 */
export function SignInPage() {
  const { query, route } = useLocation();
  const returnTo = safeReturnTo(query["returnTo"]);
  const { data: me, isPending: loadingMe } = useMe();
  const [sent, setSent] = useState<Sent | null>(null);

  const done = !!me?.name;
  useEffect(() => {
    if (done) route(returnTo, true);
  }, [done, returnTo]);

  let step;
  if (loadingMe || done) {
    step = <p class="text-base-content/70">Checking your sign-in status...</p>;
  } else if (me) {
    step = <NameStep />;
  } else if (sent) {
    step = <CodeStep sent={sent} onResent={setSent} onChangeEmail={() => setSent(null)} />;
  } else {
    step = <EmailStep onSent={setSent} />;
  }

  return (
    <div class="min-h-[70vh] bg-base-100 text-base-content">
      <section class="relative overflow-hidden border-b border-base-300 bg-base-200 bg-paper">
        <div class="absolute inset-0 bg-dotgrid opacity-[0.25] pointer-events-none" />
        <div class="relative z-10 max-w-md mx-auto px-4 md:px-8 pt-14 pb-10">
          <p class="text-xs uppercase tracking-[0.22em] text-primary/80 font-semibold">Members</p>
          <h1 class="font-display text-4xl md:text-5xl font-medium mt-2 leading-tight">Sign in</h1>
          <p class="mt-3 text-base-content/70">
            We'll email you a one-time code. No password needed.
          </p>
        </div>
      </section>
      <section class="max-w-md mx-auto px-4 md:px-8 py-10">
        <div class="rounded-2xl border border-base-300 bg-base-100 shadow-sm p-6 md:p-8">
          {step}
        </div>
      </section>
    </div>
  );
}

function ErrorAlert({ error }: { error: string }) {
  return error ? (
    <div role="alert" class="alert alert-error rounded-xl">
      <span>{error}</span>
    </div>
  ) : null;
}

function EmailStep({ onSent }: { onSent: (sent: Sent) => void }) {
  const sendCode = useSendSignInCode();
  const [email, setEmail] = useState("");

  const submit = (event: Event) => {
    event.preventDefault();
    const address = email.trim();
    sendCode.mutate(address, { onSuccess: (code) => onSent({ ...code, email: address }) });
  };

  return (
    <form class="flex flex-col gap-5" onSubmit={submit}>
      <div class="flex flex-col gap-1.5">
        <label class="text-sm font-medium" for="sign-in-email">
          Email
        </label>
        <input
          id="sign-in-email"
          class="input input-bordered rounded-xl w-full"
          type="email"
          autoComplete="email"
          required
          autoFocus
          value={email}
          onInput={(event) => setEmail(event.currentTarget.value)}
        />
      </div>
      <ErrorAlert
        error={sendCode.isError ? errorMessage(sendCode.error, "Unable to send a code.") : ""}
      />
      <button type="submit" class="btn btn-primary rounded-xl" disabled={sendCode.isPending}>
        {sendCode.isPending ? "Sending..." : "Email me a code"}
      </button>
    </form>
  );
}

type CodeStepProps = {
  sent: Sent;
  onResent: (sent: Sent) => void;
  onChangeEmail: () => void;
};

function CodeStep({ sent, onResent, onChangeEmail }: CodeStepProps) {
  const verify = useVerifySignInCode();
  const resend = useSendSignInCode();
  const [code, setCode] = useState("");
  const [cooldown, setCooldown] = useState(RESEND_COOLDOWN_SECONDS);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setTimeout(() => setCooldown((seconds) => seconds - 1), 1000);
    return () => clearTimeout(timer);
  }, [cooldown]);

  const submit = (event: Event) => {
    event.preventDefault();
    verify.mutate({ userId: sent.userId, code });
  };

  const resendCode = () => {
    verify.reset();
    resend.mutate(sent.email, {
      onSuccess: (next) => {
        setCode("");
        setCooldown(RESEND_COOLDOWN_SECONDS);
        onResent({ ...next, email: sent.email });
      },
    });
  };

  const error = verify.isError
    ? errorMessage(verify.error, "Unable to sign in.")
    : resend.isError
      ? errorMessage(resend.error, "Unable to send a new code.")
      : "";

  return (
    <form class="flex flex-col gap-5" onSubmit={submit}>
      <p class="text-sm text-base-content/75">
        We sent a 6-digit code to <span class="font-semibold">{sent.email}</span>. It expires in 15
        minutes.
      </p>
      {sent.phrase ? (
        <p class="text-sm text-base-content/75">
          The email should show the security phrase{" "}
          <span class="font-semibold text-base-content">{sent.phrase}</span>. Only use the code if
          it does.
        </p>
      ) : null}
      <div class="flex flex-col gap-1.5">
        <label class="text-sm font-medium" for="sign-in-code">
          Code
        </label>
        <input
          id="sign-in-code"
          class="input input-bordered rounded-xl w-full font-mono tracking-[0.4em] text-lg"
          type="text"
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern="[0-9]{6}"
          maxLength={6}
          required
          autoFocus
          value={code}
          onInput={(event) => setCode(event.currentTarget.value.replace(/\D/g, ""))}
        />
      </div>
      <ErrorAlert error={error} />
      <button
        type="submit"
        class="btn btn-primary rounded-xl"
        disabled={verify.isPending || code.length !== 6}
      >
        {verify.isPending ? "Signing in..." : "Sign in"}
      </button>
      <div class="flex items-center justify-between text-sm">
        <button type="button" class="link link-hover" onClick={onChangeEmail}>
          Use a different email
        </button>
        <button
          type="button"
          class="link link-hover disabled:no-underline disabled:opacity-50"
          disabled={cooldown > 0 || resend.isPending}
          onClick={resendCode}
        >
          {resend.isPending
            ? "Sending..."
            : cooldown > 0
              ? `Resend code (${cooldown}s)`
              : "Resend code"}
        </button>
      </div>
    </form>
  );
}

function NameStep() {
  const setDisplayName = useSetDisplayName();
  const [name, setName] = useState("");
  const [invalid, setInvalid] = useState("");

  const submit = (event: Event) => {
    event.preventDefault();
    const parsed = displayNameSchema.safeParse(name);
    if (!parsed.success) {
      setInvalid(parsed.error.issues[0]?.message ?? "Enter a display name.");
      return;
    }
    setInvalid("");
    setDisplayName.mutate(parsed.data);
  };

  const error =
    invalid ||
    (setDisplayName.isError ? errorMessage(setDisplayName.error, "Unable to save your name.") : "");

  return (
    <form class="flex flex-col gap-5" onSubmit={submit}>
      <div>
        <h2 class="font-display text-2xl">Choose a display name</h2>
        <p class="mt-1 text-sm text-base-content/70">
          Other members see this on your listings and messages.
        </p>
      </div>
      <div class="flex flex-col gap-1.5">
        <label class="text-sm font-medium" for="sign-in-name">
          Display name
        </label>
        <input
          id="sign-in-name"
          class="input input-bordered rounded-xl w-full"
          type="text"
          autoComplete="nickname"
          maxLength={50}
          required
          autoFocus
          value={name}
          onInput={(event) => setName(event.currentTarget.value)}
        />
      </div>
      <ErrorAlert error={error} />
      <button type="submit" class="btn btn-primary rounded-xl" disabled={setDisplayName.isPending}>
        {setDisplayName.isPending ? "Saving..." : "Continue"}
      </button>
    </form>
  );
}
