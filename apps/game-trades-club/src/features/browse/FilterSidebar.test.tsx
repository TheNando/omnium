import { cleanup, fireEvent, render, screen, within } from "@testing-library/preact";
import { afterEach, describe, expect, test, vi } from "vite-plus/test";
import { FilterSidebar } from "./FilterSidebar";
import { emptyGamesFilters, type GamesFilterState } from "./gamesFilters";

afterEach(cleanup);

function renderSidebar(patch: Partial<GamesFilterState> = {}) {
  const onChange = vi.fn();
  render(
    <FilterSidebar
      filters={{ ...emptyGamesFilters(), ...patch }}
      categories={[{ id: 1030, name: "Party Game" }]}
      mechanics={[{ id: 7, name: "Hand Management" }]}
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
});
