import { afterEach, beforeEach, describe, expect, test, vi } from "vite-plus/test";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/preact";
import { LocationProvider, Route, Router } from "preact-iso";

// The real router and query hooks, over a pretend Appwrite.
let viewerId: string | null;
let threads: unknown[];
/** What Realtime runs when a conversation or message changes. */
const onChange = new Set<() => void>();
const gtc = {
  getCurrentUser: vi.fn(async () => (viewerId ? { id: viewerId, name: "Nando Pena" } : null)),
  getProfile: vi.fn(async (id: string) => ({
    $id: id,
    $createdAt: "2026-12-16T12:00:00.000Z",
    name: "Nando Pena",
    avatarUrl: null,
  })),
  listListings: vi.fn(async () => []),
  listInboxThreads: vi.fn(async () => threads),
  subscribeToConversations: (run: () => void) => {
    onChange.add(run);
    return () => onChange.delete(run);
  },
  listingThumbUrl: (id: string) => id,
  gameThumbUrl: (id: string) => id,
};
vi.mock("@omnium/appwrite", () => ({ gtc }));
vi.mock("./BggSection", () => ({ BggSection: () => <p>BGG account</p> }));

const { QueryClientProvider, createQueryClient } = await import("@omnium/query");
const { ConversationList } = await import("../inbox/ConversationList");
const { formatDay } = await import("../../lib/format");
const { UsersPage } = await import("./UsersPage");

const EXPIRES = "2999-01-05T12:00:00.000Z";
const ENDED = "2026-12-20T12:00:00.000Z";
const expires = formatDay(EXPIRES);
const ended = formatDay(ENDED);

const listing = (gameName: string, more: object = {}) => ({
  $id: `l-${gameName}`,
  gameName,
  status: "open",
  price: 1500,
  coverImageId: null,
  gameImageFileId: null,
  ...more,
});
/** A $12 offer by `them` on Nando's listing, waiting for Nando, unless `more` says otherwise. */
const selling = (them: string, more: object = {}) => ({
  $id: `c-${them}`,
  senderId: them,
  recipientId: "nando",
  listingId: "l-Temporum",
  listingGameName: "Temporum",
  listing: listing("Temporum"),
  otherUserId: them,
  otherUser: { name: `${them} Lee` },
  lastMessageText: "Hello",
  lastMessageAt: ENDED,
  lastSenderId: them,
  senderLastReadAt: ENDED,
  recipientLastReadAt: ENDED,
  offerAmount: 1200,
  offerListedPrice: 1500,
  offerBy: them,
  offerState: "live",
  offerVersion: 1,
  offerExpiresAt: EXPIRES,
  offerPreviousAmount: null,
  offerMessage: { $createdAt: ENDED, senderId: them, text: "Offered $12" },
  ...more,
});
/** Nando's own $12 offer on a game of `them`. */
const buying = (them: string, more: object = {}) =>
  selling(them, { senderId: "nando", recipientId: them, offerBy: "nando", ...more });
const by = (senderId: string, text = "") => ({ $createdAt: ENDED, senderId, text });
const onPending = { listing: listing("Temporum", { status: "pending" }) };
const deleted = { listingId: null, listing: null };
const noOffer = {
  offerAmount: null,
  offerListedPrice: null,
  offerBy: null,
  offerState: null,
  offerVersion: null,
  offerExpiresAt: null,
  offerMessage: null,
};

const open = (path = "/users/nando/offers") => {
  history.pushState(null, "", path);
  return render(
    <QueryClientProvider client={createQueryClient()}>
      <LocationProvider>
        <Router>
          <Route path="/users/:id/:tab?" component={UsersPage} />
          <Route path="/inbox/:id" component={({ id }: { id?: string }) => <p>Opened {id}</p>} />
        </Router>
      </LocationProvider>
    </QueryClientProvider>,
  );
};
const heading = () => screen.findByRole("heading", { level: 2, name: "Offers and deals" });
const row = (them: string) =>
  waitFor(() => {
    const link = document.querySelector(`a[href="/inbox/c-${them}"]`);
    expect(link).not.toBeNull();
    return link as HTMLAnchorElement;
  });
/** The rows as `group: person`, in the order they are shown. */
const groups = () =>
  screen.getAllByRole("heading", { level: 3 }).map((title) => ({
    title: title.textContent,
    people: within(title.closest("section")!)
      .getAllByRole("link")
      .map((link) => link.getAttribute("href")!.replace("/inbox/c-", "")),
  }));
const tab = async () =>
  within(await screen.findByRole("navigation", { name: "Your profile" })).getByRole("link", {
    name: /Offers and deals/,
  });

beforeEach(() => {
  vi.clearAllMocks();
  onChange.clear();
  viewerId = "nando";
  threads = [];
});
afterEach(cleanup);

