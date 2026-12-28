import { afterEach, beforeEach, describe, expect, test, vi } from "vite-plus/test";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/preact";
import { QueryClientProvider, createQueryClient } from "@omnium/query";
import type { GtcAction } from "@omnium/schemas";

// The real hooks run here, since linking and loading the games depend on each other's caches.
const getCurrentUser = vi.fn();
const getBggAccount = vi.fn();
const run = vi.fn<(action: GtcAction) => Promise<object>>();
vi.mock("@omnium/appwrite", () => ({
  gtc: {
    getCurrentUser: () => getCurrentUser(),
    getBggAccount: () => getBggAccount(),
    listShops: async () => [{ $id: "s1", name: "Dragon's Lair", city: "Austin", state: "TX" }],
    runGtcAction: (action: GtcAction) => run(action),
  },
}));

const { BggImportPage } = await import("./BggImportPage");

const trade = (gameId: string, name: string, year: number, more: object = {}) => ({
  gameId,
  name,
  year,
  imageUrl: null,
  comment: null,
  alreadyListed: false,
  ...more,
});
const TRADES = [
  trade("5", "Acquire", 1964, { comment: "Mint, sleeved" }),
  trade("13", "Catan", 1995, { alreadyListed: true, listingId: "l13" }),
  trade("822", "Carcassonne", 2000),
];
const ok = { ok: true, id: "user-1" };
const refuse = (error: string, message = "") => ({ ok: false, error, message });

/** The username the server has. */
let linked: string | null;
/** What the server answers, in order; the last one repeats. */
let linkAnswers: object[];
let listAnswers: (object | Error)[];
/** What it answers to listing a game, by game id. After those, it works. */
let createAnswers: Record<string, (object | Error)[]>;
const next = <T,>(answers: T[]) => (answers.length > 1 ? answers.shift()! : answers[0]!);
const games = (trades: object[]) => ({ ...ok, trades });

const calls = (action: GtcAction["action"]) =>
  run.mock.calls.map(([sent]) => sent).filter((sent) => sent.action === action);
const renderPage = () =>
  render(
    <QueryClientProvider client={createQueryClient()}>
      <BggImportPage />
    </QueryClientProvider>,
  );
const heading = (name: string) => screen.findByRole("heading", { name });
const field = () => screen.getByLabelText<HTMLInputElement>("BGG username");
const hint = () => document.getElementById(field().getAttribute("aria-describedby")!)!.textContent;
const press = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const link = (username: string) => {
  fireEvent.input(field(), { target: { value: username } });
  fireEvent.submit(field().closest("form")!);
};
const expectFocus = (find: () => HTMLElement) =>
  waitFor(() => expect(document.activeElement).toBe(find()));

beforeEach(() => {
  linked = "jane";
  linkAnswers = [ok];
  listAnswers = [games(TRADES)];
  createAnswers = {};
  getCurrentUser.mockReset().mockResolvedValue({ id: "user-1", name: "User" });
  getBggAccount
    .mockReset()
    .mockImplementation(async () => (linked ? { $id: "user-1", username: linked } : null));
  run.mockReset().mockImplementation(async (action) => {
    if (action.action === "setBggUsername") {
      const answer = next(linkAnswers);
      if (answer === ok) linked = action.username;
      return answer;
    }
    if (action.action === "listBggTrades") {
      const answer = next(listAnswers);
      if (answer instanceof Error) throw answer;
      return answer;
    }
    if (action.action === "createListing") {
      const answer = createAnswers[String(action.listing.gameId)]?.shift();
      if (answer instanceof Error) throw answer;
      return answer ?? { ok: true, id: `new-${String(action.listing.gameId)}` };
    }
    return ok;
  });
});
afterEach(cleanup);

