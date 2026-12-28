import { useMe } from "@omnium/query";
import { Button, CARD } from "../../components/ui";
import { signInHref } from "../../lib/signIn";
import { useDocumentTitle } from "../../lib/useDocumentTitle";
import { ImportLink } from "./ImportLink";
import { SellForm } from "./SellForm";

/** Lists one game for sale. Signed-out visitors are asked to sign in and come back. */
export function AddListingPage() {
  useDocumentTitle("Sell a game");
  const { data: user, isPending } = useMe();

  return (
    <div class="mx-auto max-w-[1280px] px-4 pt-5 pb-12 sm:px-6 sm:pt-10 sm:pb-24 lg:px-8">
      <h1 class="font-display m-0 text-4xl leading-[1.05] font-extrabold sm:text-5xl">
        Sell a game
      </h1>
      <p class="mt-2 mb-[18px] text-base leading-normal text-ink-muted sm:mt-2.5 sm:mb-7 sm:text-[17px]">
        Free to list. You meet nearby, so there's nothing to ship.
      </p>
      {isPending ? (
        <>
          <p role="status" class="sr-only">
            Checking your sign-in…
          </p>
          <div aria-hidden="true" class="h-96 rounded-2xl bg-line motion-safe:animate-pulse" />
        </>
      ) : user ? (
        <>
          {/* Wide screens have a panel for this beside the form. */}
          <ImportLink class="mb-3 lg:hidden">Import your BGG For Trade list</ImportLink>
          <SellForm />
        </>
      ) : (
        <section class={`${CARD} max-w-[424px]`}>
          <h2 class="font-display m-0 text-2xl leading-[1.2] font-extrabold">
            Sign in to sell a game
          </h2>
          <p class="mt-2.5 mb-[18px] text-[15px] leading-[1.55]">
            We email you a code, so there's no password. You come straight back here.
          </p>
          <Button href={signInHref("/add-listing")} size="lg" shadow="flame" class="w-full">
            Sign in
          </Button>
        </section>
      )}
    </div>
  );
}
