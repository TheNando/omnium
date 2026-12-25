import {
  CONDITION_OPTIONS,
  type ListingCondition,
  type ListingFilters,
  type TaxonomyOption,
} from "@omnium/schemas";

/** The "6+" Players token. `players=6` means "6 or more", not "exactly 6". */
export const PLAYERS_PLUS = 6;

/** Players tokens, in display order. */
export const PLAYER_TOKENS = [1, 2, 3, 4, 5, PLAYERS_PLUS] as const;

/** Playtime tokens (`time=` URL param), in display order. */
export const PLAYTIME_BANDS = ["short", "medium", "long"] as const;
export type PlaytimeBand = (typeof PLAYTIME_BANDS)[number];

/** Complexity tokens (`weight=` URL param), in display order. */
export const WEIGHT_BANDS = ["light", "medium", "heavy"] as const;
export type WeightBand = (typeof WEIGHT_BANDS)[number];

/** Minimum BGG rating tokens (`min_rating=` URL param), in display order. */
export const RATING_TOKENS = [6, 7, 8] as const;

/** A result order. The default, `"newest"`, is left out of the URL; the rest are `sort=` values. */
export type ListingSort = NonNullable<ListingFilters["sort"]>;

/** The default result order. */
export const DEFAULT_SORT: ListingSort = "newest";

/** Sort select options, in display order. */
export const SORT_OPTIONS: { value: ListingSort; label: string }[] = [
  { value: "newest", label: "Newest first" },
  { value: "price_asc", label: "Price: low to high" },
  { value: "price_desc", label: "Price: high to low" },
  { value: "rating", label: "BGG rating: high to low" },
];

const SORT_VALUES = SORT_OPTIONS.map((option) => option.value);

/** Token text, also used for the active-filter chips. */
export const PLAYTIME_LABELS: Record<PlaytimeBand, string> = {
  short: "Under 30 min",
  medium: "30–60 min",
  long: "60 min+",
};

/** Token text, also used for the active-filter chips. */
export const WEIGHT_LABELS: Record<WeightBand, string> = {
  light: "Light",
  medium: "Medium",
  heavy: "Heavy",
};

/**
 * Catalog filters per Playtime token. A game matches a band when its playtime range overlaps it:
 * short fits in 30 minutes (unknown playtime, stored as 0, is left out), medium can be played
 * somewhere in 30–60, long can run 60 or more.
 */
const PLAYTIME_BAND_FILTERS: Record<PlaytimeBand, ListingFilters> = {
  short: { maxPlaytimeAtLeast: 1, maxPlaytimeAtMost: 30 },
  medium: { minPlaytimeAtMost: 60, maxPlaytimeAtLeast: 30 },
  long: { maxPlaytimeAtLeast: 60 },
};

/**
 * BGG weight per Complexity token: light (0, 2), medium [2, 3), heavy [3, 5].
 * Unrated games (weight 0) match none of them.
 */
const WEIGHT_BAND_FILTERS: Record<WeightBand, ListingFilters> = {
  light: { weightAbove: 0, weightBelow: 2 },
  medium: { weightMin: 2, weightBelow: 3 },
  heavy: { weightMin: 3 },
};

/** Represents the catalog filter values persisted in the URL. */
export type GamesFilterState = {
  query: string;
  conditions: ListingCondition[];
  priceMin: string;
  priceMax: string;
  yearMin: string;
  yearMax: string;
  /** A positive integer; `PLAYERS_PLUS` means that many or more. */
  players: string;
  /** Playtime token. */
  time: PlaytimeBand | "";
  /** Minutes. Legacy `playtime=` URL param: still filters and shows a chip, but has no control. */
  playtime: string;
  categoryIds: number[];
  mechanicIds: number[];
  /** Complexity token. */
  weight: WeightBand | "";
  /** Legacy `weight_min=` URL param: still filters and shows a chip, but has no control. */
  weightMin: string;
  /** Legacy `weight_max=` URL param: still filters and shows a chip, but has no control. */
  weightMax: string;
  minRating: string;
  ratingType: "average" | "adjusted";
  /** Preferred pickup shop's id (`shop=` URL param); "" means any shop. */
  shopId: string;
  /** Result order. Not a filter: it gets no chip and does not count toward "has filters". */
  sort: ListingSort;
};

/** What the shop filter needs to know about a shop. */
export type ShopOption = { $id: string; name: string; city?: string };

/** Characters and length an Appwrite id can have. Other `shop=` values are ignored. */
const SHOP_ID_PATTERN = /^[A-Za-z0-9._-]{1,36}$/;

function parseShopId(value: string | null): string {
  const trimmed = value?.trim() ?? "";
  return SHOP_ID_PATTERN.test(trimmed) ? trimmed : "";
}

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

/** A player count the catalog accepts (1–100), or "". */
function parsePlayers(value: string | null): string {
  const parsed = parseNumberInput(value);
  const n = Number(parsed);
  return parsed !== "" && Number.isInteger(n) && n >= 1 && n <= 100 ? parsed : "";
}

