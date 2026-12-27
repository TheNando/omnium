import { afterEach, describe, expect, test, vi } from "vite-plus/test";
import { cleanup, render, screen } from "@testing-library/preact";

vi.mock("@omnium/query", () => ({}));
vi.mock("./BuyCard", () => ({ BuyCard: () => null }));

const { ListingSummary } = await import("./ListingSummary");

const shop = {
  $id: "s1",
  name: "The Printed Meeple",
  address: "13032 Nacogdoches Rd",
  city: "San Antonio",
  state: "TX",
  zip: "78217",
  websiteUrl: "http://shop.test/",
  latitude: 29.55,
  longitude: -98.4,
};
const listing = {
  $createdAt: "2026-12-01T00:00:00.000Z",
  userId: "seller",
  gameName: "Temporum",
  gameYear: 2014,
  condition: "new",
  price: 1500,
  status: "open",
  seller: null,
  preferredShop: shop as object | null,
};

const show = (changes: Partial<typeof listing> = {}, isOwner = false) =>
  render(
    <ListingSummary
      listing={{ ...listing, ...changes } as never}
      sellerLabel="Nando"
      isOwner={isOwner}
      me={null}
    />,
  ).container;
const href = (name: string) => screen.getByRole("link", { name }).getAttribute("href");
const HINT = /The seller suggested this spot/;

describe("pickup shop on a listing", () => {
  afterEach(cleanup);

  test("shows the shop with a pin map and its links", () => {
    const container = show();
    expect(screen.getByRole("heading", { name: "Preferred pickup shop" })).toBeTruthy();
    expect(screen.getByText("The Printed Meeple")).toBeTruthy();
    expect(screen.getByText("San Antonio, TX 78217")).toBeTruthy();
    expect(container.querySelector(".map-grid")).toBeTruthy();
    expect(container.querySelector(".leaflet-container")).toBeNull();
    expect(href("Open in Google Maps")).toBe(
      "https://www.google.com/maps/search/?api=1&query=29.55,-98.4",
    );
    expect(href("Shop website")).toBe("http://shop.test/");
    expect(screen.getByText(HINT)).toBeTruthy();
  });

  test("without coordinates, keeps the address and searches the map for it", () => {
    const container = show({ preferredShop: { ...shop, latitude: null, longitude: null } });
    expect(container.querySelector(".map-grid")).toBeNull();
    expect(screen.getByText("13032 Nacogdoches Rd")).toBeTruthy();
    expect(new URL(href("Open in Google Maps")!).searchParams.get("query")).toBe(
      "The Printed Meeple, 13032 Nacogdoches Rd, San Antonio, TX, 78217",
    );
  });

  test("leaves out a missing address and website", () => {
    show({ preferredShop: { ...shop, address: null, websiteUrl: null } });
    expect(screen.getByText("San Antonio, TX 78217")).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Shop website" })).toBeNull();
  });

  test("is hidden when the seller chose no shop", () => {
    show({ preferredShop: null });
    expect(screen.queryByText("Preferred pickup shop")).toBeNull();
  });

  test("only suggests proposing another spot to a buyer who still can", () => {
    show({}, true);
    expect(screen.getByText("The Printed Meeple")).toBeTruthy();
    expect(screen.queryByText(HINT)).toBeNull();
    cleanup();
    show({ status: "complete" });
    expect(screen.queryByText(HINT)).toBeNull();
  });
});
