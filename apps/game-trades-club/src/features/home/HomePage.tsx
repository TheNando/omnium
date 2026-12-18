import { Hero } from "./Hero";

/** Renders the marketplace landing page. */
export function HomePage() {
  return (
    <div class="min-h-screen bg-base-100 text-base-content">
      <Hero />

      {/* ── How it works ─────────────────────────────────────────── */}
      <section id="how" class="py-20 md:py-28 px-4 md:px-8">
        <div class="max-w-6xl mx-auto">
          <div class="flex items-end justify-between gap-6 flex-wrap mb-12">
            <div>
              <p class="text-xs uppercase tracking-[0.22em] text-primary/80 font-semibold">
                How it works
              </p>
              <h2 class="font-display text-4xl md:text-5xl font-medium mt-3 max-w-xl leading-tight">
                From your shelf to game night in three steps.
              </h2>
            </div>
            <p class="text-base-content/65 max-w-sm">
              Agree online, meet in person, and pass the game along to someone who'll play it.
            </p>
          </div>

          <ol class="grid md:grid-cols-3 gap-5 lg:gap-7">
            <Step
              n="01"
              title="List what's on your shelf"
              body="Snap a couple of photos, jot down condition and price, and your listing is live in under a minute."
              tone="primary"
            />
            <Step
              n="02"
              title="Meet a neighbor"
              body="Get a message from someone nearby who wants the game. Pick a time and a shop that works for both of you."
              tone="secondary"
            />
            <Step
              n="03"
              title="Hand it off at the shop"
              body="Meet at a verified local store, give the game a quick look together, and walk out with your trade."
              tone="accent"
            />
          </ol>
        </div>
      </section>

      {/* ── Why us ───────────────────────────────────────────────── */}
      <section class="px-4 md:px-8 pb-20 md:pb-28">
        <div class="max-w-6xl mx-auto rounded-3xl border border-base-300 bg-base-200 p-8 md:p-12">
          <p class="text-xs uppercase tracking-[0.22em] text-primary font-semibold">The Club way</p>
          <h3 class="font-display text-3xl md:text-4xl mt-2 leading-tight max-w-2xl">
            Games are better when you <span class="text-primary">share them in person</span>.
          </h3>
          <ul class="mt-8 grid sm:grid-cols-2 gap-x-10 gap-y-4">
            {[
              { k: "Real community", v: "Faces, not usernames" },
              { k: "Inspect before you buy", v: "See the box, count the pieces" },
              { k: "No shipping costs", v: "You meet up, so nothing gets mailed" },
              { k: "Quick hand-offs", v: "Pick a time that suits you both" },
            ].map((row) => (
              <li key={row.k} class="flex items-start gap-3">
                <span class="mt-1 inline-flex w-5 h-5 rounded-md bg-primary/15 text-primary items-center justify-center flex-none">
                  <svg
                    viewBox="0 0 24 24"
                    class="w-3.5 h-3.5 fill-none stroke-current"
                    stroke-width="3"
                  >
                    <path stroke-linecap="round" stroke-linejoin="round" d="m5 12 5 5L20 7" />
                  </svg>
                </span>
                <span>
                  <span class="font-medium">{row.k}.</span>{" "}
                  <span class="text-base-content/70">{row.v}</span>
                </span>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* ── Trust strip ──────────────────────────────────────────── */}
      <section class="px-4 md:px-8 pb-20 md:pb-28">
        <div class="max-w-6xl mx-auto flex flex-col md:flex-row items-start md:items-center gap-6 md:gap-10">
          <div class="flex-1">
            <p class="text-xs uppercase tracking-[0.22em] text-base-content/55 font-semibold">
              Pickups happen at
            </p>
            <p class="font-display text-2xl md:text-3xl mt-1 leading-tight">
              Verified local game stores in your city.
            </p>
          </div>
          <div class="flex flex-wrap gap-2 md:justify-end">
            {[
              "Friendly Local Game Store",
              "Café & Board Game Bar",
              "Hobby Shop",
              "Community Library",
            ].map((label) => (
              <span
                key={label}
                class="inline-flex items-center gap-2 px-3 py-2 rounded-full border border-base-300 bg-base-200/60 text-sm text-base-content/75"
              >
                <span class="w-1.5 h-1.5 rounded-full bg-secondary" />
                {label}
              </span>
            ))}
          </div>
        </div>
      </section>

      {/* ── Final CTA ────────────────────────────────────────────── */}
      <section class="px-4 md:px-8 pb-20 md:pb-28">
        <div class="relative max-w-6xl mx-auto rounded-3xl overflow-hidden bg-primary text-primary-content">
          <div class="relative z-10 px-8 py-14 md:px-14 md:py-20 grid md:grid-cols-[1.4fr_1fr] gap-8 items-center">
            <div>
              <h2 class="font-display text-4xl md:text-5xl font-medium leading-tight">
                Your shelf has stories left to tell.
              </h2>
              <p class="mt-4 text-primary-content/85 max-w-md">
                Hand a beloved game to someone who'll play it tonight. Join the Club — it takes a
                minute, and your first listing is on the house.
              </p>
            </div>
            <div class="flex flex-wrap gap-3 md:justify-end">
              <a
                href="/add-listing"
                class="btn btn-lg rounded-xl bg-base-100 text-primary border-none hover:bg-base-100/90"
              >
                List your first game
              </a>
              <a
                href="/browse"
                class="btn btn-lg btn-ghost rounded-xl border border-primary-content/30 text-primary-content hover:bg-primary-content/10"
              >
                Browse trades
              </a>
            </div>
          </div>
        </div>
      </section>

      {/* ── Footer ───────────────────────────────────────────────── */}
      <footer class="border-t border-base-300 bg-base-200/60">
        <div class="max-w-6xl mx-auto px-4 md:px-8 py-10 grid sm:grid-cols-2 gap-6 items-center">
          <div>
            <p class="font-display text-xl">
              Game Trades<span class="text-primary">.</span>Club
            </p>
            <p class="text-sm text-base-content/60 mt-1">
              A community for trading board games, the human way.
            </p>
          </div>
          <p class="text-sm text-base-content/55 sm:text-right">
            © {new Date().getFullYear()} Game Trades Club · Made for tabletop people.
          </p>
        </div>
      </footer>
    </div>
  );
}

type StepProps = {
  n: string;
  title: string;
  body: string;
  tone: "primary" | "secondary" | "accent";
};

function Step({ n, title, body, tone }: StepProps) {
  const styles = {
    primary: { card: "bg-base-200", num: "text-primary" },
    secondary: { card: "bg-secondary/15", num: "text-secondary-strong" },
    accent: { card: "bg-accent/20", num: "text-accent-strong" },
  }[tone];
  return (
    <li
      class={`group relative rounded-2xl border border-base-300 ${styles.card} p-6 md:p-7 hover:border-base-content/30 transition-colors`}
    >
      <div class="flex items-start justify-between gap-3">
        <span class={`font-display text-5xl md:text-6xl font-medium leading-none ${styles.num}`}>
          {n}
        </span>
        <span class="mt-2 h-px flex-1 bg-base-300 group-hover:bg-base-content/30 transition-colors" />
      </div>
      <h3 class="font-display text-2xl mt-5 leading-snug">{title}</h3>
      <p class="mt-3 text-base-content/75 leading-relaxed">{body}</p>
    </li>
  );
}
