import { afterEach, beforeEach, describe, expect, test, vi } from "vite-plus/test";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/preact";
import type { GtcAction } from "@omnium/schemas";
import { LocationProvider, Route, Router } from "preact-iso";

// The real router and query hooks, over a pretend Appwrite.
type Account = {
  $id: string;
  username: string;
  ownedCount: number | null;
  forTradeCount: number | null;
  syncedAt: string | null;
};
let viewerId: string;
let account: Account | null;
const getBggAccount = vi.fn(async () => account);
const run = vi.fn<(action: GtcAction) => Promise<object>>();
vi.mock("@omnium/appwrite", () => ({
  gtc: {
    getCurrentUser: async () => ({ id: viewerId, name: "Nando Pena" }),
    getProfile: async (id: string) => ({
      $id: id,
      $createdAt: "2026-12-16T12:00:00.000Z",
      name: "Nando Pena",
      avatarUrl: null,
    }),
    listListings: async () => [],
    listInboxThreads: async () => [],
    subscribeToConversations: () => () => {},
    getBggAccount: () => getBggAccount(),
    runGtcAction: (action: GtcAction) => run(action),
  },
}));

const { QueryClientProvider, createQueryClient } = await import("@omnium/query");
const { formatDay, formatTime } = await import("../../lib/format");
const { UsersPage } = await import("./UsersPage");

const OLD = "2026-01-05T12:00:00.000Z";
const ok = { ok: true, id: "nando" };
const refuse = (error: string, message = "") => ({ ok: false, error, message });
const linkedAs = (username: string, more: Partial<Account> = {}): Account => ({
  $id: "nando",
  username,
  ownedCount: 214,
  forTradeCount: 7,
  syncedAt: OLD,
  ...more,
});
/** What the server does with each action, unless a test says otherwise. */
const answer = async (action: GtcAction): Promise<object> => {
  if (action.action === "refreshBggCollection" && account) {
    account = { ...account, ownedCount: 1216, syncedAt: new Date().toISOString() };
  }
  if (action.action === "setBggUsername") {
    account = action.username
      ? linkedAs(action.username, { ownedCount: 30, syncedAt: new Date().toISOString() })
      : null;
  }
  return ok;
};
/** Holds the next action until the returned function is called. */
const holdNext = () => {
  let finish!: (result?: object | Error) => void;
  run.mockImplementationOnce(
    (action) =>
      new Promise((resolve, reject) => {
        finish = (result) =>
          result instanceof Error ? reject(result) : resolve(result ?? answer(action));
      }),
  );
  return (result?: object | Error) => finish(result);
};

let client: ReturnType<typeof createQueryClient>;
const open = (path = "/users/nando/bgg") => {
  history.pushState(null, "", path);
  return render(
    <QueryClientProvider client={client}>
      <LocationProvider>
        <Router>
          <Route path="/users/:id/:tab?" component={UsersPage} />
          <Route path="/import/bgg" component={() => <p>Import page</p>} />
        </Router>
      </LocationProvider>
    </QueryClientProvider>,
  );
};
const sent = (name: GtcAction["action"]) =>
  run.mock.calls.map(([action]) => action).filter(({ action }) => action === name);
const button = (name: string) => screen.findByRole<HTMLButtonElement>("button", { name });
const press = async (name: string) => fireEvent.click(await button(name));
const field = () => screen.findByLabelText<HTMLInputElement>("BGG username");
const link = async (username: string) => {
  const input = await field();
  fireEvent.input(input, { target: { value: username } });
  fireEvent.submit(input.closest("form")!);
};
const count = (label: string) => screen.getByText(label).nextElementSibling!.textContent;
const linkedText = (username: string) =>
  screen.findByText((_text, node) => node?.textContent === `Linked to ${username}`, {
    selector: "p",
  });
