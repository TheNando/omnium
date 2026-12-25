import { gtc } from "@omnium/appwrite";
import type { ListingFilters } from "@omnium/schemas";
import { describe, expect, test } from "vite-plus/test";
import { toListingFilters, emptyGamesFilters, type GamesFilterState } from "./gamesFilters";

/** The Appwrite queries for a filter state, minus the default sort. */
const queriesFor = (patch: Partial<GamesFilterState>) =>
  gtc
    .listingQueries(toListingFilters({ ...emptyGamesFilters(), ...patch }))
    .slice(1)
    .map((query) => JSON.parse(query) as { method: string; attribute: string; values: unknown[] });

describe("listingQueries for the Browse filter tokens", () => {
  test("starts with the newest-first sort", () => {
    expect(JSON.parse(gtc.listingQueries({})[0]!)).toMatchObject({
      method: "orderDesc",
      attribute: "$createdAt",
    });
  });

  test("players 1–5 check the player range", () => {
    expect(queriesFor({ players: "3" })).toEqual([
      { method: "lessThanEqual", attribute: "minPlayers", values: [3] },
      { method: "greaterThanEqual", attribute: "maxPlayers", values: [3] },
    ]);
  });

  test("players 6+ only checks maxPlayers", () => {
    expect(queriesFor({ players: "6" })).toEqual([
      { method: "greaterThanEqual", attribute: "maxPlayers", values: [6] },
    ]);
  });

  test("playtime tokens", () => {
    expect(queriesFor({ time: "short" })).toEqual([
      { method: "lessThanEqual", attribute: "maxPlaytime", values: [30] },
      { method: "greaterThanEqual", attribute: "maxPlaytime", values: [1] },
    ]);
    expect(queriesFor({ time: "medium" })).toEqual([
      { method: "lessThanEqual", attribute: "minPlaytime", values: [60] },
      { method: "greaterThanEqual", attribute: "maxPlaytime", values: [30] },
    ]);
    expect(queriesFor({ time: "long" })).toEqual([
      { method: "greaterThanEqual", attribute: "maxPlaytime", values: [60] },
    ]);
  });

  test("complexity tokens use exclusive upper bounds and skip unrated games", () => {
    expect(queriesFor({ weight: "light" })).toEqual([
      { method: "greaterThan", attribute: "weight", values: [0] },
      { method: "lessThan", attribute: "weight", values: [2] },
    ]);
    expect(queriesFor({ weight: "medium" })).toEqual([
      { method: "greaterThanEqual", attribute: "weight", values: [2] },
      { method: "lessThan", attribute: "weight", values: [3] },
    ]);
    expect(queriesFor({ weight: "heavy" })).toEqual([
      { method: "greaterThanEqual", attribute: "weight", values: [3] },
    ]);
  });

  test("pickup shop is one equal query on preferredShopId", () => {
    expect(queriesFor({ shopId: "shop_1" })).toEqual([
      { method: "equal", attribute: "preferredShopId", values: ["shop_1"] },
    ]);
  });

  test("available leaves out traded games, and keeps Pending ones", () => {
    expect(JSON.parse(gtc.listingQueries({ available: true })[1]!)).toEqual({
      method: "equal",
      attribute: "status",
      values: ["open", "pending"],
    });
  });

  test("rating tokens pick the rating column", () => {
    expect(queriesFor({ minRating: "7" })).toEqual([
      { method: "greaterThanEqual", attribute: "rating", values: [7] },
    ]);
    expect(queriesFor({ minRating: "8", ratingType: "adjusted" })).toEqual([
      { method: "greaterThanEqual", attribute: "adjustedRating", values: [8] },
    ]);
  });

  test("no token adds more than 2 queries", () => {
    const tokens: ListingFilters[] = [
      { maxPlayersAtLeast: 6 },
      { minPlaytimeAtMost: 60, maxPlaytimeAtLeast: 30 },
      { weightAbove: 0, weightBelow: 2 },
    ];
    for (const filters of tokens)
      expect(gtc.listingQueries(filters).length - 1).toBeLessThanOrEqual(2);
  });
});

