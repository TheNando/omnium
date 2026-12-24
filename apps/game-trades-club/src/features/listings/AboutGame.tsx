import { useFilterOptions } from "@omnium/query";
import type { Listing, TaxonomyOption } from "@omnium/schemas";
import { formatPlayers, formatPlaytime, weightLabel } from "../../lib/gameStats";

type Props = {
  listing: Pick<
    Listing,
    | "gameId"
    | "minPlayers"
    | "maxPlayers"
    | "minPlaytime"
    | "maxPlaytime"
    | "weight"
    | "rating"
    | "categoryIds"
    | "mechanicIds"
  >;
};

type Stat = { label: string; value: string; detail?: string };

/** BGG stats, categories and mechanics of the listed game. Unknown values are left out. */
export function AboutGame({ listing }: Props) {
  const { data: options } = useFilterOptions();

  const stats: Stat[] = [];
  const players = formatPlayers(listing.minPlayers, listing.maxPlayers);
  if (players) stats.push({ label: "Players", value: players });
  const playtime = formatPlaytime(listing.minPlaytime, listing.maxPlaytime);
  if (playtime) stats.push({ label: "Playtime", value: playtime });
  const weight = weightLabel(listing.weight);
  if (weight) {
    const detail = listing.weight! > 0 ? `${listing.weight!.toFixed(2)} of 5` : undefined;
    stats.push({ label: "Complexity", value: weight, detail });
  }
  if (listing.rating) stats.push({ label: "BGG rating", value: listing.rating.toFixed(1) });

  return (
    <section class="rounded-2xl border-2 border-ink bg-surface p-6 shadow-hard">
      <h2 class="font-display m-0 text-2xl font-extrabold">About the game</h2>
      {stats.length > 0 ? (
        <dl class="mt-3 mb-0 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          {stats.map((stat) => (
            <div key={stat.label} class="rounded-xl border-2 border-ink bg-paper px-3.5 py-3">
              <dt class="text-xs font-bold tracking-[0.08em] text-ink-muted uppercase">
                {stat.label}
              </dt>
              <dd class="font-display m-0 mt-1.5 text-2xl leading-tight font-extrabold">
                {stat.value}
              </dd>
              {stat.detail ? <dd class="m-0 text-[13px] text-ink-muted">{stat.detail}</dd> : null}
            </div>
          ))}
        </dl>
      ) : null}
      <Tags
        title="Categories"
        param="category"
        ids={listing.categoryIds}
        options={options?.categories}
      />
      <Tags
        title="Mechanics"
        param="mechanic"
        ids={listing.mechanicIds}
        options={options?.mechanics}
      />
      <p class="mt-3.5 mb-0">
        <a
          href={`https://boardgamegeek.com/boardgame/${listing.gameId}`}
          target="_blank"
          rel="noreferrer"
          class="inline-flex min-h-11 items-center text-[15px] font-bold underline decoration-2 underline-offset-4"
        >
          View on BoardGameGeek
        </a>
      </p>
    </section>
  );
}

type TagsProps = {
  title: string;
  /** Browse URL parameter. */
  param: "category" | "mechanic";
  ids: number[];
  options: TaxonomyOption[] | undefined;
};

/** Chips linking to Browse, filtered by that tag. Ids without a known name are skipped. */
function Tags({ title, param, ids, options = [] }: TagsProps) {
  const tags = options.filter((option) => ids.includes(option.id));
  if (tags.length === 0) return null;
  return (
    <>
      <h3 class="mt-5 mb-2 text-[13px] font-bold tracking-[0.1em] text-ink-muted uppercase">
        {title}
      </h3>
      <ul class="m-0 flex list-none flex-wrap gap-2 p-0">
        {tags.map((tag) => (
          <li key={tag.id}>
            <a
              href={`/browse?${param}=${tag.id}`}
              class="inline-flex min-h-11 items-center rounded-full border-2 border-ink bg-surface px-3.5 text-sm font-semibold no-underline hover:bg-sun"
            >
              {tag.name}
            </a>
          </li>
        ))}
      </ul>
    </>
  );
}