const importLink = () => screen.queryByRole("link", { name: "Import For Trade games" });
const expectFocus = (find: () => Promise<HTMLElement>) =>
  waitFor(async () => expect(document.activeElement).toBe(await find()));
const updated = () => screen.findByText(/^Updated today at/);

beforeEach(() => {
  viewerId = "nando";
  account = linkedAs("shelf_sample");
  client = createQueryClient();
  getBggAccount.mockReset().mockImplementation(async () => account);
  run.mockReset().mockImplementation(answer);
});
afterEach(cleanup);

describe("a linked account", () => {
  test("shows the last counts, then the updated ones", async () => {
    const finish = holdNext();
    open();
    await screen.findByText("Updating from BoardGameGeek…");
    expect(count("In your collection")).toBe("214");
    expect(count("For Trade")).toBe("7");
    finish();
    await updated();
    expect(count("In your collection")).toBe("1,216");
    expect(screen.getByText(`Updated today at ${formatTime(account!.syncedAt!)}`)).toBeTruthy();
    expect(screen.getByText("Only you can see this")).toBeTruthy();
    expect(screen.getByRole("link", { name: "shelf_sample" }).getAttribute("href")).toBe(
      "https://boardgamegeek.com/collection/user/shelf_sample",
    );
    expect(importLink()?.getAttribute("href")).toBe("/import/bgg");
    expect(document.activeElement).toBe(document.body);
  });

  test("asks BGG once each time the tab is opened", async () => {
    open();
    await updated();
    await client.invalidateQueries({ queryKey: ["gtc", "bggAccount"] });
    await press("Change");
    await press("Cancel");
    await updated();
    expect(sent("refreshBggCollection")).toHaveLength(1);

    fireEvent.click(screen.getByRole("link", { name: "Listings" }));
    await waitFor(() => expect(screen.queryByText(/^Linked to/)).toBeNull());
    fireEvent.click(screen.getByRole("link", { name: "BoardGameGeek" }));
    await waitFor(() => expect(sent("refreshBggCollection")).toHaveLength(2));
  });

  test.each([
    ["BGG doesn't answer", () => refuse("internal", "BoardGameGeek isn't answering right now.")],
    ["the request fails", () => new Error("Failed to fetch")],
  ])("keeps the last counts and their date when %s", async (_why, result) => {
    const finish = holdNext();
    open();
    await screen.findByText("Updating from BoardGameGeek…");
    finish(result());
    await screen.findByText(
      `Couldn't update from BoardGameGeek. These counts are from ${formatDay(OLD)}.`,
    );
    expect(count("In your collection")).toBe("214");
    expect(count("For Trade")).toBe("7");
    expect(importLink()).not.toBeNull();
  });

  test("with nothing marked For Trade, says how to mark games instead", async () => {
    account = linkedAs("shelf_sample", { forTradeCount: 0 });
    open();
    await updated();
    expect(count("For Trade")).toBe("0");
    expect(
      screen.getByText("To import games, mark them For Trade in your BGG collection first."),
    ).toBeTruthy();
    expect(importLink()).toBeNull();
  });
});

describe("no account to show", () => {
  test("says it's loading", async () => {
    getBggAccount.mockReturnValue(new Promise(() => {}));
    open();
    await screen.findByText("Loading your BoardGameGeek account");
    expect(screen.queryByLabelText("BGG username")).toBeNull();
  });

  test("an account that didn't load can be tried again", async () => {
    getBggAccount.mockRejectedValueOnce(new Error("Offline"));
    open();
    await screen.findByText("Your BoardGameGeek account didn't load.");
    await press("Try again");
    await linkedText("shelf_sample");
  });

  test("everyone else gets the listings", async () => {
    viewerId = "dana";
    open();
    await screen.findByText("Nando has nothing for sale right now");
    expect(screen.queryByRole("heading", { name: "BoardGameGeek" })).toBeNull();
    expect(getBggAccount).not.toHaveBeenCalled();
    expect(run).not.toHaveBeenCalled();
  });
});

