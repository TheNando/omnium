import { cleanup, fireEvent, render, screen, within } from "@testing-library/preact";
import { afterEach, describe, expect, test, vi } from "vite-plus/test";
import { FilterSidebar } from "./FilterSidebar";
import { emptyGamesFilters, type GamesFilterState, type ShopOption } from "./gamesFilters";

afterEach(cleanup);

const SHOPS: ShopOption[] = [
  { $id: "shop_2", name: "The Printed Meeple", city: "Portland" },
  { $id: "shop_1", name: "Dice Tower", city: "Salem" },
];

function renderSidebar(
  patch: Partial<GamesFilterState> = {},
  { shops = SHOPS, shopsPending = false }: { shops?: ShopOption[]; shopsPending?: boolean } = {},
) {
  const onChange = vi.fn();
  render(
    <FilterSidebar
      filters={{ ...emptyGamesFilters(), ...patch }}
      categories={[{ id: 1030, name: "Party Game" }]}
      mechanics={[{ id: 7, name: "Hand Management" }]}
      shops={shops}
      shopsPending={shopsPending}
      hasFilters={Object.keys(patch).length > 0}
      onChange={onChange}
      onClear={() => {}}
    />,
  );
  return onChange;
}

const pressed = (element: HTMLElement) => element.getAttribute("aria-pressed");
const group = (name: string) => screen.getByRole("group", { name });

describe("FilterSidebar", () => {
  test("token groups are named fieldsets of pressable tokens", () => {
    renderSidebar({ players: "6", time: "short" });
    const players = within(group("Players"));
    expect(players.getAllByRole("button")).toHaveLength(6);
    expect(pressed(players.getByRole("button", { name: "6 or more players" }))).toBe("true");
    expect(pressed(players.getByRole("button", { name: "2 players" }))).toBe("false");
    expect(
      pressed(within(group("Playtime")).getByRole("button", { name: "Under 30 minutes" })),
    ).toBe("true");
    expect(within(group("Complexity")).getAllByRole("button")).toHaveLength(3);
  });

  test("picking a token sets it; picking the pressed token clears it", () => {
    let onChange = renderSidebar();
    fireEvent.click(screen.getByRole("button", { name: "Light" }));
    expect(onChange).toHaveBeenCalledWith({ weight: "light" });
    cleanup();

    onChange = renderSidebar({ weight: "light" });
    fireEvent.click(screen.getByRole("button", { name: "Light" }));
    expect(onChange).toHaveBeenCalledWith({ weight: "" });
  });

  test("rating tokens set min_rating; Any clears it", () => {
    let onChange = renderSidebar();
    expect(pressed(screen.getByRole("button", { name: "Any rating" }))).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: "Rated 7 or higher" }));
    expect(onChange).toHaveBeenCalledWith({ minRating: "7" });
    cleanup();

    onChange = renderSidebar({ minRating: "7" });
    fireEvent.click(screen.getByRole("button", { name: "Any rating" }));
    expect(onChange).toHaveBeenCalledWith({ minRating: "" });
  });

  test("price inputs are labelled", () => {
    const onChange = renderSidebar();
    fireEvent.input(screen.getByRole("spinbutton", { name: "Maximum price in dollars" }), {
      target: { value: "20" },
    });
    expect(onChange).toHaveBeenCalledWith({ priceMax: "20" });
  });

  test("collapsible sections start open only when they hold an active filter", () => {
    renderSidebar({ categoryIds: [1030] });
    const details = (title: string) =>
      screen.getByText(title, { selector: "summary" }).parentElement;
    expect(details("Categories")).toHaveProperty("open", true);
    expect(details("Mechanics")).toHaveProperty("open", false);
    expect(details("BGG rating")).toHaveProperty("open", false);
    expect(details("Year published")).toHaveProperty("open", false);
  });

  describe("pickup shop", () => {
    const radios = () => within(group("Pickup shop")).getAllByRole("radio") as HTMLInputElement[];
    const radioName = (radio: HTMLElement) => radio.closest("label")?.textContent;

    test("lists Any shop, then the shops by name; Any is checked by default", () => {
      renderSidebar();
      expect(radios().map(radioName)).toEqual([
        "Any shop",
        "Dice Tower · Salem",
        "The Printed Meeple · Portland",
      ]);
      expect(radios().map((radio) => radio.checked)).toEqual([true, false, false]);
      expect(new Set(radios().map((radio) => radio.name)).size).toBe(1);
    });

    test("choosing a shop sets shopId; Any clears it", () => {
      let onChange = renderSidebar();
      fireEvent.click(screen.getByRole("radio", { name: /The Printed Meeple/ }));
      expect(onChange).toHaveBeenCalledWith({ shopId: "shop_2" });
      cleanup();

      onChange = renderSidebar({ shopId: "shop_2" });
      expect(screen.getByRole("radio", { name: /The Printed Meeple/ })).toHaveProperty(
        "checked",
        true,
      );
      fireEvent.click(screen.getByRole("radio", { name: "Any shop" }));
      expect(onChange).toHaveBeenCalledWith({ shopId: "" });
    });

    test("hidden when there are no shops", () => {
      renderSidebar({}, { shops: [] });
      expect(screen.queryByRole("group", { name: "Pickup shop" })).toBeNull();
    });

    test("shows a loading line while shops load", () => {
      renderSidebar({}, { shops: [], shopsPending: true });
      expect(within(group("Pickup shop")).getByText("Loading shops…")).toBeTruthy();
      expect(screen.queryAllByRole("radio", { name: "Any shop" })).toEqual([]);
    });

    test("a selected shop missing from the list stays selected so it can be cleared", () => {
      const onChange = renderSidebar({ shopId: "gone" }, { shops: [] });
      expect(radios().map(radioName)).toEqual(["Any shop", "Selected shop"]);
      expect(screen.getByRole("radio", { name: "Selected shop" })).toHaveProperty("checked", true);
      fireEvent.click(screen.getByRole("radio", { name: "Any shop" }));
      expect(onChange).toHaveBeenCalledWith({ shopId: "" });
    });
  });
});
