import { afterEach, beforeEach, describe, expect, test, vi } from "vite-plus/test";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/preact";

const createListing = vi.fn();
const addImage = vi.fn();
const refetch = vi.fn();
let me: { data: unknown; isPending: boolean };
let search: { data?: unknown[]; isFetching: boolean; isError: boolean };

class GtcActionError extends Error {}

vi.mock("@omnium/appwrite", () => ({
  gtc: { gameThumbUrl: (id: string) => `box-${id}`, listingThumbUrl: (id: string) => id },
}));
vi.mock("@omnium/query", () => ({
  useMe: () => me,
  useShops: () => ({ data: [{ $id: "s1", name: "Dragon's Lair", city: "Austin", state: "TX" }] }),
  useGames: (q: string) =>
    q.length >= 2
      ? { ...search, refetch }
      : { data: undefined, isFetching: false, isError: false, refetch },
  useGtcAction: () => ({ mutateAsync: createListing }),
  useAddListingImage: () => ({ mutateAsync: addImage }),
  GtcActionError,
}));

const { AddListingPage } = await import("./AddListingPage");

const game = (id: string, name: string, year: number | null, more: object = {}) => ({
  $id: id,
  name,
  year,
  minPlayers: 2,
  maxPlayers: 5,
  minPlaytime: 35,
  maxPlaytime: 35,
  rating: 6.3,
  weight: 2.19,
  imageFileId: null,
  ...more,
});
const GAMES = [
  game("1", "Temporum", 2014, { imageFileId: "art" }),
  game("2", "Temporum: Alternate Realities", 2017),
  game("3", "Tempo", null),
];

const field = () => screen.getByRole<HTMLInputElement>("combobox", { name: "Game name" });
const price = () => screen.getByLabelText<HTMLInputElement>("Your price");
const radio = (name: string) => screen.getByRole<HTMLInputElement>("radio", { name });
const button = (name: string) => screen.getByRole<HTMLButtonElement>("button", { name });
const type = (element: HTMLElement, value: string) =>
  fireEvent.input(element, { target: { value } });
const key = (name: string) => fireEvent.keyDown(field(), { key: name });
const submit = () => fireEvent.submit(screen.getByRole("form", { name: "Sell a game" }));
const describedBy = (element: HTMLElement) =>
  document.getElementById(element.getAttribute("aria-describedby")!)!.textContent;
const announced = () => screen.getAllByRole("status").map((status) => status.textContent);
/** The highlighted result, which has to be the one the field points at. */
const expectActive = (name: string) =>
  expect(screen.getByRole("option", { name, selected: true }).id).toBe(
    field().getAttribute("aria-activedescendant"),
  );
/** Focus moves once the new buttons are there. */
const expectFocus = (name: string) =>
  waitFor(() => expect(document.activeElement).toBe(button(name)));

async function find(text = "tempo") {
  type(field(), text);
  await screen.findByRole("listbox", { name: "Games" });
}
async function pickGame() {
  await find();
  fireEvent.click(screen.getByRole("option", { name: "Temporum 2014" }));
}
async function fill() {
  render(<AddListingPage />);
  await pickGame();
  fireEvent.click(radio("Good"));
  type(price(), "15");
}
const pickPhotos = (...names: string[]) =>
  fireEvent.change(screen.getByLabelText("Add photos"), {
    target: { files: names.map((name) => new File([name], name, { type: "image/png" })) },
  });

beforeEach(() => {
  me = { data: { id: "user-1" }, isPending: false };
  search = { data: GAMES, isFetching: false, isError: false };
  createListing.mockReset().mockResolvedValue("listing-1");
  addImage.mockReset().mockResolvedValue("image-1");
  refetch.mockReset();
});
afterEach(cleanup);

