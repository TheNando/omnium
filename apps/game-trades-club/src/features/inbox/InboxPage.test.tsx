import { afterEach, beforeEach, describe, expect, test, vi } from "vite-plus/test";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/preact";

type Query = { data?: unknown; isPending?: boolean; isError?: boolean; isFetching?: boolean };
let me: Query;
let inbox: Query;
let listingQuery: Query;
let isWide: boolean;
const opened = vi.fn();
const refetch = vi.fn();

vi.mock("@omnium/appwrite", () => ({
  gtc: { listingThumbUrl: (id: string) => id, gameThumbUrl: (id: string) => id },
}));
vi.mock("@omnium/query", () => ({
  GtcActionError: Error,
  useMe: () => ({ ...me, refetch }),
  useInboxThreads: () => ({ ...inbox, refetch }),
  useListing: () => ({ ...listingQuery, refetch }),
  useGtcAction: () => ({ isPending: false, error: null, mutate: vi.fn(), reset: vi.fn() }),
  // The real one marks the conversation read.
  useConversation: (id: string) => {
    opened(id);
    return { data: { messages: [] } };
  },
}));
vi.mock("../../lib/useMediaQuery", () => ({ useMediaQuery: () => isWide }));

const { InboxPage } = await import("./InboxPage");

const temporum = {
  $id: "l1",
  gameName: "Temporum",
  status: "open",
  price: 1500,
  condition: "new",
  coverImageId: null,
  gameImageFileId: null,
  preferredShop: null,
};
const offer = (offerAmount: number, offerBy: string, more: object = {}) => ({
  offerAmount,
  offerBy,
  offerListedPrice: 1500,
  offerState: "live",
  offerVersion: 1,
  offerExpiresAt: "2999-01-01T00:00:00.000Z",
  ...more,
});
/** A thread `me` sells in, unless `more` makes them the sender. */
const thread = (name: string, more: object = {}) => ({
  $id: `c-${name}`,
  senderId: name,
  recipientId: "me",
  listingId: "l1",
  listingGameName: "Temporum",
  listing: temporum,
  otherUserId: name,
  otherUser: { name },
  lastMessageText: "Hello",
  lastMessageAt: "2026-12-02T00:00:00.000Z",
  lastSenderId: name,
  senderLastReadAt: "2026-12-03T00:00:00.000Z",
  recipientLastReadAt: "2026-12-03T00:00:00.000Z",
  offerPreviousAmount: null,
  ...more,
});
const buying = { senderId: "me", recipientId: "Elena" };
const unread = { recipientLastReadAt: "2026-12-01T00:00:00.000Z" };

const rows = () =>
  within(screen.getByRole("navigation", { name: "Conversations" }))
    .getAllByRole("link")
    .map((row) => row.textContent);

