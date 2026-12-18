import {
  CONDITION_OPTIONS,
  type ListingCondition,
  type ListingFilters,
  type TaxonomyOption,
} from "@omnium/schemas";

/** Represents the catalog filter values persisted in the URL. */
export type GamesFilterState = {
  query: string;
  conditions: ListingCondition[];
  priceMin: string;
  priceMax: string;
  yearMin: string;
  yearMax: string;
  players: string;
  playtime: string;
  categoryIds: number[];
  mechanicIds: number[];
  weightMin: string;
  weightMax: string;
  minRating: string;
  ratingType: "average" | "adjusted";
};

function cents(value: string): number | undefined {
  const parsed = num(value);
  return parsed === undefined ? undefined : Math.round(parsed * 100);
}

function int(value: string): number | undefined {
  const parsed = num(value);
  return parsed !== undefined && Number.isInteger(parsed) ? parsed : undefined;
}

function num(value: string): number | undefined {
  if (value.trim() === "") return undefined;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}

function parseIntList(values: string[]): number[] {
  const flattened = values
    .flatMap((value) => value.split(","))
    .map((value) => value.trim())
    .filter(Boolean);
  const parsed: number[] = [];
  for (const value of flattened) {
    const num = Number(value);
    if (Number.isInteger(num)) parsed.push(num);
  }
  return parsed;
}

function parseNumberInput(value: string | null): string {
  if (value === null) return "";
  const trimmed = value.trim();
  if (trimmed === "") return "";
  const num = Number(trimmed);
  return Number.isFinite(num) ? String(num) : "";
}

/** Creates the default catalog filter state. */
export function emptyGamesFilters(): GamesFilterState {
  return {
    query: "",
    conditions: [],
    priceMin: "",
    priceMax: "",
    yearMin: "",
    yearMax: "",
    players: "",
    playtime: "",
    categoryIds: [],
    mechanicIds: [],
    weightMin: "",
    weightMax: "",
    minRating: "",
    ratingType: "average",
  };
}

/** Serializes catalog filters into URL search parameters. */
export function gamesFiltersToSearch(state: GamesFilterState): URLSearchParams {
  const params = new URLSearchParams();
  const query = state.query.trim();
  if (query !== "") params.set("q", query);
  for (const condition of state.conditions) params.append("condition", condition);
  if (state.priceMin !== "") params.set("price_min", state.priceMin);
  if (state.priceMax !== "") params.set("price_max", state.priceMax);
  if (state.yearMin !== "") params.set("year_min", state.yearMin);
  if (state.yearMax !== "") params.set("year_max", state.yearMax);
  if (state.players !== "") params.set("players", state.players);
  if (state.playtime !== "") params.set("playtime", state.playtime);
  for (const id of state.categoryIds) params.append("category", String(id));
  for (const id of state.mechanicIds) params.append("mechanic", String(id));
  if (state.weightMin !== "") params.set("weight_min", state.weightMin);
  if (state.weightMax !== "") params.set("weight_max", state.weightMax);
  if (state.minRating !== "") {
    params.set("min_rating", state.minRating);
    params.set("rating_type", state.ratingType);
  }
  return params;
}

/** Reports whether a filter state has no active filters. */
export function isEmptyGamesFilters(state: GamesFilterState): boolean {
  return (
    state.query.trim() === "" &&
    state.conditions.length === 0 &&
    state.priceMin === "" &&
    state.priceMax === "" &&
    state.yearMin === "" &&
    state.yearMax === "" &&
    state.players === "" &&
    state.playtime === "" &&
    state.categoryIds.length === 0 &&
    state.mechanicIds.length === 0 &&
    state.weightMin === "" &&
    state.weightMax === "" &&
    state.minRating === ""
  );
}

/** Parses catalog filters from URL search parameters. */
export function parseGamesFiltersFromSearch(search: URLSearchParams): GamesFilterState {
  const state = emptyGamesFilters();

  state.query = search.get("q")?.trim() ?? "";

  const conditions = search
    .getAll("condition")
    .flatMap((value) => value.split(","))
    .map((value) => value.trim())
    .filter((value): value is ListingCondition =>
      CONDITION_OPTIONS.some((option) => option.value === value),
    );
  state.conditions = Array.from(new Set(conditions));

  state.priceMin = parseNumberInput(search.get("price_min"));
  state.priceMax = parseNumberInput(search.get("price_max"));
  state.yearMin = parseNumberInput(search.get("year_min"));
  state.yearMax = parseNumberInput(search.get("year_max"));
  state.players = parseNumberInput(search.get("players"));
  state.playtime = parseNumberInput(search.get("playtime"));

  state.categoryIds = Array.from(new Set(parseIntList(search.getAll("category"))));
  state.mechanicIds = Array.from(new Set(parseIntList(search.getAll("mechanic"))));

  state.weightMin = parseNumberInput(search.get("weight_min"));
  state.weightMax = parseNumberInput(search.get("weight_max"));
  state.minRating = parseNumberInput(search.get("min_rating"));
  state.ratingType = search.get("rating_type") === "adjusted" ? "adjusted" : "average";

  return state;
}