describe("linking an account", () => {
  test("asks signed-out people to sign in, and brings them back", async () => {
    getCurrentUser.mockResolvedValue(null);
    renderPage();
    await heading("Sign in to import your games");
    expect(screen.getByRole("link", { name: "Sign in" }).getAttribute("href")).toBe(
      "/sign-in?returnTo=%2Fimport%2Fbgg",
    );
  });

  test("links here and goes straight on to the games", async () => {
    linked = null;
    renderPage();
    await heading("Link your BoardGameGeek account");
    expect(document.activeElement).toBe(document.body);
    link(" jane ");
    await screen.findByLabelText("List Acquire");
    expect(calls("setBggUsername")).toEqual([{ action: "setBggUsername", username: "jane" }]);
    expect(screen.queryByLabelText("BGG username")).toBeNull();
    expect(screen.getByText("jane")).toBeTruthy();
    await expectFocus(() => screen.getByRole("group", { name: "Your For Trade games" }));
  });

  test("can't be sent twice while BGG is asked", async () => {
    linked = null;
    let answer!: (result: object) => void;
    run.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));
    renderPage();
    await heading("Link your BoardGameGeek account");
    link("jane");
    const button = await screen.findByRole<HTMLButtonElement>("button", { name: "Checking BGG…" });
    expect(button.disabled).toBe(true);
    expect(hint()).toBe("This can take a few seconds.");
    fireEvent.submit(field().closest("form")!);
    expect(calls("setBggUsername")).toHaveLength(1);
    answer(refuse("conflict", "BoardGameGeek is still preparing your collection."));
    await waitFor(() => expect(hint()).toBe("BoardGameGeek is still preparing your collection."));
  });

  test("says when there is no such user, and keeps what was typed", async () => {
    linked = null;
    linkAnswers = [refuse("not_found", "BoardGameGeek doesn't know that username."), ok];
    renderPage();
    await heading("Link your BoardGameGeek account");
    link("jnae");
    await waitFor(() => expect(hint()).toBe("BoardGameGeek has no user named “jnae”."));
    expect(field().value).toBe("jnae");
    expect(field().getAttribute("aria-invalid")).toBe("true");
    await expectFocus(field);
    link("jane");
    await screen.findByLabelText("List Acquire");
  });

  test.each([
    ["", "Enter your BoardGameGeek username."],
    ["ja/ne", "Use letters, numbers, spaces, - or _."],
  ])("doesn't ask BGG about “%s”", async (typed, reason) => {
    linked = null;
    renderPage();
    await heading("Link your BoardGameGeek account");
    link(typed);
    expect(hint()).toBe(reason);
    expect(run).not.toHaveBeenCalled();
  });

  test("changing the account shows the other one's games", async () => {
    listAnswers = [games(TRADES), games([trade("9", "Hive", 2001)])];
    renderPage();
    await screen.findByLabelText("List Acquire");
    press("Change account");
    await expectFocus(field);
    expect(field().value).toBe("jane");
    link("sam");
    await screen.findByLabelText("List Hive");
    expect(screen.queryByLabelText("List Acquire")).toBeNull();
    expect(screen.getByText("sam")).toBeTruthy();
    expect(calls("listBggTrades")).toHaveLength(2);
  });

  test("not changing it after all keeps what was typed in the list", async () => {
    renderPage();
    fireEvent.input(await screen.findByLabelText("Price for Acquire"), {
      target: { value: "20" },
    });
    press("Change account");
    await heading("Change your BoardGameGeek account");
    press("Cancel");
    expect(screen.queryByLabelText("BGG username")).toBeNull();
    expect(screen.getByLabelText<HTMLInputElement>("Price for Acquire").value).toBe("20");
    await expectFocus(() => screen.getByRole("button", { name: "Change account" }));
  });

  test("an account that didn't load can be tried again", async () => {
    getBggAccount.mockRejectedValueOnce(new Error("Offline"));
    renderPage();
    await heading("Your account didn't load");
    press("Try again");
    await screen.findByLabelText("List Acquire");
  });
});

