import { describe, expect, test } from "vite-plus/test";
import { browseSubtitle, resultCountText } from "./browseSummary";

describe("browseSubtitle", () => {
  test("neutral while loading", () => {
    expect(browseSubtitle(undefined, "San Antonio, TX")).toBe(
      "Games for trade from your neighbors. Every hand-off happens at a pickup shop.",
    );
  });

  test("count and place, singular for one game", () => {
    expect(browseSubtitle(14, "San Antonio, TX")).toBe(
      "14 games for trade around San Antonio, TX. Every hand-off happens at a pickup shop.",
    );
    expect(browseSubtitle(1, "Austin, TX")).toBe(
      "1 game for trade around Austin, TX. Every hand-off happens at a pickup shop.",
    );
  });

  test("drops the place without shops", () => {
    expect(browseSubtitle(3, null)).toBe(
      "3 games for trade. Every hand-off happens at a pickup shop.",
    );
  });
});

describe("resultCountText", () => {
  test("all games without filters", () => {
    expect(resultCountText(14, 14, false)).toBe("All 14 games");
  });

  test("n of total with filters", () => {
    expect(resultCountText(3, 14, true)).toBe("3 of 14 games");
  });

  test("all games when filters still match everything", () => {
    expect(resultCountText(14, 14, true)).toBe("All 14 games");
  });

  test("singular and zero", () => {
    expect(resultCountText(1, 1, false)).toBe("1 game");
    expect(resultCountText(0, 0, false)).toBe("0 games");
  });

  test("falls back to the shown count while the total loads", () => {
    expect(resultCountText(3, undefined, true)).toBe("3 games");
    expect(resultCountText(9, undefined, false)).toBe("All 9 games");
  });
});
