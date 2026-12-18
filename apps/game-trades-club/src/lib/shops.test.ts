import { describe, expect, test } from "vite-plus/test";
import { mostCommonPlace } from "./shops";

describe("mostCommonPlace", () => {
  test("returns null without shops", () => {
    expect(mostCommonPlace([])).toBeNull();
  });

  test("picks the most common City, ST", () => {
    expect(
      mostCommonPlace([
        { city: "Austin", state: "TX" },
        { city: "San Antonio", state: "TX" },
        { city: " San Antonio ", state: "TX " },
      ]),
    ).toBe("San Antonio, TX");
  });

  test("first place seen wins a tie and a missing state drops the comma", () => {
    expect(
      mostCommonPlace([
        { city: "Boerne", state: null },
        { city: "Austin", state: "TX" },
      ]),
    ).toBe("Boerne");
  });

  test("counts city and state together and skips blank cities", () => {
    expect(
      mostCommonPlace([
        { city: "Portland", state: "OR" },
        { city: "Portland", state: "ME" },
        { city: " ", state: "ME" },
        { city: "Portland", state: "ME" },
      ]),
    ).toBe("Portland, ME");
  });
});
