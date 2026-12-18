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
      time: "",
      playtime: "60",
      categoryIds: [1, 2],
      mechanicIds: [7],
      weight: "",
      weightMin: "",
      weightMax: "",
      minRating: "",
      ratingType: "average",
      shopId: "",
      sort: "newest",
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

describe("filter tokens", () => {
  const search = (query: string) => parseGamesFiltersFromSearch(new URLSearchParams(query));

  describe("URL", () => {
    test.each(["time=short", "time=medium", "time=long"])("round trips %s", (query) => {
      const state = search(query);
      expect(state.time).toBe(query.split("=")[1]);
      expect(gamesFiltersToSearch(state).toString()).toBe(query);
    });

    test.each(["weight=light", "weight=medium", "weight=heavy"])("round trips %s", (query) => {
      const state = search(query);
      expect(state.weight).toBe(query.split("=")[1]);
      expect(gamesFiltersToSearch(state).toString()).toBe(query);
    });

    test("round trips the 6+ players token as players=6", () => {
      const state = search("players=6");
      expect(state.players).toBe("6");
      expect(gamesFiltersToSearch(state).toString()).toBe("players=6");
    });

    test("round trips every token together", () => {
      const original: GamesFilterState = {
        ...emptyGamesFilters(),
        players: "6",
        time: "medium",
        weight: "heavy",
        minRating: "8",
        ratingType: "adjusted",
      };
      expect(parseGamesFiltersFromSearch(gamesFiltersToSearch(original))).toEqual(original);
    });

    test("ignores unknown token values", () => {
      expect(search("time=forever&weight=extreme&players=0")).toEqual(emptyGamesFilters());
      expect(search("time=SHORT&weight=&players=2.5").time).toBe("");
      expect(search("players=2.5").players).toBe("");
      expect(search("players=-1").players).toBe("");
      expect(search("players=101").players).toBe("");
    });

    test("keeps parsing the legacy playtime and weight range params", () => {
      const state = search("playtime=45&weight_min=1.5&weight_max=3");
      expect(state).toMatchObject({ playtime: "45", weightMin: "1.5", weightMax: "3", weight: "" });
      expect(toListingFilters(state)).toEqual({ playtime: 45, weightMin: 1.5, weightMax: 3 });
    });

    test("tokens count as active filters", () => {
      expect(isEmptyGamesFilters({ ...emptyGamesFilters(), time: "short" })).toBe(false);
      expect(isEmptyGamesFilters({ ...emptyGamesFilters(), weight: "light" })).toBe(false);
    });
  });

  describe("toListingFilters", () => {
    const map = (patch: Partial<GamesFilterState>) =>
      toListingFilters({ ...emptyGamesFilters(), ...patch });

    test.each([1, 2, 3, 4, 5])("players %i is a player-count range check", (n) => {
      expect(map({ players: String(n) })).toEqual({ players: n });
    });

    test("players 6 means 6 or more: maxPlayers >= 6", () => {
      expect(map({ players: "6" })).toEqual({ maxPlayersAtLeast: 6 });
    });

    test("playtime tokens", () => {
      expect(map({ time: "short" })).toEqual({ maxPlaytimeAtLeast: 1, maxPlaytimeAtMost: 30 });
      expect(map({ time: "medium" })).toEqual({ minPlaytimeAtMost: 60, maxPlaytimeAtLeast: 30 });
      expect(map({ time: "long" })).toEqual({ maxPlaytimeAtLeast: 60 });
    });

    test("complexity tokens leave out unrated games and do not overlap", () => {
      expect(map({ weight: "light" })).toEqual({ weightAbove: 0, weightBelow: 2 });
      expect(map({ weight: "medium" })).toEqual({ weightMin: 2, weightBelow: 3 });
      expect(map({ weight: "heavy" })).toEqual({ weightMin: 3 });
    });

    test("a legacy weight_min combines with the complexity token's lower bound", () => {
      expect(map({ weight: "medium", weightMin: "2.5" })).toEqual({
        weightMin: 2.5,
        weightBelow: 3,
      });
      expect(map({ weight: "heavy", weightMin: "1" })).toEqual({ weightMin: 3 });
      expect(map({ weight: "light", weightMax: "1.5" })).toEqual({
        weightAbove: 0,
        weightBelow: 2,
        weightMax: 1.5,
      });
    });

    test.each([6, 7, 8])("rating token %i+", (n) => {
      expect(map({ minRating: String(n) })).toEqual({ minRating: n, ratingType: "average" });
      expect(map({ minRating: String(n), ratingType: "adjusted" })).toEqual({
        minRating: n,
        ratingType: "adjusted",
      });
    });

    test("a playtime token and the legacy playtime param both apply", () => {
      expect(map({ time: "short", playtime: "20" })).toEqual({
        maxPlaytimeAtLeast: 1,
        maxPlaytimeAtMost: 30,
        playtime: 20,
      });
    });
  });

  describe("chips", () => {
    const labels = (patch: Partial<GamesFilterState>) =>
      activeFilterChips(
        { ...emptyGamesFilters(), ...patch },
        { categories: [], mechanics: [] },
      ).map((chip) => chip.label);

    test("labels the players tokens", () => {
      expect(labels({ players: "1" })).toEqual(["1 player"]);
      expect(labels({ players: "5" })).toEqual(["5 players"]);
      expect(labels({ players: "6" })).toEqual(["6+ players"]);
    });

    test("labels the playtime tokens", () => {
      expect(labels({ time: "short" })).toEqual(["Under 30 min"]);
      expect(labels({ time: "medium" })).toEqual(["30–60 min"]);
      expect(labels({ time: "long" })).toEqual(["60 min+"]);
    });

    test("labels the complexity tokens", () => {
      expect(labels({ weight: "light" })).toEqual(["Light"]);
      expect(labels({ weight: "medium" })).toEqual(["Medium"]);
      expect(labels({ weight: "heavy" })).toEqual(["Heavy"]);
    });

    test("labels the rating tokens", () => {
      expect(labels({ minRating: "8" })).toEqual(["BGG 8+"]);
    });

    test("token chips sit next to their legacy chips and clear only their own field", () => {
      const state: GamesFilterState = {
        ...emptyGamesFilters(),
        players: "6",
        time: "long",
        playtime: "90",
        weight: "heavy",
        weightMax: "4",
      };
      const chips = activeFilterChips(state, { categories: [], mechanics: [] });
      expect(chips.map((chip) => [chip.key, chip.label, chip.clear])).toEqual([
        ["players", "6+ players", { players: "" }],
        ["time", "60 min+", { time: "" }],
        ["playtime", "Plays in 90 min", { playtime: "" }],
        ["complexity", "Heavy", { weight: "" }],
        ["weight", "Weight up to 4", { weightMin: "", weightMax: "" }],
      ]);
      let cleared = state;
      for (const chip of chips) cleared = { ...cleared, ...chip.clear };
      expect(isEmptyGamesFilters(cleared)).toBe(true);
    });
  });
});

