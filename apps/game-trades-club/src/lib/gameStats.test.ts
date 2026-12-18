import { describe, expect, test } from "vite-plus/test";
import { formatPlayers, formatPlaytime, weightLabel } from "./gameStats";

describe("formatPlayers", () => {
  test("returns null when both values are missing", () => {
    expect(formatPlayers(null, null)).toBeNull();
    expect(formatPlayers(undefined, undefined)).toBeNull();
  });

  test("treats 0 as unknown", () => {
    expect(formatPlayers(0, 0)).toBeNull();
    expect(formatPlayers(0, 4)).toBe("up to 4");
  });

  test("shows a single value when min equals max", () => {
    expect(formatPlayers(2, 2)).toBe("2");
  });

  test("shows a range with an en dash", () => {
    expect(formatPlayers(2, 6)).toBe("2–6");
  });

  test("shows one-sided values", () => {
    expect(formatPlayers(2, null)).toBe("2+");
    expect(formatPlayers(null, 4)).toBe("up to 4");
  });
});

describe("formatPlaytime", () => {
  test("returns null when both values are missing", () => {
    expect(formatPlaytime(null, null)).toBeNull();
  });

  test("formats single values and ranges in minutes", () => {
    expect(formatPlaytime(15, 15)).toBe("15 min");
    expect(formatPlaytime(20, 60)).toBe("20–60 min");
  });

  test("shows one-sided values", () => {
    expect(formatPlaytime(30, null)).toBe("30+ min");
    expect(formatPlaytime(null, 60)).toBe("up to 60 min");
  });
});

describe("weightLabel", () => {
  test("returns null when the weight is missing", () => {
    expect(weightLabel(null)).toBeNull();
    expect(weightLabel(undefined)).toBeNull();
    expect(weightLabel(Number.NaN)).toBeNull();
  });

  test("labels weight 0 as Unrated", () => {
    expect(weightLabel(0)).toBe("Unrated");
  });

  test("uses the Light/Medium/Heavy thresholds", () => {
    expect(weightLabel(1)).toBe("Light");
    expect(weightLabel(1.99)).toBe("Light");
    expect(weightLabel(2)).toBe("Medium");
    expect(weightLabel(2.99)).toBe("Medium");
    expect(weightLabel(3)).toBe("Heavy");
    expect(weightLabel(4.5)).toBe("Heavy");
  });
});
