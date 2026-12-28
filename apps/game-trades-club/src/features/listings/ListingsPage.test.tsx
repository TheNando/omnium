import { afterEach, describe, expect, test, vi } from "vite-plus/test";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/preact";
import { LocationProvider } from "preact-iso";

const refetch = vi.fn();
let query: { data: unknown; isPending: boolean; isError: boolean };

vi.mock("@omnium/appwrite", () => ({
  gtc: {
    listingImageUrl: (id: string) => `photo-${id}`,
    listingThumbUrl: (id: string) => `thumb-${id}`,
    gameImageUrl: (id: string) => `box-${id}`,
    gameThumbUrl: (id: string) => `box-thumb-${id}`,
  },
}));
vi.mock("@omnium/query", () => ({
  useMe: () => ({ data: me }),
  useAddListingImage: () => ({}),
  useShops: () => ({ data: [] }),
  useListing: () => ({ ...query, refetch }),
  useGtcAction: () => ({ mutateAsync: vi.fn() }),
  useListingThreads: () => ({ isPending: true }),
  useListings: () => ({}),
  useExistingConversation: () => ({}),
  GtcActionError: Error,
  useFilterOptions: () => ({
    data: { categories: [{ id: 1, name: "Card Game" }], mechanics: [] },
  }),
}));

let me: { id: string } | null = null;

const { ListingsPage } = await import("./ListingsPage");

const listing = {
  $id: "l1",
  $createdAt: "2026-12-01T00:00:00.000Z",
  userId: "u1",
  gameId: "162263",
  gameName: "Temporum",
  gameImageFileId: "g1",
  description: null,
  condition: "new",
  price: 1500,
  status: "open",
  minPlayers: 2,
  maxPlayers: 5,
  minPlaytime: null,
  maxPlaytime: null,
  weight: 2.19,
  rating: null,
  categoryIds: [1],
  mechanicIds: [],
  images: [] as unknown[],
  seller: null,
  preferredShop: null,
};

const show = (state: Partial<typeof query>) => {
  query = { data: undefined, isPending: false, isError: false, ...state };
  render(<ListingsPage id="l1" />);
};

describe("<ListingsPage />", () => {
  afterEach(cleanup);

  test("shows only the stats and tags it knows", () => {
    show({ data: listing });
    expect(screen.getByText("Players")).toBeTruthy();
    expect(screen.getByText("2.19 of 5")).toBeTruthy();
    expect(screen.queryByText("Playtime")).toBeNull();
    expect(screen.queryByText("BGG rating")).toBeNull();
    expect(screen.queryByText("Mechanics")).toBeNull();
    expect(screen.getByRole("link", { name: "Card Game" }).getAttribute("href")).toBe(
      "/browse?category=1",
    );
    expect(screen.getByAltText("Temporum box art")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Show box art" })).toBeNull();
    expect(document.title).toBe("Temporum — Game Trades Club");
  });

  test("puts seller photos before the box art", () => {
    show({ data: { ...listing, images: [{ $id: "i1", fileId: "f1" }] } });
    expect(screen.getByAltText("Temporum, seller photo 1")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Show box art" }));
    expect(screen.getByAltText("Temporum box art")).toBeTruthy();
  });

  test("tells a missing listing from one that failed to load", () => {
    show({ data: null });
    expect(screen.getByRole("heading", { name: "We can't find that listing" })).toBeTruthy();
    cleanup();
    show({ isError: true });
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(refetch).toHaveBeenCalled();
  });

  test("a link can open it for editing, for the owner only", async () => {
    history.replaceState(null, "", "/listings/l1?edit");
    query = { data: listing, isPending: false, isError: false };
    const page = (
      <LocationProvider>
        <ListingsPage id="l1" />
      </LocationProvider>
    );
    render(page);
    expect(screen.queryByText("Add photo")).toBeNull();
    expect(screen.queryByRole("button", { name: "Cancel" })).toBeNull();
    cleanup();

    me = { id: "u1" };
    render(page);
    expect(screen.getByText("Add photo")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByText("Add photo")).toBeNull());
    expect(location.pathname + location.search).toBe("/listings/l1");
    me = null;
  });

  test("announces loading", () => {
    show({ isPending: true });
    expect(screen.getByRole("status").textContent).toContain("Loading listing");
  });
});
