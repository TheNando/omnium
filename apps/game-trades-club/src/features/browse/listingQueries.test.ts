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