describe("<AddListingPage />", () => {
  test("asks signed-out people to sign in, and brings them back", () => {
    me = { data: null, isPending: false };
    render(<AddListingPage />);
    expect(screen.getByRole("heading", { name: "Sign in to sell a game" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Sign in" }).getAttribute("href")).toBe(
      "/sign-in?returnTo=%2Fadd-listing",
    );
    expect(screen.queryByRole("form")).toBeNull();
  });

  test("shows neither the form nor the sign-in card until it knows who this is", () => {
    me = { data: undefined, isPending: true };
    render(<AddListingPage />);
    expect(announced()).toEqual(["Checking your sign-in…"]);
    expect(screen.queryByRole("form")).toBeNull();
    expect(screen.queryByRole("link", { name: "Sign in" })).toBeNull();
  });

  test("points to the BGG import", () => {
    render(<AddListingPage />);
    for (const name of ["Import from BGG", "Import your BGG For Trade list"]) {
      expect(screen.getByRole("link", { name }).getAttribute("href")).toBe("/import/bgg");
    }
  });
});

describe("finding the game", () => {
  test("waits for two letters", () => {
    render(<AddListingPage />);
    type(field(), "t");
    expect(describedBy(field())).toBe("Type at least 2 letters, then pick your game.");
    expect(field().getAttribute("aria-expanded")).toBe("false");
  });

  test("the keyboard moves through the results and picks one", async () => {
    render(<AddListingPage />);
    await find();
    expect(field().getAttribute("aria-expanded")).toBe("true");
    expect(announced()[0]).toMatch(/^3 games found\./);
    expectActive("Temporum 2014");
    key("ArrowUp");
    expectActive("Tempo");
    key("ArrowDown");
    key("ArrowDown");
    expectActive("Temporum: Alternate Realities 2017");
    key("Enter");

    expect(createListing).not.toHaveBeenCalled();
    expect(screen.queryByRole("combobox", { name: "Game name" })).toBeNull();
    expect(announced()[0]).toBe("Temporum: Alternate Realities picked.");
    expect(document.activeElement).toBe(button("Change game"));

    fireEvent.click(button("Change game"));
    expect(field().value).toBe("");
    expect(document.activeElement).toBe(field());
  });

  test("Escape closes the results and an arrow opens them again", async () => {
    render(<AddListingPage />);
    await find();
    key("Escape");
    expect(screen.queryByRole("listbox")).toBeNull();
    expect(field().value).toBe("tempo");
    key("ArrowDown");
    expectActive("Temporum 2014");
  });

  test("shows box art, or the first letter without any", async () => {
    render(<AddListingPage />);
    await find();
    const [first, second] = screen.getAllByRole("option");
    expect(first!.querySelector("img")!.getAttribute("src")).toBe("box-art");
    expect(second!.querySelector("img")).toBeNull();
    expect(second!.querySelector("[aria-hidden]")!.textContent).toBe("T");
  });

  test("says it's searching, and Enter doesn't send the form meanwhile", () => {
    search = { isFetching: true, isError: false };
    render(<AddListingPage />);
    type(field(), "tempo");
    expect(announced()[0]).toBe("Searching…");
    const enter = new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true });
    fireEvent(field(), enter);
    expect(enter.defaultPrevented).toBe(true);
  });

  test("says when nothing matches", async () => {
    search.data = [];
    render(<AddListingPage />);
    type(field(), " temporun ");
    await waitFor(() =>
      expect(announced()[0]).toBe(
        "No games match “temporun”. Check the spelling or try fewer words.",
      ),
    );
    expect(describedBy(field())).toBe(announced()[0]);
  });

  test("a search that didn't load can be tried again", async () => {
    search = { isFetching: false, isError: true };
    render(<AddListingPage />);
    type(field(), "tempo");
    fireEvent.click(await screen.findByRole("button", { name: "Try again" }));
    expect(announced()[0]).toBe("The search didn't load.");
    expect(field().getAttribute("aria-invalid")).toBe("true");
    expect(refetch).toHaveBeenCalledOnce();
    expect(document.activeElement).toBe(field());
  });
});

