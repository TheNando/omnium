import { describe, expect, test } from "vite-plus/test";
import {
  activeFilterChips,
  emptyGamesFilters,
  gamesFiltersToSearch,
  isEmptyGamesFilters,
  parseGamesFiltersFromSearch,
  toListingFilters,
  type GamesFilterState,
} from "./gamesFilters";

describe("emptyGamesFilters / isEmptyGamesFilters", () => {
  test("empty state is detected as empty", () => {
    expect(isEmptyGamesFilters(emptyGamesFilters())).toBe(true);
  });

  test("any populated field flips the empty check", () => {
    expect(isEmptyGamesFilters({ ...emptyGamesFilters(), query: "catan" })).toBe(false);
    expect(isEmptyGamesFilters({ ...emptyGamesFilters(), priceMin: "5" })).toBe(false);
    expect(isEmptyGamesFilters({ ...emptyGamesFilters(), conditions: ["new"] })).toBe(false);
    expect(isEmptyGamesFilters({ ...emptyGamesFilters(), categoryIds: [1] })).toBe(false);
  });
});

describe("parseGamesFiltersFromSearch", () => {
  test("returns empty state when no params are present", () => {
    expect(parseGamesFiltersFromSearch(new URLSearchParams())).toEqual(emptyGamesFilters());
  });

  test("parses repeated and comma-separated multi-value params", () => {
    const params = new URLSearchParams();
    params.append("condition", "new");
    params.append("condition", "like_new,good");
    params.append("category", "1,2");
    params.append("mechanic", "7");
    params.set("price_min", "5");
    params.set("price_max", "50");
    params.set("year_min", "2010");
    params.set("year_max", "2024");
    params.set("players", "4");
    params.set("playtime", "60");
    params.set("q", "  catan  ");

    expect(parseGamesFiltersFromSearch(params)).toEqual({
      query: "catan",
      conditions: ["new", "like_new", "good"],
      priceMin: "5",
      priceMax: "50",
      yearMin: "2010",
      yearMax: "2024",
      players: "4",
      playtime: "60",
      categoryIds: [1, 2],
      mechanicIds: [7],
      weightMin: "",
      weightMax: "",
      minRating: "",
      ratingType: "average",
    });
  });

  test("drops unknown condition values silently", () => {
    const params = new URLSearchParams();
    params.set("condition", "mint");
    expect(parseGamesFiltersFromSearch(params).conditions).toEqual([]);
  });

  test("drops non-integer category and mechanic ids", () => {
    const params = new URLSearchParams();
    params.set("category", "1,foo,3");
    params.set("mechanic", "bar");
    const state = parseGamesFiltersFromSearch(params);
    expect(state.categoryIds).toEqual([1, 3]);
    expect(state.mechanicIds).toEqual([]);
  });

  test("drops non-numeric range values silently", () => {
    const params = new URLSearchParams();
    params.set("price_min", "cheap");
    expect(parseGamesFiltersFromSearch(params).priceMin).toEqual("");
  });

  test("parses weight_min and weight_max as decimal strings", () => {
    const params = new URLSearchParams();
    params.set("weight_min", "1.5");
    params.set("weight_max", "3.5");
    const state = parseGamesFiltersFromSearch(params);
    expect(state.weightMin).toBe("1.5");
    expect(state.weightMax).toBe("3.5");
  });

  test("parses min_rating and rating_type", () => {
    const params = new URLSearchParams();
    params.set("min_rating", "7.5");
    params.set("rating_type", "adjusted");
    const state = parseGamesFiltersFromSearch(params);
    expect(state.minRating).toBe("7.5");
    expect(state.ratingType).toBe("adjusted");
  });

  test('defaults ratingType to "average" for unknown or missing rating_type', () => {
    const params = new URLSearchParams();
    params.set("rating_type", "unknown");
    expect(parseGamesFiltersFromSearch(params).ratingType).toBe("average");
    expect(parseGamesFiltersFromSearch(new URLSearchParams()).ratingType).toBe("average");
  });
});

describe("gamesFiltersToSearch", () => {
  test("serializes only populated fields", () => {
    const params = gamesFiltersToSearch({
      ...emptyGamesFilters(),
      query: "catan",
      conditions: ["new", "good"],
      priceMin: "5",
      players: "4",
      categoryIds: [10, 20],
    });
    expect(params.get("q")).toEqual("catan");
    expect(params.getAll("condition")).toEqual(["new", "good"]);
    expect(params.get("price_min")).toEqual("5");
    expect(params.has("price_max")).toBe(false);
    expect(params.get("players")).toEqual("4");
    expect(params.getAll("category")).toEqual(["10", "20"]);
    expect(params.has("mechanic")).toBe(false);
  });

  test("round trips through parse and serialize", () => {
    const original: GamesFilterState = {
      ...emptyGamesFilters(),
      query: "azul",
      conditions: ["new", "good"],
      priceMin: "5",
      priceMax: "50",
      players: "4",
      categoryIds: [10, 20],
      mechanicIds: [7],
    };
    const params = gamesFiltersToSearch(original);
    expect(parseGamesFiltersFromSearch(params)).toEqual(original);
  });

  test("includes rating_type in params only when minRating is set", () => {
    const withRating = gamesFiltersToSearch({
      ...emptyGamesFilters(),
      minRating: "7",
      ratingType: "adjusted",
    });
    expect(withRating.get("min_rating")).toBe("7");
    expect(withRating.get("rating_type")).toBe("adjusted");

    const withoutRating = gamesFiltersToSearch({ ...emptyGamesFilters(), ratingType: "adjusted" });
    expect(withoutRating.has("min_rating")).toBe(false);
    expect(withoutRating.has("rating_type")).toBe(false);
  });

  test("round trips weight and rating through parse and serialize", () => {
    const original: GamesFilterState = {
      ...emptyGamesFilters(),
      weightMin: "1.5",
      weightMax: "3",
      minRating: "7.5",
      ratingType: "adjusted" as const,
    };
    const params = gamesFiltersToSearch(original);
    expect(parseGamesFiltersFromSearch(params)).toEqual(original);
  });
});

