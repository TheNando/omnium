import { Eyebrow } from "../../components/ui";

const STEPS = [
  {
    title: "List it, or import it",
    body: "Add a photo, the condition and your price. Already on BoardGameGeek? Pull in your whole For Trade list at once.",
  },
  {
    title: "Chat and agree",
    body: "Players message you in the app. Settle on a price or a swap, then pick a time that suits you both.",
  },
  {
    title: "Hand off at the shop",
    body: "Meet at a pickup shop, count the pieces together and walk out with your game. Nothing gets shipped.",
  },
] as const;

/** Mint "How it works" band; the header's "How it works" link targets `#how`. */
export function HowItWorks() {
  return (
    <section
      id="how"
      aria-labelledby="how-heading"
      class="scroll-mt-20 border-y-2 border-ink bg-mint text-ink"
    >
      <div class="mx-auto max-w-[1280px] px-4 py-16 sm:px-8 lg:py-24">
        <Eyebrow tone="ink" class="mb-2">
          How it works
        </Eyebrow>
        <h2
          id="how-heading"
          class="font-display max-w-[720px] text-4xl leading-[1.02] font-extrabold sm:text-5xl lg:text-[52px]"
        >
          From your shelf to their table in three moves.
        </h2>
        <ol class="mt-14 grid grid-cols-[repeat(auto-fit,minmax(min(100%,260px),1fr))] gap-10">
          {STEPS.map((step, index) => (
            <li key={step.title} class="flex flex-col gap-3.5">
              <span
                aria-hidden="true"
                class="font-display grid size-16 place-items-center rounded-full bg-ink text-[30px] font-extrabold text-sun shadow-hard shadow-flame"
              >
                {index + 1}
              </span>
              <h3 class="font-display mt-2 text-[26px] font-bold">{step.title}</h3>
              <p class="text-[17px] leading-[1.55]">{step.body}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
