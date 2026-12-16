import { afterEach, beforeEach, describe, expect, test, vi } from "vite-plus/test";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/preact";

const importTrades = vi.fn();

const trades = [
  {
    gameId: "5",
    name: "Acquire",
    year: 1964,
    imageUrl: null,
    comment: "Mint, sleeved",
    alreadyListed: false,
  },
  { gameId: "13", name: "Catan", year: 1995, imageUrl: null, comment: null, alreadyListed: true },
  {
    gameId: "822",
    name: "Carcassonne",
    year: 2000,
    imageUrl: null,
    comment: null,
    alreadyListed: false,
  },
];

vi.mock("@omnium/query", () => ({
  useMe: () => ({ data: { id: "user-1", email: "u@example.com", name: "User" }, isPending: false }),
  useBggAccount: () => ({
    data: { $id: "user-1", username: "jane", ownedCount: 10, forTradeCount: 3, syncedAt: null },
    isPending: false,
    isError: false,
  }),
  useBggTrades: () => ({ data: trades, isPending: false, isError: false }),
  useImportBggTrades: () => ({
    mutateAsync: importTrades,
    isPending: false,
    progress: { done: 0, total: 0 },
  }),
}));

const { BggImportPage } = await import("./BggImportPage");

describe("<BggImportPage />", () => {
  beforeEach(() => {
    importTrades
      .mockReset()
      .mockImplementation(async (items: { gameId: string }[]) =>
        items.map((item) =>
          item.gameId === "822"
            ? { gameId: item.gameId, ok: false, message: "Game not found" }
            : { gameId: item.gameId, ok: true },
        ),
      );
  });

  afterEach(() => cleanup());

  test("already-listed games can't be selected and the rest start selected", async () => {
    render(<BggImportPage />);
    const catan = (await screen.findByLabelText("Import Catan (1995)")) as HTMLInputElement;
    expect(catan.disabled).toBe(true);
    expect(catan.checked).toBe(false);
    expect(screen.getByText("Already listed")).not.toBeNull();
    expect((screen.getByLabelText("Import Acquire (1964)") as HTMLInputElement).checked).toBe(true);
    expect(
      (screen.getByLabelText("Description for Acquire (1964)") as HTMLTextAreaElement).value,
    ).toBe("Mint, sleeved");
  });

  test("needs a price on every selected game before importing", async () => {
    render(<BggImportPage />);
    const submit = await screen.findByRole("button", { name: /Import 2 games/ });
    expect((submit as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText("Enter a price for 2 selected games.")).not.toBeNull();
  });

  test("applies condition and price to selected games and imports them", async () => {
    render(<BggImportPage />);
    await screen.findByLabelText("Import Acquire (1964)");
    fireEvent.input(screen.getByLabelText("Condition for selected"), {
      target: { value: "like_new" },
    });
    fireEvent.input(screen.getByLabelText("Price for selected ($)"), { target: { value: "20" } });
    fireEvent.click(screen.getByRole("button", { name: "Apply to selected" }));
    fireEvent.input(screen.getByLabelText("Price ($) for Carcassonne (2000)"), {
      target: { value: "15" },
    });
    fireEvent.submit(screen.getByRole("button", { name: /Import 2 games/ }).closest("form")!);

    await waitFor(() => expect(importTrades).toHaveBeenCalledTimes(1));
    expect(importTrades).toHaveBeenCalledWith([
      {
        gameId: "5",
        condition: "like_new",
        price: 2000,
        status: "open",
        description: "Mint, sleeved",
        preferredShopId: null,
      },
      {
        gameId: "822",
        condition: "like_new",
        price: 1500,
        status: "open",
        description: "",
        preferredShopId: null,
      },
    ]);
    await screen.findByText("Imported 1 game. 1 failed; fix or retry them below.");
    expect(screen.getByText("Game not found")).not.toBeNull();
    expect(screen.getByText("Imported")).not.toBeNull();
    expect((screen.getByLabelText("Import Carcassonne (2000)") as HTMLInputElement).checked).toBe(
      true,
    );
  });
});
