import { afterEach, describe, expect, test, vi } from "vite-plus/test";
import { cleanup, render, screen } from "@testing-library/preact";

vi.mock("@omnium/appwrite", () => ({
  gtc: {
    listingThumbUrl: (id: string) => `https://img.test/listing/${id}`,
    gameThumbUrl: (id: string) => `https://img.test/game/${id}`,
  },
}));

const { ListingCard, ListingPreview } = await import("./ListingCard");
type ListingCardData = import("./ListingCard").ListingCardData;

const base: ListingCardData = {
  $id: "l1",
  gameName: "Catan",
  rating: 7.84,
  coverImageId: null,
  gameImageFileId: null,
  condition: "like_new",
  price: 2000,
  status: "open",
  minPlayers: 3,
  maxPlayers: 4,
  minPlaytime: 60,
  maxPlaytime: 120,
  weight: 2.3,
};

const renderCard = (
  overrides: Partial<ListingCardData> = {},
  { index, unread }: { index?: number; unread?: boolean } = {},
) => render(<ListingCard listing={{ ...base, ...overrides }} index={index} unread={unread} />);

describe("<ListingCard />", () => {
  afterEach(() => cleanup());

  test("links to the listing and shows the name, price, rating and stats", () => {
    renderCard();
    const link = screen.getByRole("link");
    expect(link.getAttribute("href")).toBe("/listings/l1");
    expect(screen.getByRole("heading", { level: 3, name: "Catan" })).toBeTruthy();
    expect(screen.getByText("$20")).toBeTruthy();
    expect(screen.getByTitle("BoardGameGeek rating").textContent).toBe("BGG 7.8");
    expect(screen.getAllByRole("listitem").map((li) => li.textContent)).toEqual([
      "Players: 3–4",
      "Playtime: 60–120 min",
      "Complexity: Medium",
    ]);
  });

  test("shows a price of 0 as Free", () => {
    renderCard({ price: 0 });
    expect(screen.getByText("Free")).toBeTruthy();
    expect(screen.queryByText("$0")).toBeNull();
  });

  test("the link's text starts with the game name, before the cover badges", () => {
    renderCard({ status: "pending" });
    expect(screen.getByRole("link").textContent).toMatch(/^Catan\$20/);
  });

  test("without an image, shows the hidden initial and no img", () => {
    const { container } = renderCard();
    expect(container.querySelector("img")).toBeNull();
    const initial = screen.getByText("C");
    expect(initial.getAttribute("aria-hidden")).toBe("true");
  });

  test("prefers the listing photo over the game image", () => {
    const { container } = renderCard({ coverImageId: "c1", gameImageFileId: "g1" });
    const img = container.querySelector("img")!;
    expect(img.getAttribute("src")).toBe("https://img.test/listing/c1");
    expect(img.getAttribute("alt")).toBe("");
    expect(screen.queryByText("C")).toBeNull();
  });

  test("falls back to the game image", () => {
    const { container } = renderCard({ gameImageFileId: "g1" });
    expect(container.querySelector("img")!.getAttribute("src")).toBe("https://img.test/game/g1");
  });

  test("hides the rating badge when there is no rating", () => {
    renderCard({ rating: null });
    expect(screen.queryByTitle("BoardGameGeek rating")).toBeNull();
  });

  test("omits missing stats and the whole row when all are missing", () => {
    renderCard({ minPlayers: null, maxPlayers: null, weight: 0 });
    expect(screen.getAllByRole("listitem").map((li) => li.textContent)).toEqual([
      "Playtime: 60–120 min",
      "Complexity: Unrated",
    ]);
    cleanup();

    renderCard({
      minPlayers: null,
      maxPlayers: null,
      minPlaytime: null,
      maxPlaytime: null,
      weight: null,
    });
    expect(screen.queryByRole("list")).toBeNull();
  });

  test("shows status and unread badges only when relevant", () => {
    renderCard();
    expect(screen.getByText("Like New")).toBeTruthy();
    expect(screen.queryByText("Pending")).toBeNull();
    expect(screen.queryByText("Unread")).toBeNull();
    cleanup();

    renderCard({ status: "pending" }, { unread: true });
    expect(screen.getByText("Pending")).toBeTruthy();
    expect(screen.getByTitle("Unread messages").textContent).toBe("Unread");
    cleanup();

    renderCard({ status: "complete" });
    expect(screen.getByText("Traded")).toBeTruthy();
  });

  test("cycles the cover color by index", () => {
    const coverClass = (index: number) => {
      const { container } = renderCard({}, { index: index });
      const cls = container.querySelector(".halftone-circle")!.className;
      cleanup();
      return cls;
    };
    expect(coverClass(0)).toContain("bg-flame");
    expect(coverClass(1)).toContain("bg-sun");
    expect(coverClass(2)).toContain("bg-ink text-sun");
    expect(coverClass(3)).toContain("bg-sea");
    expect(coverClass(4)).toContain("bg-flame");
  });
});

describe("<ListingPreview />", () => {
  afterEach(() => cleanup());

  test("shows placeholders until something is entered, and never links", () => {
    render(<ListingPreview game={null} condition={null} price={null} photo={null} />);
    expect(screen.queryByRole("link")).toBeNull();
    expect(screen.getByRole("heading", { name: "Your game" })).toBeTruthy();
    expect(screen.getByText("$–")).toBeTruthy();
    expect(screen.getByText("Pick a game to see its details")).toBeTruthy();
  });

  test("shows the game with its box art, condition and price", () => {
    const game = { ...base, $id: "g1", name: "Catan", year: 1995, imageFileId: "art" };
    const { container } = render(
      <ListingPreview game={game} condition="fair" price={0} photo={null} />,
    );
    expect(screen.getByRole("heading", { name: "Catan" })).toBeTruthy();
    expect(screen.getByText("Fair")).toBeTruthy();
    expect(screen.getByText("Free")).toBeTruthy();
    expect(screen.getByTitle("BoardGameGeek rating").textContent).toBe("BGG 7.8");
    expect(container.querySelector("img")!.getAttribute("src")).toBe("https://img.test/game/art");
  });
});