/** One of `allowed`, or "" for a missing or unknown value. */
function parseOneOf<T extends string>(value: string | null, allowed: readonly T[]): T | "" {
  const trimmed = value?.trim() ?? "";
  return allowed.find((option) => option === trimmed) ?? "";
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
    time: "",
    playtime: "",
    categoryIds: [],
    mechanicIds: [],
    weight: "",
    weightMin: "",
    weightMax: "",
    minRating: "",
    ratingType: "average",
    shopId: "",
    sort: DEFAULT_SORT,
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
  if (state.time !== "") params.set("time", state.time);
  if (state.playtime !== "") params.set("playtime", state.playtime);
  for (const id of state.categoryIds) params.append("category", String(id));
  for (const id of state.mechanicIds) params.append("mechanic", String(id));
  if (state.weight !== "") params.set("weight", state.weight);
  if (state.weightMin !== "") params.set("weight_min", state.weightMin);
  if (state.weightMax !== "") params.set("weight_max", state.weightMax);
  if (state.minRating !== "") {
    params.set("min_rating", state.minRating);
    params.set("rating_type", state.ratingType);
  }
  if (state.shopId !== "") params.set("shop", state.shopId);
  if (state.sort !== DEFAULT_SORT) params.set("sort", state.sort);
  return params;
}

/** Reports whether a filter state has no active filters. The sort is not a filter. */
export function isEmptyGamesFilters(state: GamesFilterState): boolean {
  return (
    state.query.trim() === "" &&
    state.conditions.length === 0 &&
    state.priceMin === "" &&
    state.priceMax === "" &&
    state.yearMin === "" &&
    state.yearMax === "" &&
    state.players === "" &&
    state.time === "" &&
    state.playtime === "" &&
    state.categoryIds.length === 0 &&
    state.mechanicIds.length === 0 &&
    state.weight === "" &&
    state.weightMin === "" &&
    state.weightMax === "" &&
    state.minRating === "" &&
    state.shopId === ""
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
  state.players = parsePlayers(search.get("players"));
  state.time = parseOneOf(search.get("time"), PLAYTIME_BANDS);
  state.playtime = parseNumberInput(search.get("playtime"));

  state.categoryIds = Array.from(new Set(parseIntList(search.getAll("category"))));
  state.mechanicIds = Array.from(new Set(parseIntList(search.getAll("mechanic"))));

  state.weight = parseOneOf(search.get("weight"), WEIGHT_BANDS);
  state.weightMin = parseNumberInput(search.get("weight_min"));
  state.weightMax = parseNumberInput(search.get("weight_max"));
  state.minRating = parseNumberInput(search.get("min_rating"));
  state.ratingType = search.get("rating_type") === "adjusted" ? "adjusted" : "average";
  state.shopId = parseShopId(search.get("shop"));
  state.sort = parseOneOf(search.get("sort"), SORT_VALUES) || DEFAULT_SORT;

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
  const players = int(state.players);
  set(players === PLAYERS_PLUS ? "maxPlayersAtLeast" : "players", players);
  if (state.time !== "") Object.assign(filters, PLAYTIME_BAND_FILTERS[state.time]);
  set("playtime", int(state.playtime));
  if (state.categoryIds.length > 0) filters.categoryIds = state.categoryIds;
  if (state.mechanicIds.length > 0) filters.mechanicIds = state.mechanicIds;
  const band: ListingFilters = state.weight === "" ? {} : WEIGHT_BAND_FILTERS[state.weight];
  // The band and a legacy `weight_min` both set a lower bound: keep the stricter one.
  const weightMins = [band.weightMin, num(state.weightMin)].filter((n) => n !== undefined);
  set("weightMin", weightMins.length > 0 ? Math.max(...weightMins) : undefined);
  set("weightMax", num(state.weightMax));
  set("weightAbove", band.weightAbove);
  set("weightBelow", band.weightBelow);
  const minRating = num(state.minRating);
  if (minRating !== undefined) {
    filters.minRating = minRating;
    filters.ratingType = state.ratingType;
  }
  if (state.shopId !== "") filters.preferredShopId = state.shopId;
  // Left out for the default so the unfiltered view shares its cache entry with the total.
  if (state.sort !== DEFAULT_SORT) filters.sort = state.sort;
  return filters;
}

/** One removable chip for an active filter. Removing it applies `clear` to the filter state. */
export type FilterChip = {
  /** Stable and unique among the chips, e.g. `condition:new` or `category:12`. */
  key: string;
  label: string;
  clear: Partial<GamesFilterState>;
};

/** Names for the ids in the filter state. */
export type FilterChipContext = {
  categories: TaxonomyOption[];
  mechanics: TaxonomyOption[];
  /** Missing or still loading: the shop chip falls back to "Pickup shop". */
  shops?: Pick<ShopOption, "$id" | "name">[];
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
    valueChip("players", state.players, (n) =>
      Number(n) === PLAYERS_PLUS
        ? `${n}+ players`
        : `${n} ${Number(n) === 1 ? "player" : "players"}`,
    ),
  (state) =>
    state.time === ""
      ? []
      : [{ key: "time", label: PLAYTIME_LABELS[state.time], clear: { time: "" } }],
  (state) => valueChip("playtime", state.playtime, (n) => `Plays in ${n} min`),
  (state, { categories }) => taxonomyChips("category", state.categoryIds, categories),
  (state, { mechanics }) => taxonomyChips("mechanic", state.mechanicIds, mechanics),
  (state) =>
    state.weight === ""
      ? []
      : [{ key: "complexity", label: WEIGHT_LABELS[state.weight], clear: { weight: "" } }],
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
  (state, { shops = [] }) => {
    if (state.shopId === "") return [];
    const name = shops.find((shop) => shop.$id === state.shopId)?.name;
    return [
      { key: "shop", label: name ? `Pickup at ${name}` : "Pickup shop", clear: { shopId: "" } },
    ];
  },
];

/** Lists a removable chip for every active filter, in display order. */
export function activeFilterChips(
  state: GamesFilterState,
  context: FilterChipContext,
): FilterChip[] {
  return CHIP_BUILDERS.flatMap((build) => build(state, context));
}
