import { afterEach, beforeEach, describe, expect, test, vi } from "vite-plus/test";
import { cleanup, fireEvent, render, screen } from "@testing-library/preact";

type QueryState<T> = {
  data: T | undefined;
  isPending: boolean;
  isSuccess: boolean;
  isError: boolean;
  refetch: () => void;
};

const done = <T,>(data: T): QueryState<T> => ({
  data,
  isPending: false,
  isSuccess: true,
  isError: false,
  refetch: vi.fn(),
});

vi.mock("@omnium/appwrite", () => ({
  gtc: { listingThumbUrl: (id: string) => id, gameThumbUrl: (id: string) => id },
}));
const asked = vi.fn();
vi.mock("@omnium/query", () => ({
  useListings: (filters: unknown) => {
    asked(filters);
    return done([]);
  },
  useShops: () => done([]),
  useUnreadListingIds: () => new Set(),
  useFilterOptions: () => done({ categories: [], mechanics: [] }),
}));

const { BrowsePage } = await import("./BrowsePage");

const toggle = () => screen.getByRole("button", { name: /^Filters/ });
const panel = () => document.getElementById(toggle().getAttribute("aria-controls")!)!;

describe("<BrowsePage /> mobile filters toggle", () => {
  beforeEach(() => window.history.replaceState(null, "", "/browse"));
  afterEach(cleanup);

  test("starts collapsed and toggles the filter panel", () => {
    render(<BrowsePage />);
    expect(toggle().getAttribute("aria-expanded")).toBe("false");
    expect(panel().className).toContain("hidden lg:block");

    fireEvent.click(toggle());
    expect(toggle().getAttribute("aria-expanded")).toBe("true");
    expect(panel().className).not.toContain("hidden");

    fireEvent.click(screen.getByRole("button", { name: "Show 0 games" }));
    expect(toggle().getAttribute("aria-expanded")).toBe("false");
  });

  test("shows how many filters are active", () => {
    window.history.replaceState(null, "", "/browse?players=2&time=short");
    render(<BrowsePage />);
    expect(toggle().textContent).toContain("2 active");
  });
});

test("Browse and its total leave out traded games", () => {
  window.history.replaceState(null, "", "/browse?players=2");
  asked.mockClear();
  render(<BrowsePage />);
  expect(asked).toHaveBeenCalledWith({ players: 2, available: true });
  expect(asked).toHaveBeenCalledWith({ available: true });
  expect(asked.mock.calls.every(([filters]) => filters.available)).toBe(true);
  cleanup();
});