/** Converts the UI filter state (dollars, strings) into catalog query filters (cents, numbers). */
export function toListingFilters(state: GamesFilterState): ListingFilters {
  const filters: ListingFilters = {};
  const query = state.query.trim();
  if (query) filters.q = query;
  if (state.conditions.length > 0) filters.conditions = state.conditions;
  const set = <K extends keyof ListingFilters>(key: K, value: ListingFilters[K] | undefined) => {
    if (value !== undefined) filters[key] = value;
  };
  set("priceMin", cents(state.priceMin));
  set("priceMax", cents(state.priceMax));
  set("yearMin", int(state.yearMin));
  set("yearMax", int(state.yearMax));
  set("players", int(state.players));
  set("playtime", int(state.playtime));
  if (state.categoryIds.length > 0) filters.categoryIds = state.categoryIds;
  if (state.mechanicIds.length > 0) filters.mechanicIds = state.mechanicIds;
  set("weightMin", num(state.weightMin));
  set("weightMax", num(state.weightMax));
  const minRating = num(state.minRating);
  if (minRating !== undefined) {
    filters.minRating = minRating;
    filters.ratingType = state.ratingType;
  }
  return filters;
}

/** One removable chip for an active filter. Removing it applies `clear` to the filter state. */
export type FilterChip = {
  /** Stable and unique among the chips, e.g. `condition:new` or `category:12`. */
  key: string;
  label: string;
  clear: Partial<GamesFilterState>;
};

/** Names for the taxonomy ids in the filter state. */
export type FilterChipContext = {
  categories: TaxonomyOption[];
  mechanics: TaxonomyOption[];
};

type ChipBuilder = (state: GamesFilterState, context: FilterChipContext) => FilterChip[];

type RangeLabels = {
  between: (min: string, max: string) => string;
  exactly: (value: string) => string;
  upTo: (max: string) => string;
  atLeast: (min: string) => string;
};

function formatNumber(value: string): string {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? String(parsed) : value;
}

function formatDollars(value: string): string {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return `$${value}`;
  return Number.isInteger(parsed) ? `$${parsed}` : `$${parsed.toFixed(2)}`;
}

/** One chip for a min/max pair, or none when both ends are empty. */
function rangeChip(
  key: string,
  [min, max]: [string, string],
  clear: Partial<GamesFilterState>,
  format: (value: string) => string,
  labels: RangeLabels,
): FilterChip[] {
  if (min === "" && max === "") return [];
  let label: string;
  if (min !== "" && max !== "") {
    label =
      Number(min) === Number(max)
        ? labels.exactly(format(min))
        : labels.between(format(min), format(max));
  } else if (max !== "") {
    label = labels.upTo(format(max));
  } else {
    label = labels.atLeast(format(min));
  }
  return [{ key, label, clear }];
}

/** One chip for a single-value filter, or none when it is empty. */
function valueChip(
  key: keyof GamesFilterState,
  value: string,
  label: (value: string) => string,
): FilterChip[] {
  return value === "" ? [] : [{ key, label: label(formatNumber(value)), clear: { [key]: "" } }];
}

function taxonomyChips(
  kind: "category" | "mechanic",
  ids: number[],
  options: TaxonomyOption[],
): FilterChip[] {
  const field = kind === "category" ? "categoryIds" : "mechanicIds";
  const fallback = kind === "category" ? "Category" : "Mechanic";
  return ids.map((id) => ({
    key: `${kind}:${id}`,
    label: options.find((option) => option.id === id)?.name ?? `${fallback} #${id}`,
    clear: { [field]: ids.filter((other) => other !== id) },
  }));
}

/** One builder per filter, in chip display order. Add a builder here for each new filter. */
const CHIP_BUILDERS: ChipBuilder[] = [
  (state) => {
    const query = state.query.trim();
    return query ? [{ key: "query", label: `“${query}”`, clear: { query: "" } }] : [];
  },
  (state) =>
    state.conditions.map((condition) => ({
      key: `condition:${condition}`,
      label: CONDITION_OPTIONS.find((option) => option.value === condition)?.label ?? condition,
      clear: { conditions: state.conditions.filter((other) => other !== condition) },
    })),
  (state) =>
    rangeChip(
      "price",
      [state.priceMin, state.priceMax],
      { priceMin: "", priceMax: "" },
      formatDollars,
      {
        between: (min, max) => `${min}–${max}`,
        exactly: (value) => value,
        upTo: (max) => `Under ${max}`,
        atLeast: (min) => `${min} and up`,
      },
    ),
  (state) =>
    rangeChip("year", [state.yearMin, state.yearMax], { yearMin: "", yearMax: "" }, formatNumber, {
      between: (min, max) => `Published ${min}–${max}`,
      exactly: (value) => `Published ${value}`,
      upTo: (max) => `Published ${max} or earlier`,
      atLeast: (min) => `Published ${min} or later`,
    }),
  (state) =>
    valueChip("players", state.players, (n) => `${n} ${Number(n) === 1 ? "player" : "players"}`),
  (state) => valueChip("playtime", state.playtime, (n) => `Plays in ${n} min`),
  (state, { categories }) => taxonomyChips("category", state.categoryIds, categories),
  (state, { mechanics }) => taxonomyChips("mechanic", state.mechanicIds, mechanics),
  (state) =>
    rangeChip(
      "weight",
      [state.weightMin, state.weightMax],
      { weightMin: "", weightMax: "" },
      formatNumber,
      {
        between: (min, max) => `Weight ${min}–${max}`,
        exactly: (value) => `Weight ${value}`,
        upTo: (max) => `Weight up to ${max}`,
        atLeast: (min) => `Weight ${min}+`,
      },
    ),
  (state) =>
    valueChip(
      "minRating",
      state.minRating,
      (n) => `${state.ratingType === "adjusted" ? "Adjusted BGG" : "BGG"} ${n}+`,
    ),
];

/** Lists a removable chip for every active filter, in display order. */
export function activeFilterChips(
  state: GamesFilterState,
  context: FilterChipContext,
): FilterChip[] {
  return CHIP_BUILDERS.flatMap((build) => build(state, context));
}
