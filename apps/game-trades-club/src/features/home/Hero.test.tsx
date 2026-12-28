import { afterEach, beforeEach, describe, expect, test, vi } from "vite-plus/test";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/preact";
import type { Shop } from "@omnium/schemas";
import type { PileListing } from "./GamePile";

type QueryState<T> = { data: T | undefined; isPending: boolean };

const route = vi.fn();
let shops: QueryState<Array<Pick<Shop, "city" | "state">>>;
let listings: QueryState<PileListing[]>;

vi.mock("preact-iso", () => ({ useLocation: () => ({ route }) }));
vi.mock("@omnium/query", () => ({
  useShops: () => shops,
  useHeroListings: () => listings,
}));

const { Hero } = await import("./Hero");

const listing = (id: string, gameName: string, price: number): PileListing => ({
  $id: id,
  gameName,
  price,
  minPlayers: 2,
  maxPlayers: 6,
  minPlaytime: 10,
  maxPlaytime: null,
});

const search = (value: string) => {
  fireEvent.input(screen.getByLabelText("Search games"), { target: { value } });
  fireEvent.click(screen.getByRole("button", { name: "Search" }));
};

describe("<Hero />", () => {
  beforeEach(() => {
    route.mockReset();
    shops = { data: [], isPending: false };
    listings = { data: [], isPending: false };
  });

  afterEach(() => cleanup());

  test("search submits to Browse with the encoded query", () => {
    render(<Hero />);
    search("  ticket to ride & co ");
    expect(route).toHaveBeenCalledWith("/browse?q=ticket%20to%20ride%20%26%20co");
  });

  test("an empty search goes to Browse", () => {
    render(<Hero />);
    search("   ");
    expect(route).toHaveBeenCalledWith("/browse");
  });

  test("quick picks link to preset Browse filters", () => {
    render(<Hero />);
    const href = (name: string) => screen.getByRole("link", { name }).getAttribute("href");
    expect(href("2 players")).toBe("/browse?players=2");
    expect(href("Under 30 min")).toBe("/browse?time=short");
    expect(href("Party games")).toBe("/browse?category=1030");
    expect(href("$5 and under")).toBe("/browse?price_max=5");
  });

  test("shows the most common shop city", () => {
    shops = {
      data: [
        { city: "Austin", state: "TX" },
        { city: "San Antonio", state: "TX" },
        { city: "San Antonio", state: "TX" },
      ],
      isPending: false,
    };
    render(<Hero />);
    expect(screen.getByText("Now trading in San Antonio, TX")).not.toBeNull();
  });

  test("without shops, says it trades locally; while loading, says nothing", () => {
    render(<Hero />);
    expect(screen.getByText("Now trading locally")).not.toBeNull();
    cleanup();

    shops = { data: undefined, isPending: true };
    render(<Hero />);
    expect(screen.queryByText(/Now trading/)).toBeNull();
  });

  test("the pile renders fewer than five listings as links with prices on top and bottom", () => {
    listings = {
      data: [
        listing("a", "Rail Pass", 500),
        listing("b", "Temporum", 1250),
        listing("c", "Time Division", 1000),
      ],
      isPending: false,
    };
    render(<Hero />);
    const pile = within(screen.getByRole("list", { name: "Just listed" }));
    const links = pile.getAllByRole("link");
    expect(links.map((link) => link.getAttribute("aria-label"))).toEqual([
      "Rail Pass, $5",
      "Temporum, $12.50",
      "Time Division, $10",
    ]);
    expect(links.map((link) => link.getAttribute("href"))).toEqual([
      "/listings/a",
      "/listings/b",
      "/listings/c",
    ]);
    expect(within(links[0]!).getByText("$5")).not.toBeNull();
    expect(within(links[1]!).queryByText("$12.50")).toBeNull();
    expect(within(links[2]!).getByText("$10")).not.toBeNull();
    expect(within(links[0]!).getByText("2–6 · 10+ min")).not.toBeNull();
  });

  test("a free game in the pile says Free", () => {
    listings = { data: [listing("a", "Rail Pass", 0)], isPending: false };
    render(<Hero />);
    const box = screen.getByRole("link", { name: "Rail Pass, Free" });
    expect(within(box).getByText("Free")).not.toBeNull();
  });

  test("the pile shows at most five listings", () => {
    listings = {
      data: Array.from({ length: 6 }, (_, i) => listing(`l${i}`, `Game ${i}`, 100)),
      isPending: false,
    };
    render(<Hero />);
    expect(
      within(screen.getByRole("list", { name: "Just listed" })).getAllByRole("link"),
    ).toHaveLength(5);
  });

  test("with no listings, the pile invites the first listing", () => {
    render(<Hero />);
    expect(screen.queryByRole("list", { name: "Just listed" })).toBeNull();
    expect(screen.getByText("Your game here")).not.toBeNull();
    expect(screen.getByRole("link", { name: "List a game" }).getAttribute("href")).toBe(
      "/add-listing",
    );
  });

  test("while listings load, the pile is a skeleton", () => {
    listings = { data: undefined, isPending: true };
    render(<Hero />);
    expect(screen.getByRole("status").textContent).toBe("Loading games");
    expect(screen.queryByRole("list", { name: "Just listed" })).toBeNull();
  });
});