describe("sort", () => {
  const sorted = (sort: GamesFilterState["sort"]): GamesFilterState => ({
    ...emptyGamesFilters(),
    sort,
  });

  test("defaults to newest first", () => {
    expect(emptyGamesFilters().sort).toBe("newest");
    expect(parseGamesFiltersFromSearch(new URLSearchParams()).sort).toBe("newest");
  });

  test.each(["price_asc", "price_desc", "rating"] as const)("round trips sort=%s", (sort) => {
    const params = gamesFiltersToSearch(sorted(sort));
    expect(params.toString()).toBe(`sort=${sort}`);
    expect(parseGamesFiltersFromSearch(params)).toEqual(sorted(sort));
  });

  test("leaves the default out of the URL", () => {
    expect(gamesFiltersToSearch(sorted("newest")).toString()).toBe("");
  });

  test("ignores unknown sort values", () => {
    for (const value of ["", "price", "newest", "RATING", "oldest"]) {
      const params = new URLSearchParams({ sort: value });
      expect(parseGamesFiltersFromSearch(params).sort).toBe("newest");
    }
  });

  test("sits alongside filters in the URL", () => {
    const state = { ...sorted("price_desc"), query: "catan", players: "4" };
    expect(parseGamesFiltersFromSearch(gamesFiltersToSearch(state))).toEqual(state);
  });

  test("is not a filter: no chip, and the state still counts as empty", () => {
    for (const option of ["price_asc", "price_desc", "rating"] as const) {
      expect(isEmptyGamesFilters(sorted(option))).toBe(true);
      expect(activeFilterChips(sorted(option), { categories: [], mechanics: [] })).toEqual([]);
    }
  });

  test("toListingFilters sets sort only when it is not the default", () => {
    expect(toListingFilters(sorted("newest"))).toEqual({});
    expect(toListingFilters(sorted("price_asc"))).toEqual({ sort: "price_asc" });
    expect(toListingFilters(sorted("price_desc"))).toEqual({ sort: "price_desc" });
    expect(toListingFilters(sorted("rating"))).toEqual({ sort: "rating" });
    expect(toListingFilters({ ...sorted("rating"), minRating: "7" })).toEqual({
      minRating: 7,
      ratingType: "average",
      sort: "rating",
    });
  });
});

