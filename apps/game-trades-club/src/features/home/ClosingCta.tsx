import { Button } from "../../components/ui";

/** Teal closing call to action: sell a game or browse. */
export function ClosingCta() {
  return (
    <section aria-labelledby="cta-heading" class="px-4 pb-20 sm:px-8 lg:pb-24">
      <div class="focus-ink mx-auto flex max-w-[1216px] flex-wrap items-center justify-between gap-8 rounded-3xl border-2 border-ink bg-sea px-6 py-10 text-ink shadow-hard-xl sm:px-14 sm:py-16">
        <div class="min-w-0 flex-[1_1_460px]">
          <h2
            id="cta-heading"
            class="font-display text-4xl leading-none font-extrabold sm:text-5xl lg:text-[56px]"
          >
            Clear a shelf.
            <br />
            Fill a game night.
          </h2>
          <p class="mt-[18px] max-w-[480px] text-lg leading-normal">
            Sign in with your email, list your first game, and someone across town gets to play it
            this weekend.
          </p>
        </div>
        <div class="flex flex-wrap gap-3">
          <Button href="/add-listing" variant="accent" size="lg" shadow="ink">
            Sell a game
          </Button>
          <Button href="/browse" variant="secondary" size="lg" shadow="ink">
            Browse games
          </Button>
        </div>
      </div>
    </section>
  );
}