describe("listing it", () => {
  test("starts without a condition, and explains each one", () => {
    render(<AddListingPage />);
    const group = screen.getByRole("group", { name: "What condition is it in?" });
    expect(group.querySelector(":checked")).toBeNull();
    expect(describedBy(group)).toBe("Pick the closest match.");
    fireEvent.click(radio("Like New"));
    expect(radio("Like New").checked).toBe(true);
    expect(describedBy(group)).toBe("Played a little, with no wear to notice.");
  });

  test("says what's missing and goes to the first one", async () => {
    render(<AddListingPage />);
    submit();
    expect(screen.getByRole("alert").textContent).toBe(
      "Still needed: a game, a condition, a price.",
    );
    expect(document.activeElement).toBe(field());
    expect(describedBy(field())).toBe("Pick your game from the list.");
    expect(screen.getByText("Choose a condition.")).toBeTruthy();
    expect(describedBy(price())).toBe("Enter a whole dollar amount.");

    await pickGame();
    submit();
    expect(screen.getByRole("alert").textContent).toBe("Still needed: a condition, a price.");
    expect(document.activeElement).toBe(radio("New"));

    fireEvent.click(radio("Good"));
    submit();
    expect(document.activeElement).toBe(price());

    type(price(), "15");
    expect(screen.queryByRole("alert")).toBeNull();
    expect(createListing).not.toHaveBeenCalled();
  });

  test.each([
    ["12.50", "Enter a whole dollar amount."],
    ["-5", "Enter a whole dollar amount."],
    ["100001", "Enter $100,000 or less."],
  ])("won't list it for %s", async (typed, reason) => {
    await fill();
    type(price(), typed);
    expect(describedBy(price())).toBe(reason);
    expect(price().getAttribute("aria-invalid")).toBe("true");
    submit();
    expect(screen.getByRole("alert").textContent).toBe("Still needed: a price.");
    expect(document.activeElement).toBe(price());
    expect(createListing).not.toHaveBeenCalled();
  });

  test("sends everything, in cents, then starts over", async () => {
    await fill();
    fireEvent.change(screen.getByLabelText("Pickup shop (optional)"), { target: { value: "s1" } });
    type(screen.getByLabelText("Description (optional)"), " Sleeved. ");
    expect(button("List it for $15")).toBeTruthy();
    submit();
    expect(createListing).toHaveBeenCalledExactlyOnceWith({
      action: "createListing",
      listing: {
        gameId: "1",
        condition: "good",
        price: 1500,
        description: "Sleeved.",
        preferredShopId: "s1",
        status: "open",
      },
    });
    await waitFor(() => expect(announced()).toContain("Listing created successfully."));
    expect(field().value).toBe("");
    expect(radio("Good").checked).toBe(false);
    expect(price().value).toBe("");
    expect(screen.queryByRole("alert")).toBeNull();
    await expectFocus("List this game");
  });

  test("Free saves a price of 0 and keeps the typed price for later", async () => {
    await fill();
    fireEvent.click(radio("Free"));
    expect(screen.queryByLabelText("Your price")).toBeNull();
    fireEvent.click(radio("A price"));
    expect(price().value).toBe("15");
    fireEvent.click(radio("Free"));
    expect(button("List it for free")).toBeTruthy();
    submit();
    expect(createListing.mock.lastCall![0].listing).toMatchObject({
      price: 0,
      preferredShopId: null,
    });
    await screen.findByText("Listing created successfully.");
  });

  test("a typed 0 counts as free", async () => {
    await fill();
    type(price(), "0");
    expect(describedBy(price())).toBe("This lists it as free.");
    expect(button("List it for free")).toBeTruthy();
    submit();
    expect(createListing.mock.lastCall![0].listing.price).toBe(0);
    await screen.findByText("Listing created successfully.");
  });

  test("previews the card as it's filled in", async () => {
    render(<AddListingPage />);
    const preview = screen.getByRole("region", { name: "What buyers will see" });
    expect(preview.textContent).toContain("Your game");
    expect(preview.textContent).toContain("$–");
    await pickGame();
    fireEvent.click(radio("Fair"));
    type(price(), "15");
    expect(preview.textContent).toMatch(/Temporum\$15.*Fair/);
    fireEvent.click(radio("Free"));
    expect(preview.textContent).toContain("TemporumFree");
  });

  test("can't be changed or sent twice while it's saving", async () => {
    let save!: (id: string) => void;
    createListing.mockReturnValue(new Promise<string>((resolve) => (save = resolve)));
    await fill();
    submit();
    expect(
      (await screen.findByRole<HTMLButtonElement>("button", { name: "Listing it…" })).disabled,
    ).toBe(true);
    expect(price().closest("fieldset[disabled]")).not.toBeNull();
    submit();
    expect(createListing).toHaveBeenCalledOnce();
    save("listing-1");
    await screen.findByText("Listing created successfully.");
  });

  test("a failed save keeps everything and can be tried again", async () => {
    createListing.mockRejectedValueOnce(new Error("Failed to fetch"));
    await fill();
    type(screen.getByLabelText("Description (optional)"), "Sleeved.");
    submit();
    expect((await screen.findByRole("alert")).textContent).toBe(
      "Your listing wasn't saved. Everything you entered is still here.",
    );
    expect(button("Change game")).toBeTruthy();
    expect(radio("Good").checked).toBe(true);
    expect(price().value).toBe("15");
    expect(screen.getByLabelText<HTMLTextAreaElement>("Description (optional)").value).toBe(
      "Sleeved.",
    );
    await expectFocus("Try again");
    submit();
    await screen.findByText("Listing created successfully.");
    expect(createListing.mock.calls[1]).toEqual(createListing.mock.calls[0]);
  });

  test("shows why the server refused it", async () => {
    createListing.mockRejectedValue(new GtcActionError("Shop not found"));
    await fill();
    submit();
    expect((await screen.findByRole("alert")).textContent).toContain("Shop not found");
  });
});