describe("getting the list", () => {
  test("Check again loads the list again", async () => {
    listAnswers = [games([])];
    renderPage();
    await heading("No games marked For Trade");
    expect(screen.getByRole("link", { name: "Sell a game by hand" }).getAttribute("href")).toBe(
      "/add-listing",
    );
    let answer!: (result: object) => void;
    run.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));
    press("Check again");
    const loading = await heading("Getting your For Trade games");
    await expectFocus(() => loading);
    answer(games(TRADES));
    await screen.findByLabelText("List Acquire");
  });

  test("Try again does too, and focus follows", async () => {
    listAnswers = [refuse("internal"), refuse("internal"), games(TRADES)];
    renderPage();
    const first = await heading("BoardGameGeek didn't answer");
    expect(document.activeElement).not.toBe(first);
    press("Try again");
    await waitFor(() => expect(calls("listBggTrades")).toHaveLength(2));
    await heading("BoardGameGeek didn't answer");
    await expectFocus(() => screen.getByRole("heading", { name: "BoardGameGeek didn't answer" }));
    press("Try again");
    await screen.findByLabelText("List Acquire");
  });

  test("shows the account that was linked elsewhere meanwhile, and gets its games", async () => {
    let answer!: (result: object) => void;
    run.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));
    renderPage();
    await heading("Getting your For Trade games");
    linked = "sam";
    answer(refuse("conflict", "Your linked BoardGameGeek account changed."));
    await heading("Your games aren't ready");
    expect(screen.getByText("Your linked BoardGameGeek account changed.")).toBeTruthy();
    await screen.findByText("sam");
    press("Try again");
    await screen.findByLabelText("List Acquire");
  });

  test("asks for an account when it was unlinked elsewhere meanwhile", async () => {
    let answer!: (result: object) => void;
    run.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));
    renderPage();
    await heading("Getting your For Trade games");
    linked = null;
    answer(refuse("not_found", "Link your BoardGameGeek account first."));
    await heading("Link your BoardGameGeek account");
  });

  test("a check that fails after an empty list says so", async () => {
    listAnswers = [games([]), refuse("internal")];
    renderPage();
    await heading("No games marked For Trade");
    press("Check again");
    await heading("BoardGameGeek didn't answer");
  });

  test("doesn't blame BGG for other problems", async () => {
    listAnswers = [new Error("Failed to fetch")];
    renderPage();
    await heading("Your games didn't load");
    cleanup();
    listAnswers = [refuse("not_found", "BoardGameGeek doesn't know that username.")];
    renderPage();
    await heading("We couldn't find that account");
  });

  test("says when every game is listed already", async () => {
    listAnswers = [games([TRADES[1]!])];
    renderPage();
    await heading("They're all listed already");
    expect(screen.getByRole("link", { name: "See your listings" }).getAttribute("href")).toBe(
      "/users/user-1",
    );
  });
});

const condition = (name: string) =>
  screen.getByLabelText<HTMLSelectElement>(`Condition for ${name}`);
const price = (name: string) => screen.getByLabelText<HTMLInputElement>(`Price for ${name}`);
const pick = (name: string) => screen.getByLabelText<HTMLInputElement>(`List ${name}`);
const choose = (element: HTMLSelectElement, value: string) =>
  fireEvent.change(element, { target: { value } });
const type = (element: HTMLElement, value: string) =>
  fireEvent.input(element, { target: { value } });
const submit = () =>
  fireEvent.submit(screen.getByRole("button", { name: /^List/ }).closest("form")!);
const showList = async () => {
  renderPage();
  await screen.findByLabelText("List Acquire");
};
/** Both games that can be listed, ready to go. */
const fillBoth = async () => {
  await showList();
  choose(condition("Acquire"), "like_new");
  type(price("Acquire"), "20");
  choose(condition("Carcassonne"), "good");
  fireEvent.click(screen.getByLabelText("Carcassonne is free"));
};
const listedGames = () =>
  calls("createListing").map(
    (sent) => "listing" in sent && "gameId" in sent.listing! && sent.listing.gameId,
  );
const rowsIn = (name: string) =>
  within(screen.getByRole("list", { name }))
    .getAllByRole("listitem")
    .map((row) => row.textContent);