describe("<InboxPage />", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    isWide = true;
    me = { data: { id: "me" } };
    listingQuery = { data: temporum };
    inbox = {
      data: [
        thread("Marcus", unread),
        thread("Sam", offer(1300, "me")),
        thread("Dana", { ...offer(1200, "Dana", { offerPreviousAmount: 1000 }), ...unread }),
        thread("Elena", {
          ...buying,
          ...offer(1400, "Elena", { offerPreviousAmount: 900 }),
          lastSenderId: "me",
        }),
      ],
    };
  });
  afterEach(cleanup);

  test("lists offers to answer first, with the offer and unread as separate labels", () => {
    render(<InboxPage />);
    const day = new Date("2026-12-02T00:00:00.000Z").toLocaleDateString(undefined, {
      month: "short",
      day: "numeric",
    });
    expect(rows()).toEqual([
      `DDanaNewYour turnSelling Temporum · $12, was $10Hello${day}`,
      `EElenaYour turnBuying Temporum · $14, was $9You: Hello${day}`,
      `MMarcusNewSelling Temporum · questionHello${day}`,
      `SSamWaitingSelling Temporum · $13, your counterHello${day}`,
    ]);
    expect(screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent)).toEqual([
      "Your turn",
      "Everything else",
    ]);
  });

  test("opens nothing by itself, since that would mark it read", () => {
    render(<InboxPage />);
    expect(screen.getByText("Pick a conversation")).toBeTruthy();
    expect(screen.getByText("2 offers are waiting for your answer.")).toBeTruthy();
    expect(opened).not.toHaveBeenCalled();
  });

  test("an open conversation has its listing and the same controls as the listing page", () => {
    render(<InboxPage id="c-Dana" />);
    expect(opened).toHaveBeenCalledWith("c-Dana");
    const card = within(screen.getByRole("region", { name: "Listing" }));
    expect(card.getByText("You're selling this")).toBeTruthy();
    expect(card.getByText("$15 · New")).toBeTruthy();
    expect(card.getByRole("link", { name: "View listing" }).getAttribute("href")).toBe(
      "/listings/l1",
    );
    for (const name of ["Accept $12", "Counter", "Reject"]) {
      expect(screen.getByRole("button", { name })).toBeTruthy();
    }
    const open = screen.getByRole("link", { current: "page" });
    expect(open.textContent).toContain("Dana");
    expect(open.textContent).not.toContain("New");
  });

  test("a free listing says Free", () => {
    listingQuery = { data: { ...temporum, price: 0 } };
    render(<InboxPage id="c-Marcus" />);
    const card = within(screen.getByRole("region", { name: "Listing" }));
    expect(card.getByText("Free · New")).toBeTruthy();
  });

  test("a deal sends the seller to the listing to finish it, but not the buyer", () => {
    const deal = offer(1200, "Dana", { offerState: "accepted" });
    listingQuery = { data: { ...temporum, status: "pending" } };
    inbox = { data: [thread("Dana", deal), thread("Elena", { ...buying, ...deal })] };
    render(<InboxPage id="c-Dana" />);
    expect(screen.getByText(/mark it as traded on the listing/)).toBeTruthy();
    cleanup();
    render(<InboxPage id="c-Elena" />);
    expect(screen.queryByText(/mark it as traded on the listing/)).toBeNull();
    expect(screen.getByRole("button", { name: "Cancel deal" })).toBeTruthy();
  });

  test("a conversation about a deleted listing still opens", () => {
    inbox = {
      data: [
        thread("Elena", {
          ...buying,
          ...offer(1400, "me", { offerState: "closed" }),
          listingId: null,
          listing: null,
        }),
      ],
    };
    render(<InboxPage id="c-Elena" />);
    expect(rows()[0]).toContain("Closed");
    expect(screen.getByText("Elena was selling this")).toBeTruthy();
    expect(screen.getByText("Listing deleted")).toBeTruthy();
    expect(screen.getByText("Closed: the listing is gone")).toBeTruthy();
    expect(screen.queryByRole("link", { name: "View listing" })).toBeNull();
    expect(screen.getByRole("textbox", { name: "Message to Elena" })).toBeTruthy();
  });

  test("a listing that doesn't load hides the offer but not the messages", () => {
    listingQuery = { isError: true };
    inbox = { data: [thread("Dana", { ...offer(1200, "Dana"), listing: undefined })] };
    render(<InboxPage id="c-Dana" />);
    expect(rows()[0]).toContain("Your turn");
    expect(screen.getByText("Didn't load")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Accept $12" })).toBeNull();
    expect(screen.queryByText(/just a question|listing is gone/)).toBeNull();
    expect(screen.getByRole("textbox", { name: "Message to Dana" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(refetch).toHaveBeenCalled();
  });

  test("on phones the list and a conversation are separate screens that keep focus", async () => {
    isWide = false;
    const view = render(<InboxPage />);
    expect(screen.queryByText("Pick a conversation")).toBeNull();
    view.rerender(<InboxPage id="c-Dana" />);
    expect(screen.queryByRole("navigation", { name: "Conversations" })).toBeNull();
    const heading = screen.getByRole("heading", { level: 1, name: "Dana" });
    await waitFor(() => expect(document.activeElement).toBe(heading));
    expect(screen.getByRole("link", { name: "All messages" }).getAttribute("href")).toBe("/inbox");
    view.rerender(<InboxPage />);
    await waitFor(() => expect(document.activeElement?.textContent).toContain("Dana"));
  });

  test("explains an unknown conversation, but waits while the list refreshes", () => {
    inbox = { ...inbox, isFetching: true };
    const view = render(<InboxPage id="gone" />);
    expect(screen.getByText("Loading conversation…")).toBeTruthy();
    inbox = { ...inbox, isFetching: false };
    view.rerender(<InboxPage id="gone" />);
    expect(screen.getByRole("alert").textContent).toContain("We can't find that conversation");
  });

  test("covers no messages, loading, failure and signed out", () => {
    inbox = { data: [] };
    render(<InboxPage />);
    expect(screen.getByRole("heading", { name: "No messages yet" })).toBeTruthy();
    cleanup();
    inbox = { isPending: true };
    render(<InboxPage />);
    expect(screen.getByRole("status").textContent).toBe("Loading your messages");
    cleanup();
    inbox = { isError: true };
    render(<InboxPage />);
    expect(screen.getByRole("alert").textContent).toContain("Your messages didn't load");
    cleanup();
    me = { data: null };
    render(<InboxPage id="c-Dana" />);
    expect(screen.getByRole("link", { name: "Sign in" }).getAttribute("href")).toBe(
      "/sign-in?returnTo=%2Finbox%2Fc-Dana",
    );
  });
});