type ParsedQuery = { method: string; attribute?: string; values?: unknown[] };
const parse = (queries: string[]) => queries.map((query) => JSON.parse(query) as ParsedQuery);
const orders = (filters: ListingFilters) =>
  parse(gtc.listingQueries(filters))
    .filter((query) => query.method.startsWith("order"))
    .map(({ method, attribute }) => ({ method, attribute }));

describe("listingQueries sort", () => {
  const newest = { method: "orderDesc", attribute: "$createdAt" };

  test("newest first by default and for sort=newest", () => {
    expect(orders({})).toEqual([newest]);
    expect(orders({ sort: "newest" })).toEqual([newest]);
  });

  test("price low to high, newest first among equal prices", () => {
    expect(orders({ sort: "price_asc" })).toEqual([
      { method: "orderAsc", attribute: "price" },
      newest,
    ]);
  });

  test("price high to low, newest first among equal prices", () => {
    expect(orders({ sort: "price_desc" })).toEqual([
      { method: "orderDesc", attribute: "price" },
      newest,
    ]);
  });

  test("BGG rating high to low, newest first among equal ratings", () => {
    expect(orders({ sort: "rating" })).toEqual([
      { method: "orderDesc", attribute: "rating" },
      newest,
    ]);
  });

  test("the sort comes from the Browse state", () => {
    expect(
      orders(toListingFilters({ ...emptyGamesFilters(), sort: "price_desc", query: "catan" })),
    ).toEqual([{ method: "orderDesc", attribute: "price" }, newest]);
  });

  test("every filter plus a sort adds at most one query to the unsorted worst case", () => {
    const everyFilter: ListingFilters = {
      q: "catan",
      userId: "user",
      status: "open",
      preferredShopId: "shop_1",
      conditions: ["new", "good"],
      priceMin: 500,
      priceMax: 5000,
      yearMin: 2000,
      yearMax: 2024,
      players: 4,
      maxPlayersAtLeast: 6,
      playtime: 45,
      minPlaytimeAtMost: 60,
      maxPlaytimeAtMost: 90,
      maxPlaytimeAtLeast: 30,
      categoryIds: [1, 2],
      mechanicIds: [3],
      weightMin: 2,
      weightMax: 4,
      weightAbove: 0,
      weightBelow: 3,
      minRating: 7,
      ratingType: "average",
    };
    const worstCase = gtc.listingQueries(everyFilter).length;
    for (const sort of ["newest", "price_asc", "price_desc", "rating"] as const) {
      const queries = gtc.listingQueries({ ...everyFilter, sort });
      expect(queries.length).toBeLessThanOrEqual(worstCase + 1);
      // The filters themselves are unchanged by the sort.
      expect(queries.slice(-(worstCase - 1))).toEqual(gtc.listingQueries(everyFilter).slice(1));
    }
  });
});

describe("unratedLast", () => {
  const row = (id: string, rating: number | null) => ({ id, rating });

  test("moves null and non-finite ratings after the rated rows, keeping both orders", () => {
    const rows = [
      row("a", 8.1),
      row("b", null),
      row("c", 7.5),
      row("d", Number.NaN),
      row("e", 7.5),
      row("f", null),
      row("g", 0),
    ];
    expect(gtc.unratedLast(rows).map((r) => r.id)).toEqual(["a", "c", "e", "g", "b", "d", "f"]);
  });

  test("leaves an all-rated or all-unrated list as it was", () => {
    const rated = [row("a", 9), row("b", 6)];
    const unrated = [row("a", null), row("b", null)];
    expect(gtc.unratedLast(rated)).toEqual(rated);
    expect(gtc.unratedLast(unrated)).toEqual(unrated);
  });

  test("does not mutate its input", () => {
    const rows = [row("a", null), row("b", 7)];
    gtc.unratedLast(rows);
    expect(rows.map((r) => r.id)).toEqual(["a", "b"]);
  });
});
