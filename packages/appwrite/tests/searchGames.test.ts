import { expect, test, vi } from "vite-plus/test";

const listRows = vi.fn();
vi.mock("../src/client.ts", () => ({ appwrite: () => ({ tables: { listRows } }) }));

const { searchGames } = await import("../src/gtc.ts");

test("searchGames asks for the box art and card stats, and lists each game once", async () => {
  const game = {
    $id: "162263",
    name: "Temporum",
    year: 2014,
    minPlayers: 2,
    maxPlayers: 5,
    minPlaytime: 35,
    maxPlaytime: 35,
    rating: 6.3,
    weight: 2.19,
    imageFileId: "art",
  };
  // The prefix and the substring query both find it.
  listRows.mockResolvedValue({ rows: [game] });
  expect(await searchGames("tempo")).toEqual([game]);
  const select = JSON.parse(listRows.mock.calls[0]![0].queries[0]);
  expect(select.method).toBe("select");
  expect(select.values.toSorted()).toEqual(Object.keys(game).toSorted());
});