describe("pickup shop", () => {
  const search = (query: string) => parseGamesFiltersFromSearch(new URLSearchParams(query));
  const shops = [
    { $id: "shop_1", name: "The Printed Meeple" },
    { $id: "shop_2", name: "Dice Tower" },
  ];
  const shopChips = (shopId: string, context: Parameters<typeof activeFilterChips>[1]) =>
    activeFilterChips({ ...emptyGamesFilters(), shopId }, context);

  test("defaults to any shop", () => {
    expect(emptyGamesFilters().shopId).toBe("");
    expect(search("").shopId).toBe("");
    expect(gamesFiltersToSearch(emptyGamesFilters()).has("shop")).toBe(false);
  });

  test("round trips through the shop= URL param, trimmed", () => {
    const state = search("shop=%20shop_1%20");
    expect(state.shopId).toBe("shop_1");
    expect(gamesFiltersToSearch(state).toString()).toBe("shop=shop_1");
    expect(search(gamesFiltersToSearch(state).toString())).toEqual(state);
    expect(search("shop=6578a1b2c3d4e5f6a7b8").shopId).toBe("6578a1b2c3d4e5f6a7b8");
  });

  test("ignores values that cannot be Appwrite ids", () => {
    for (const value of ["", "   ", "a b", "shop/1", "<script>", "x".repeat(37), "%E2%9C%93"])
      expect(search(`shop=${value}`).shopId).toBe("");
    expect(search(`shop=${"x".repeat(36)}`).shopId).toBe("x".repeat(36));
  });

  test("counts as an active filter", () => {
    expect(isEmptyGamesFilters({ ...emptyGamesFilters(), shopId: "shop_1" })).toBe(false);
  });

  test("toListingFilters sets preferredShopId only when a shop is chosen", () => {
    expect(toListingFilters({ ...emptyGamesFilters(), shopId: "shop_1" })).toEqual({
      preferredShopId: "shop_1",
    });
    expect(toListingFilters(emptyGamesFilters())).not.toHaveProperty("preferredShopId");
  });

  test("chip names a known shop and clears the shop", () => {
    expect(shopChips("shop_1", { categories: [], mechanics: [], shops })).toEqual([
      { key: "shop", label: "Pickup at The Printed Meeple", clear: { shopId: "" } },
    ]);
  });

  test('chip falls back to "Pickup shop" for an unknown shop or while shops load', () => {
    expect(
      shopChips("gone", { categories: [], mechanics: [], shops }).map((chip) => chip.label),
    ).toEqual(["Pickup shop"]);
    expect(
      shopChips("shop_1", { categories: [], mechanics: [] }).map((chip) => chip.label),
    ).toEqual(["Pickup shop"]);
  });

  test("no chip for any shop", () => {
    expect(shopChips("", { categories: [], mechanics: [], shops })).toEqual([]);
  });
});