describe("offers and deals", () => {
  test("are grouped by what they wait for, without conversations that have no offer", async () => {
    threads = [
      selling("Ana", { offerState: "traded" }),
      buying("Jo", { offerState: "held", ...onPending }),
      selling("Marcus", noOffer),
      selling("Theo", { offerState: "accepted", ...onPending }),
      selling("Dana"),
      buying("Sam"),
      buying("Elena", { offerBy: "Elena" }),
    ];
    open();
    await row("Dana");
    expect(groups()).toEqual([
      { title: "Your turn", people: ["Dana", "Elena"] },
      { title: "Agreed, not traded yet", people: ["Theo"] },
      { title: "Waiting", people: ["Jo", "Sam"] },
      { title: "Finished", people: ["Ana"] },
    ]);
    expect(screen.queryByRole("button", { name: /accept|reject/i })).toBeNull();
  });

  test("can show only selling or only buying, and hide the groups that leaves empty", async () => {
    threads = [selling("Dana"), buying("Sam")];
    open();
    await row("Dana");
    const press = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
    press("Selling");
    expect(groups()).toEqual([{ title: "Your turn", people: ["Dana"] }]);
    expect(screen.getByRole("button", { name: "Selling" }).getAttribute("aria-pressed")).toBe(
      "true",
    );
    press("Buying");
    expect(groups()).toEqual([{ title: "Waiting", people: ["Sam"] }]);
    // The number on the tab is about all offers, whatever is shown.
    expect((await tab()).textContent).toContain("1 waiting for your answer");
    press("All");
    expect(groups()).toHaveLength(2);
  });

  test("say so when the filter leaves nothing", async () => {
    threads = [selling("Dana")];
    open();
    await row("Dana");
    fireEvent.click(screen.getByRole("button", { name: "Buying" }));
    screen.getByText("You haven't made an offer yet.");
  });

  test.each([
    ["your turn", selling("Dana"), `Selling to Dana · $12Answer by ${expires}`],
    ["waiting", buying("Dana"), `Buying from Dana · $12Expires ${expires}`],
    [
      "on hold, selling",
      selling("Dana", { offerState: "held", ...onPending }),
      "Selling to Dana · $12You accepted another offer.",
    ],
    [
      "on hold, buying",
      buying("Dana", { offerState: "held", ...onPending }),
      "Buying from Dana · $12Dana accepted another offer.",
    ],
    [
      "on hold before anything recorded it",
      buying("Dana", onPending),
      "Buying from Dana · $12Dana accepted another offer.",
    ],
    [
      "a deal, selling",
      selling("Dana", { offerState: "accepted", ...onPending }),
      "Selling to Dana · $12Mark it as traded once you hand it over.",
    ],
    [
      "a deal, buying",
      buying("Dana", { offerState: "accepted", ...onPending }),
      "Buying from Dana · $12Agree on a day with Dana to pick it up.",
    ],
    ["sold", selling("Dana", { offerState: "traded" }), `Sold to Dana · $12${ended}`],
    ["bought", buying("Dana", { offerState: "traded" }), `Bought from Dana · $12${ended}`],
    [
      "rejected by you",
      selling("Dana", { offerState: "rejected" }),
      `Selling to Dana · $12You rejected it ${ended}`,
    ],
    [
      "rejected by them",
      buying("Dana", { offerState: "rejected" }),
      `Buying from Dana · $12Dana rejected it ${ended}`,
    ],
    [
      "withdrawn",
      buying("Dana", { offerState: "withdrawn" }),
      `Buying from Dana · $12You withdrew it ${ended}`,
    ],
    [
      "expired",
      selling("Dana", { offerExpiresAt: ENDED }),
      `Selling to Dana · $12Nobody answered by ${ended}`,
    ],
    [
      "cancelled",
      selling("Dana", { offerState: "cancelled", offerMessage: by("Dana", "Cancelled the deal") }),
      `Selling to Dana · $12Dana cancelled the deal ${ended}`,
    ],
    [
      "reopened",
      buying("Dana", {
        offerState: "cancelled",
        offerMessage: by("Dana", "Reopened the listing: the $12 trade didn't happen"),
      }),
      `Buying from Dana · $12The trade didn't happen ${ended}`,
    ],
    [
      "traded to someone else, then deleted",
      buying("Dana", {
        offerState: "closed",
        offerMessage: by("Dana", "Closed: the game was traded."),
        ...deleted,
      }),
      `Buying from Dana · $12The game was traded ${ended}`,
    ],
  ])("a row says what happens next or how it ended: %s", async (_state, thread, text) => {
    threads = [thread];
    open();
    expect((await row("Dana")).textContent).toContain(text);
  });

  test("show the same amount and state as Messages", async () => {
    threads = [
      selling("changed", { offerPreviousAmount: 1000 }),
      selling("full", { offerAmount: 1500 }),
      selling("counter", { offerBy: "nando", offerPreviousAmount: 1000 }),
      buying("countered", { offerBy: "countered", offerPreviousAmount: 900 }),
      buying("free", { offerAmount: 0 }),
      buying("held", { offerState: "held", ...onPending }),
      selling("deal", { offerState: "accepted", ...onPending }),
      selling("late", { offerExpiresAt: ENDED }),
      selling("gone", deleted),
      selling("unknown", { listing: undefined }),
      ...["traded", "rejected", "withdrawn", "expired", "cancelled", "closed"].map((offerState) =>
        buying(offerState, { offerState }),
      ),
    ];
    /** Each conversation's label, and its amount: the end of the line after the game or person. */
    const read = () =>
      Object.fromEntries(
        Array.from(document.querySelectorAll('a[href^="/inbox/"]'), (link) => [
          link.getAttribute("href"),
          {
            state: link.querySelector(".rounded-full.ml-auto")!.textContent,
            amount: Array.from(link.querySelectorAll("span.block"))
              .find((line) => line.textContent.includes(" · "))!
              .textContent.split(" · ")[1],
          },
        ]),
      );
    const messages = render(
      <ConversationList threads={threads as never} meId="nando" openId={undefined} />,
    );
    const expected = read();
    messages.unmount();
    expect(Object.keys(expected)).toHaveLength(threads.length);
    expect(expected["/inbox/c-changed"]).toEqual({ state: "Your turn", amount: "$12, was $10" });

    open();
    await row("changed");
    expect(read()).toEqual(expected);
  });

  test("on a deleted listing still show, and open their conversation", async () => {
    threads = [
      selling("Lena", {
        offerState: "closed",
        offerMessage: by("nando", "Closed: the listing was deleted."),
        ...deleted,
      }),
    ];
    open();
    const link = await row("Lena");
    expect(link.textContent).toContain("TemporumClosed");
    expect(link.textContent).toContain(`Listing deleted ${ended}`);
    fireEvent.click(link);
    await screen.findByText("Opened c-Lena");
  });

  test("update with the number on the tab when an offer changes, without a reload", async () => {
    threads = [selling("Dana"), buying("Sam")];
    open();
    await row("Dana");
    expect((await tab()).textContent).toBe("Offers and deals1 waiting for your answer");

    threads = [selling("Dana"), buying("Sam", { offerBy: "Sam", offerAmount: 1400 })];
    onChange.forEach((run) => run());
    await waitFor(() =>
      expect(groups()).toEqual([{ title: "Your turn", people: ["Dana", "Sam"] }]),
    );
    expect((await row("Sam")).textContent).toContain("Buying from Sam · $14");
    expect((await tab()).textContent).toBe("Offers and deals2 waiting for your answer");
  });

  test("keep the number live on your other tabs, and hide it at zero", async () => {
    threads = [selling("Dana")];
    open("/users/nando");
    await waitFor(async () => expect((await tab()).textContent).toContain("1 waiting"));
    threads = [selling("Dana", { offerState: "rejected" })];
    onChange.forEach((run) => run());
    await waitFor(async () => expect((await tab()).textContent).toBe("Offers and deals"));
  });

  test.each([
    ["another member", "dana"],
    ["someone signed out", null],
  ])("%s gets the listings, and the offers are never asked for", async (_who, id) => {
    viewerId = id;
    open();
    await screen.findByRole("heading", { level: 2, name: "Nando's games" });
    expect(screen.queryByRole("heading", { name: "Offers and deals" })).toBeNull();
    expect(gtc.listInboxThreads).not.toHaveBeenCalled();
  });

  test("none yet links to Browse, also with conversations that only have messages", async () => {
    threads = [selling("Marcus", noOffer)];
    open();
    await screen.findByRole("heading", { level: 3, name: "No offers yet" });
    expect(screen.getByRole("link", { name: "Browse games" }).getAttribute("href")).toBe("/browse");
    expect(screen.queryByRole("group", { name: "Show offers" })).toBeNull();
    expect((await tab()).textContent).toBe("Offers and deals");
  });

  test("say so while loading and when they didn't load, and can be retried", async () => {
    let fail = () => {};
    gtc.listInboxThreads.mockImplementationOnce(
      () => new Promise((_, reject) => (fail = () => reject(new Error("offline")))),
    );
    threads = [selling("Dana")];
    open();
    await heading();
    screen.getByText("Loading your offers");
    await waitFor(() => expect(gtc.listInboxThreads).toHaveBeenCalled());
    fail();
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("Your offers didn't load.");
    fireEvent.click(within(alert).getByRole("button", { name: "Try again" }));
    await row("Dana");
  });
});
