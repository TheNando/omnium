import { Button, CARD } from "../../components/ui";
import { signInHref } from "../../lib/signIn";

/** Asks a signed-out visitor to sign in, and brings them back to `returnTo`. */
export function SignInCard({ title, returnTo }: { title: string; returnTo: string }) {
  return (
    <section class={`${CARD} max-w-[424px]`}>
      <h2 class="font-display m-0 text-2xl leading-[1.2] font-extrabold">{title}</h2>
      <p class="mt-2.5 mb-[18px] text-[15px] leading-[1.55]">
        We email you a code, so there's no password. You come straight back here.
      </p>
      <Button href={signInHref(returnTo)} size="lg" shadow="flame" class="w-full">
        Sign in
      </Button>
    </section>
  );
}
