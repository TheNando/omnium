import { describe, expect, test } from "vite-plus/test";
import { safeReturnTo, signInHref } from "./signIn";

describe("safeReturnTo", () => {
  test("keeps paths on this site", () => {
    expect(safeReturnTo("/listings/abc?tab=1")).toBe("/listings/abc?tab=1");
  });

  test.each([
    [undefined],
    [""],
    ["https://evil.example"],
    ["//evil.example"],
    ["/\\evil.example"],
    ["javascript:alert(1)"],
    ["/sign-in"],
    ["/sign-in?returnTo=/x"],
  ])("sends %s home", (value) => {
    expect(safeReturnTo(value)).toBe("/");
  });
});

describe("signInHref", () => {
  test("carries the page to come back to", () => {
    expect(signInHref("/users/u1")).toBe("/sign-in?returnTo=%2Fusers%2Fu1");
  });

  test("omits returnTo for the home page", () => {
    expect(signInHref("/")).toBe("/sign-in");
  });
});