describe("photos", () => {
  test("explains too many files", () => {
    render(<AddListingPage />);
    pickPhotos("1.png", "2.png", "3.png", "4.png");
    expect(screen.getByRole("alert").textContent).toBe("You can upload up to 3 images.");
  });

  /** The first photo goes up and the second doesn't. */
  async function failSecond() {
    addImage.mockResolvedValueOnce("image-1").mockRejectedValueOnce(new Error("Offline"));
    await fill();
    pickPhotos("front.png", "back.png");
    submit();
    await screen.findByRole("button", { name: "Retry failed uploads" });
    await expectFocus("Retry failed uploads");
  }

  test("go up once the listing is saved", async () => {
    await fill();
    pickPhotos("front.png", "back.png");
    submit();
    await screen.findByText("Listing and images created successfully.");
    expect(addImage.mock.calls.map(([args]) => [args.listingId, args.file.name])).toEqual([
      ["listing-1", "front.png"],
      ["listing-1", "back.png"],
    ]);
    expect(screen.queryByText("Image uploads")).toBeNull();
  });

  test("a retry sends only what's left, for the same listing", async () => {
    await failSecond();
    expect(screen.getByText("1 of 2 uploaded")).toBeTruthy();
    expect(screen.getByRole("alert").textContent).toBe(
      "Listing created. Some images still need attention.",
    );
    // Sending the form again would list the game twice.
    expect(screen.queryByRole("button", { name: /^List/ })).toBeNull();
    submit();
    fireEvent.click(button("Retry failed uploads"));
    await screen.findByText("Listing and images created successfully.");
    expect(createListing).toHaveBeenCalledOnce();
    expect(addImage.mock.calls.map(([args]) => args.file.name)).toEqual([
      "front.png",
      "back.png",
      "back.png",
    ]);
  });

  test("the remaining uploads can be cancelled", async () => {
    await failSecond();
    fireEvent.click(button("Cancel remaining uploads"));
    expect(screen.queryByRole("button", { name: "Retry failed uploads" })).toBeNull();
    expect(announced()).toContain("Listing created. Remaining image uploads cancelled.");
    await expectFocus("List this game");
  });
});