describe("linking", () => {
  test("links an account here, whose counts are new already", async () => {
    account = null;
    open();
    await screen.findByRole("heading", { level: 3, name: "Link your BoardGameGeek account" });
    expect(
      screen.getByText(/^See your collection size.*We never need your BGG password\.$/),
    ).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Cancel" })).toBeNull();
    expect(document.activeElement).toBe(document.body);
    const finish = holdNext();
    await link(" jane ");
    expect((await button("Checking BGG…")).disabled).toBe(true);
    finish();
    await expectFocus(() => linkedText("jane"));
    await updated();
    expect(count("In your collection")).toBe("30");
    expect(run.mock.calls).toEqual([[{ action: "setBggUsername", username: "jane" }]]);
  });

  test("says when BGG has no such user, and keeps what was typed", async () => {
    account = null;
    run.mockResolvedValueOnce(refuse("not_found"));
    open();
    await link("shelf_smaple");
    await screen.findByText("BoardGameGeek has no user named “shelf_smaple”.");
    expect((await field()).value).toBe("shelf_smaple");
    await expectFocus(field);
  });
});

describe("changing and unlinking", () => {
  test("Change takes focus to the field, and Cancel back to Change", async () => {
    open();
    await updated();
    await press("Change");
    await screen.findByRole("heading", { level: 3, name: "Change your BoardGameGeek account" });
    await expectFocus(field);
    expect((await field()).value).toBe("shelf_sample");
    await press("Cancel");
    await expectFocus(() => button("Change"));
    expect(sent("setBggUsername")).toHaveLength(0);
  });

  test("another account shows its own counts, not the last one's failed update", async () => {
    run.mockResolvedValueOnce(refuse("internal"));
    open();
    await screen.findByText(/^Couldn't update/);
    // Cancelling first must not change where focus goes after linking.
    await press("Change");
    await press("Cancel");
    await press("Change");
    await link("jane");
    await expectFocus(() => linkedText("jane"));
    await updated();
    expect(count("In your collection")).toBe("30");
    expect(sent("refreshBggCollection")).toHaveLength(1);
  });

  test("Unlink takes focus to the field for another account", async () => {
    open();
    await updated();
    const finish = holdNext();
    await press("Unlink");
    expect((await button("Unlinking…")).disabled).toBe(true);
    expect((await button("Change")).disabled).toBe(true);
    finish();
    await screen.findByRole("heading", { level: 3, name: "Link your BoardGameGeek account" });
    await expectFocus(field);
    expect((await field()).value).toBe("");
    expect(sent("setBggUsername")).toEqual([{ action: "setBggUsername", username: null }]);
  });

  test("a failed unlink says so and can be tried again", async () => {
    open();
    await updated();
    run.mockRejectedValueOnce(new Error("Failed to fetch"));
    await press("Unlink");
    expect((await screen.findByRole("alert")).textContent).toBe(
      "Your account wasn't unlinked. Try again.",
    );
    await linkedText("shelf_sample");
    await expectFocus(() => button("Unlink"));
    await press("Unlink");
    await expectFocus(field);
  });

  test("Unlink doesn't wait for the update, whose answer changes nothing", async () => {
    const finish = holdNext();
    open();
    await screen.findByText("Updating from BoardGameGeek…");
    await press("Unlink");
    await expectFocus(field);
    await link("jane");
    await expectFocus(() => linkedText("jane"));
    await updated();
    // The server doesn't save counts for an account that is no longer linked.
    const loads = getBggAccount.mock.calls.length;
    finish(ok);
    await waitFor(() => expect(getBggAccount.mock.calls.length).toBeGreaterThan(loads));
    await linkedText("jane");
    expect(count("In your collection")).toBe("30");
    expect(screen.queryByText("Updating from BoardGameGeek…")).toBeNull();
  });
});
