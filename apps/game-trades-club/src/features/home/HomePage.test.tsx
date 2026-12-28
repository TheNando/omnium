import { afterEach, beforeEach, describe, expect, test, vi } from "vite-plus/test";
import { cleanup, render, screen, within } from "@testing-library/preact";
import type { Shop } from "@omnium/schemas";
import type { ListingCardData } from "../../components/ListingCard";

type QueryState<T> = { data: T | undefined; isPending: boolean };
type ShopRow = Pick<Shop, "$id" | "name" | "city" | "state" | "latitude" | "longitude">;

let heroListings: QueryState<ListingCardData[]>;
let allListings: QueryState<ListingCardData[]>;
let shops: QueryState<ShopRow[]>;
let me: QueryState<{ id: string } | null>;

vi.mock("preact-iso", () => ({ useLocation: () => ({ route: vi.fn() }) }));
vi.mock("@omnium/appwrite", () => ({
  gtc: {
    listingThumbUrl: (id: string) => `https://img.test/listing/${id}`,
    gameThumbUrl: (id: string) => `https://img.test/game/${id}`,
  },
}));
vi.mock("@omnium/query", () => ({
  useHeroListings: () => heroListings,
  useListings: () => allListings,
  useShops: () => shops,
  useMe: () => me,
}));

const { HomePage } = await import("./HomePage");
const { mapPins } = await import("./PickupShopsCard");
const { importExampleRows } = await import("./BggImportCard");

const listing = (id: string, gameName: string, price = 500): ListingCardData => ({
  $id: id,
  gameName,
  rating: null,
  coverImageId: null,
  gameImageFileId: null,
  condition: "like_new",
  price,
  status: "open",
  minPlayers: 2,
  maxPlayers: 4,
  minPlaytime: 30,
  maxPlaytime: 60,
  weight: null,
});

const shop = (
  id: string,
  name: string,
  coords: [number, number] | null = [29.4, -98.5],
): ShopRow => ({
  $id: id,
  name,
  city: "San Antonio",
  state: "TX",
  latitude: coords?.[0] ?? null,
  longitude: coords?.[1] ?? null,
});

const freshSection = () =>
  screen.getByRole("heading", { level: 2, name: "Fresh on the shelf" }).closest("section")!;