describe("the checklist", () => {
  test("starts with every game selected but nothing decided", async () => {
    await showList();
    expect(pick("Acquire").checked).toBe(true);
    expect(condition("Acquire").value).toBe("");
    expect(price("Acquire").value).toBe("");
    expect(screen.getByLabelText<HTMLInputElement>("Description for Acquire").value).toBe(
      "Mint, sleeved",
    );
    expect(screen.getByText("2 of 2 selected")).toBeTruthy();
    expect(screen.getByText("2 games still need a condition or price.")).toBeTruthy();
    expect(screen.queryByText(/Choose a condition/)).toBeNull();
  });

  test("a listed game can't be selected and links to its listing", async () => {
    await showList();
    expect(screen.queryByLabelText("List Catan")).toBeNull();
    expect(
      screen.getByRole("link", { name: "See your listing for Catan" }).getAttribute("href"),
    ).toBe("/listings/l13");
  });

  test("still works with a server that doesn't send the listing's id yet", async () => {
    listAnswers = [games([TRADES[0]!, trade("13", "Catan", 1995, { alreadyListed: true })])];
    await showList();
    expect(screen.getByText("Already listed")).toBeTruthy();
    expect(screen.queryByLabelText("List Catan")).toBeNull();
    expect(screen.queryByRole("link", { name: /See your listing/ })).toBeNull();
  });

  test("goes to the first game that needs something, and lists nothing", async () => {
    await showList();
    submit();
    expect(document.activeElement).toBe(condition("Acquire"));
    expect(screen.getAllByText("Choose a condition. Add a price, or choose Free.")).toHaveLength(2);

    choose(condition("Acquire"), "new");
    type(price("Acquire"), "12.50");
    submit();
    expect(document.activeElement).toBe(price("Acquire"));
    expect(screen.getByText("Enter a whole dollar amount.")).toBeTruthy();

    type(price("Acquire"), "12");
    expect(screen.getByText("Carcassonne needs a condition and a price.")).toBeTruthy();
    submit();
    expect(document.activeElement).toBe(condition("Carcassonne"));
    fireEvent.click(pick("Carcassonne"));
    expect(screen.getByText("Ready to go.")).toBeTruthy();
    expect(calls("createListing")).toHaveLength(0);
  });

  test("scrolls the error clear of the bar, then keeps the field in view", async () => {
    await showList();
    const scrolled: string[] = [];
    const scroll = vi.spyOn(Element.prototype, "scrollIntoView").mockImplementation(function (
      this: Element,
    ) {
      scrolled.push(this.id);
    });
    // Pressing it again counts too, even with nothing changed.
    for (let press = 0; press < 2; press += 1) {
      scrolled.length = 0;
      submit();
      const field = condition("Acquire");
      const errorId = field.getAttribute("aria-describedby")!;
      expect(scrolled).toEqual([errorId, field.id]);
      expect(document.getElementById(errorId)!.style.scrollMarginBottom).not.toBe("");
    }
    scroll.mockRestore();
  });

  test("filling something in selects the game", async () => {
    await showList();
    fireEvent.click(screen.getByLabelText("Select all"));
    expect(screen.getByText("0 of 2 selected")).toBeTruthy();
    expect(screen.getByRole<HTMLButtonElement>("button", { name: "List games" }).disabled).toBe(
      true,
    );
    type(price("Acquire"), "5");
    expect(pick("Acquire").checked).toBe(true);
    expect(screen.getByRole("button", { name: "List 1 game" })).toBeTruthy();
  });

  test("Fill in sets every selected game, and leaves out what's empty", async () => {
    await showList();
    fireEvent.click(pick("Carcassonne"));
    choose(screen.getByLabelText("Condition"), "good");
    press("Fill in");
    expect(condition("Acquire").value).toBe("good");
    expect(condition("Carcassonne").value).toBe("");
    expect(price("Acquire").value).toBe("");

    fireEvent.click(pick("Carcassonne"));
    fireEvent.click(screen.getByLabelText("Carcassonne is free"));
    choose(screen.getByLabelText("Condition"), "");
    type(screen.getByLabelText("Price"), "3.50");
    press("Fill in");
    expect(price("Acquire").value).toBe("");
    type(screen.getByLabelText("Price"), "3");
    press("Fill in");
    expect([price("Acquire").value, price("Carcassonne").value]).toEqual(["3", "3"]);
    expect(condition("Acquire").value).toBe("good");
    expect(screen.getByText("Filled in 2 games.")).toBeTruthy();
  });

  test("on phones, Fill in is in a dialog", async () => {
    await showList();
    press("Fill in together");
    const dialog = within(screen.getByRole("dialog", { name: "Fill in 2 games" }));
    choose(dialog.getByLabelText("Condition"), "fair");
    fireEvent.click(dialog.getByRole("button", { name: "Fill in" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(condition("Carcassonne").value).toBe("fair");
    await expectFocus(() => screen.getByRole("button", { name: "Fill in together" }));
  });
});

describe("listing the games", () => {
  test("lists them one at a time, then links to adding photos", async () => {
    let finish!: (result: object) => void;
    await fillBoth();
    await screen.findByRole("option", { name: /Dragon/ });
    choose(screen.getByLabelText("Pickup shop for all of them"), "s1");
    const answer = run.getMockImplementation()!;
    run.mockImplementation((action) =>
      action.action === "createListing" && action.listing.gameId === "5"
        ? new Promise((resolve) => (finish = resolve))
        : answer(action),
    );
    submit();
    const title = await heading("Listing 1 of 2");
    await expectFocus(() => title);
    expect(screen.getAllByRole("listitem").map((row) => row.textContent)).toEqual([
      "AAcquireLike New · $20Listing…",
      "CCarcassonneGood · FreeWaiting",
    ]);
    expect(listedGames()).toEqual(["5"]);
    finish({ ok: true, id: "new-5" });
    const done = await heading("2 games listed");
    await expectFocus(() => done);
    expect(calls("createListing")).toEqual([
      {
        action: "createListing",
        listing: {
          gameId: "5",
          condition: "like_new",
          price: 2000,
          status: "open",
          description: "Mint, sleeved",
          preferredShopId: "s1",
        },
      },
      {
        action: "createListing",
        listing: {
          gameId: "822",
          condition: "good",
          price: 0,
          status: "open",
          description: "",
          preferredShopId: "s1",
        },
      },
    ]);
    expect(screen.getByRole("link", { name: "Add photos to Acquire" }).getAttribute("href")).toBe(
      "/listings/new-5?edit",
    );
    // Everything is listed now, and the results stay.
    await waitFor(() => expect(calls("listBggTrades")).toHaveLength(2));
    expect(screen.queryByRole("button", { name: "Back to the list" })).toBeNull();
    expect(screen.getByRole("heading", { name: "2 games listed" })).toBeTruthy();
  });

  test("one that fails doesn't stop the others, and can be tried again by itself", async () => {
    createAnswers = { "5": [refuse("invalid_request", "Game not found")] };
    await fillBoth();
    submit();
    await heading("1 game listed, 1 wasn't");
    expect(rowsIn("Not listed")).toEqual(["AAcquireLike New · $20Game not foundNot listed"]);
    expect(rowsIn("Listed")).toEqual(["CCarcassonneGood · FreeAdd photos"]);
    press("Try Acquire again");
    await heading("2 games listed");
    expect(listedGames()).toEqual(["5", "822", "5"]);
    expect(rowsIn("Listed")).toHaveLength(2);
  });

  test("trying one of several again leaves the rest", async () => {
    createAnswers = { "5": [refuse("internal", "Oops")], "822": [new Error("Offline")] };
    await fillBoth();
    submit();
    await heading("2 games weren't listed");
    expect(screen.getAllByText("Something went wrong on our side.")).toHaveLength(2);
    press("Try Carcassonne again");
    await heading("1 game listed, 1 wasn't");
    expect(rowsIn("Not listed")[0]).toContain("Acquire");
  });

  test("what was entered is still there back in the list, after it loaded again", async () => {
    createAnswers = { "5": [refuse("internal")] };
    listAnswers = [
      games(TRADES),
      games([TRADES[0]!, TRADES[1]!, { ...TRADES[2]!, alreadyListed: true, listingId: "new-822" }]),
    ];
    await fillBoth();
    submit();
    await heading("1 game listed, 1 wasn't");
    await waitFor(() => expect(calls("listBggTrades")).toHaveLength(2));
    press("Back to the list");
    expect(condition("Acquire").value).toBe("like_new");
    expect(price("Acquire").value).toBe("20");
    expect(screen.queryByLabelText("List Carcassonne")).toBeNull();
    expect(
      screen.getByRole("link", { name: "See your listing for Carcassonne" }).getAttribute("href"),
    ).toBe("/listings/new-822");
    await expectFocus(() => screen.getByRole("group", { name: "Your For Trade games" }));
  });

  test("a game that was listed although the answer got lost isn't listed twice", async () => {
    createAnswers = { "5": [new Error("Failed to fetch")] };
    listAnswers = [
      games(TRADES),
      games([{ ...TRADES[0]!, alreadyListed: true, listingId: "l5" }, TRADES[1]!, TRADES[2]!]),
    ];
    await fillBoth();
    submit();
    await heading("2 games listed");
    expect(screen.getByRole("link", { name: "Add photos to Acquire" }).getAttribute("href")).toBe(
      "/listings/l5?edit",
    );
    expect(screen.queryByRole("button", { name: /^Try/ })).toBeNull();
  });
});
