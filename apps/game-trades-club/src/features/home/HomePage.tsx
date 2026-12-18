import { BggImportCard } from "./BggImportCard";
import { ClosingCta } from "./ClosingCta";
import { FreshListings } from "./FreshListings";
import { Hero } from "./Hero";
import { HowItWorks } from "./HowItWorks";
import { PickupShopsCard } from "./PickupShopsCard";

/** Renders the marketplace landing page. */
export function HomePage() {
  return (
    <div class="bg-paper text-ink">
      <Hero />
      <FreshListings />
      <HowItWorks />
      <section
        id="shops"
        class="mx-auto grid max-w-[1280px] scroll-mt-20 grid-cols-[repeat(auto-fit,minmax(min(100%,380px),1fr))] gap-7 px-4 py-16 sm:px-8 lg:py-24"
      >
        <BggImportCard />
        <PickupShopsCard />
      </section>
      <ClosingCta />
    </div>
  );
}