describe("<HomePage />", () => {
  beforeEach(() => {
    heroListings = { data: [], isPending: false };
    allListings = { data: [], isPending: false };
    shops = { data: [], isPending: false };
    me = { data: null, isPending: false };
  });

  afterEach(() => cleanup());

  test("with no listings, Fresh on the shelf invites the first sale", () => {
    render(<HomePage />);
    const fresh = within(freshSection());
    expect(fresh.getByText("Nothing on the shelf yet")).not.toBeNull();
    expect(fresh.getByRole("link", { name: "Sell a game" }).getAttribute("href")).toBe(
      "/add-listing",
    );
    expect(fresh.queryByRole("list")).toBeNull();
  });

  test("shows the four newest of six hero listings and the Browse total", () => {
    heroListings = {
      data: Array.from({ length: 6 }, (_, i) => listing(`l${i}`, `Game ${i}`)),
      isPending: false,
    };
    allListings = {
      data: Array.from({ length: 14 }, (_, i) => listing(`a${i}`, `All ${i}`)),
      isPending: false,
    };
    render(<HomePage />);
    const fresh = within(freshSection());
    expect(fresh.getAllByRole("heading", { level: 3 }).map((h) => h.textContent)).toEqual([
      "Game 0",
      "Game 1",
      "Game 2",
      "Game 3",
    ]);
    expect(fresh.getByRole("link", { name: "Browse all 14 games" }).getAttribute("href")).toBe(
      "/browse",
    );
  });

  test("while loading, shows skeleton cards and a plain Browse link", () => {
    heroListings = { data: undefined, isPending: true };
    allListings = { data: undefined, isPending: true };
    render(<HomePage />);
    const fresh = within(freshSection());
    expect(fresh.getByRole("status").textContent).toBe("Loading fresh listings");
    expect(fresh.getByRole("link", { name: "Browse all games" })).not.toBeNull();
  });

  test("How it works has the #how anchor and three steps", () => {
    render(<HomePage />);
    const how = screen.getByRole("heading", { name: /three moves/ }).closest("section")!;
    expect(how.id).toBe("how");
    expect(within(how).getAllByRole("listitem")).toHaveLength(3);
  });

  test("the BGG button sends signed-out visitors through sign-in", () => {
    render(<HomePage />);
    expect(screen.getByRole("link", { name: "Link your BGG account" }).getAttribute("href")).toBe(
      "/sign-in?returnTo=%2Fimport%2Fbgg",
    );
  });

  test("the BGG button goes straight to the import when signed in", () => {
    me = { data: { id: "u1" }, isPending: false };
    render(<HomePage />);
    expect(screen.getByRole("link", { name: "Link your BGG account" }).getAttribute("href")).toBe(
      "/import/bgg",
    );
  });

  test("the example import list is an image built from real listing names", () => {
    heroListings = {
      data: [listing("a", "Rail Pass", 500), listing("b", "Temporum", 1250), listing("c", "Hive")],
      isPending: false,
    };
    render(<HomePage />);
    const example = screen.getByRole("img", { name: "Example import list" });
    expect(example.textContent).toContain("Rail PassLike New · $5");
    expect(example.textContent).toContain("TemporumLike New · $12.50");
    expect(example.textContent).toContain("HiveSet a price");
  });

  test("example rows fall back to generic placeholders without listings", () => {
    const rows = importExampleRows([listing("a", "Rail Pass")]);
    expect(rows.map((row) => [row.name, row.detail, row.done])).toEqual([
      ["Rail Pass", "Like New · $5", true],
      ["One that never hits the table", "Set a price", false],
      ["Your next game", "Set a price", false],
    ]);
  });

  test("a free game in the example rows says Free", () => {
    expect(importExampleRows([listing("a", "Rail Pass", 0)])[0]!.detail).toBe("Like New · Free");
  });

  test("with no shops, says so and keeps the become-a-pickup-spot line", () => {
    render(<HomePage />);
    expect(screen.getByText("No pickup shops yet.")).not.toBeNull();
    expect(screen.queryByRole("link", { name: "See all shops on the map" })).toBeNull();
    expect(screen.getByRole("link", { name: "Become a pickup spot" }).getAttribute("href")).toBe(
      "/shops",
    );
  });

  test("a single shop shows its name and city", () => {
    shops = { data: [shop("s1", "The Printed Meeple")], isPending: false };
    render(<HomePage />);
    expect(screen.getByText("The Printed Meeple")).not.toBeNull();
    expect(screen.getByText("San Antonio, TX")).not.toBeNull();
    expect(
      screen.getByRole("link", { name: "See all shops on the map" }).getAttribute("href"),
    ).toBe("/shops");
  });

  test("several shops are listed, up to three", () => {
    shops = {
      data: ["A", "B", "C", "D"].map((name) => shop(name, `Shop ${name}`)),
      isPending: false,
    };
    render(<HomePage />);
    const list = within(screen.getByRole("list", { name: "Pickup shops" }));
    expect(list.getAllByRole("listitem").map((li) => li.textContent)).toEqual([
      "Shop ASan Antonio, TX",
      "Shop BSan Antonio, TX",
      "Shop CSan Antonio, TX",
    ]);
  });
});

describe("mapPins", () => {
  test("centers a lone shop and skips shops without coordinates", () => {
    expect(mapPins([shop("a", "A"), shop("b", "B", null)])).toEqual([{ id: "a", x: 50, y: 62.5 }]);
  });

  test("spreads shops across the box with north up, at most five", () => {
    const pins = mapPins([
      shop("nw", "NW", [30, -99]),
      shop("se", "SE", [29, -98]),
      ...["c", "d", "e", "f"].map((id) => shop(id, id, [29.5, -98.5])),
    ]);
    expect(pins).toHaveLength(5);
    expect(pins[0]).toEqual({ id: "nw", x: 10, y: 40 });
    expect(pins[1]).toEqual({ id: "se", x: 90, y: 85 });
  });
});