describe("toListingFilters", () => {
  test("converts dollars to cents and strings to numbers", () => {
    const filters = toListingFilters({
      ...emptyGamesFilters(),
      query: " catan ",
      priceMin: "5",
      players: "3",
      weightMax: "2.5",
      minRating: "7",
      ratingType: "adjusted",
      categoryIds: [1],
    });
    expect(filters).toEqual({
      q: "catan",
      priceMin: 500,
      players: 3,
      weightMax: 2.5,
      minRating: 7,
      ratingType: "adjusted",
      categoryIds: [1],
    });
  });
});

describe("activeFilterChips", () => {
  const context = {
    categories: [{ id: 1, name: "Card Game" }],
    mechanics: [{ id: 7, name: "Hand Management" }],
  };
  const chips = (patch: Partial<GamesFilterState>) =>
    activeFilterChips({ ...emptyGamesFilters(), ...patch }, context);
  const labels = (patch: Partial<GamesFilterState>) => chips(patch).map((chip) => chip.label);

  test("no chips without filters", () => {
    expect(chips({})).toEqual([]);
  });

  test("labels every filter field in display order", () => {
    expect(
      labels({
        query: " catan ",
        conditions: ["new", "like_new"],
        priceMin: "5",
        priceMax: "20",
        yearMin: "2010",
        yearMax: "2024",
        players: "2",
        playtime: "45",
        categoryIds: [1, 99],
        mechanicIds: [7, 42],
        weightMin: "2",
        weightMax: "3.5",
        minRating: "7",
      }),
    ).toEqual([
      "“catan”",
      "New",
      "Like New",
      "$5–$20",
      "Published 2010–2024",
      "2 players",
      "Plays in 45 min",
      "Card Game",
      "Category #99",
      "Hand Management",
      "Mechanic #42",
      "Weight 2–3.5",
      "BGG 7+",
    ]);
  });

  test("labels open-ended ranges and singulars", () => {
    expect(labels({ priceMax: "20" })).toEqual(["Under $20"]);
    expect(labels({ priceMin: "5" })).toEqual(["$5 and up"]);
    expect(labels({ priceMin: "7.5", priceMax: "7.5" })).toEqual(["$7.50"]);
    expect(labels({ yearMin: "2015" })).toEqual(["Published 2015 or later"]);
    expect(labels({ yearMax: "2000" })).toEqual(["Published 2000 or earlier"]);
    expect(labels({ weightMin: "3" })).toEqual(["Weight 3+"]);
    expect(labels({ weightMax: "2" })).toEqual(["Weight up to 2"]);
    expect(labels({ players: "1" })).toEqual(["1 player"]);
    expect(labels({ minRating: "7", ratingType: "adjusted" })).toEqual(["Adjusted BGG 7+"]);
  });

  test("keys are unique", () => {
    const keys = chips({
      query: "x",
      conditions: ["new", "good"],
      priceMin: "1",
      categoryIds: [1, 2],
      mechanicIds: [1, 2],
      minRating: "6",
    }).map((chip) => chip.key);
    expect(new Set(keys).size).toBe(keys.length);
  });

  test("clearing a list chip removes just that value", () => {
    const state = {
      ...emptyGamesFilters(),
      conditions: ["new", "good"] as GamesFilterState["conditions"],
      categoryIds: [1, 2],
      mechanicIds: [7],
    };
    const byKey = new Map(activeFilterChips(state, context).map((chip) => [chip.key, chip]));
    expect(byKey.get("condition:new")?.clear).toEqual({ conditions: ["good"] });
    expect(byKey.get("category:2")?.clear).toEqual({ categoryIds: [1] });
    expect(byKey.get("mechanic:7")?.clear).toEqual({ mechanicIds: [] });
  });

  test("applying every chip's clear patch empties the filters", () => {
    let state: GamesFilterState = {
      ...emptyGamesFilters(),
      query: "catan",
      priceMin: "5",
      priceMax: "20",
      yearMax: "2024",
      players: "3",
      playtime: "60",
      weightMin: "1",
      minRating: "7",
      ratingType: "adjusted",
    };
    for (const chip of activeFilterChips(state, context)) state = { ...state, ...chip.clear };
    expect(isEmptyGamesFilters(state)).toBe(true);
  });
});
