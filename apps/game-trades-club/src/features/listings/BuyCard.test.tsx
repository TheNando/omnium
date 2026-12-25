import { afterEach, beforeEach, describe, expect, test, vi } from "vite-plus/test";
import { cleanup, fireEvent, render, screen } from "@testing-library/preact";

class GtcActionError extends Error {}
type Options = { onSuccess?: (id: string) => void };
const mutate = vi.fn<(action: Record<string, unknown>, options: Options) => void>();
let action: { isPending: boolean; error: Error | null };
let threads: { data?: unknown[]; isPending: boolean };
let existing: unknown;

vi.mock("@omnium/query", () => ({
  GtcActionError,
  useGtcAction: () => ({ ...action, mutate, reset: vi.fn() }),
  useListingThreads: () => threads,
  useListings: () => ({ data: [] }),
  useExistingConversation: () => ({ data: existing }),
  useConversation: () => ({ isPending: true }),
}));

const { BuyCard } = await import("./BuyCard");

const base = {
  $id: "l1",
  $createdAt: "2026-12-01T00:00:00.000Z",
  userId: "seller",
  gameName: "Temporum",
  gameYear: 2014,
  condition: "new",
  price: 1500,
  status: "open",
  seller: { name: "Nando Pena" },
  preferredShop: null,
};
const me = { id: "buyer" };
const threadWith = (offer: object = {}) => ({
  $id: "c1",
  senderId: "buyer",
  recipientId: "seller",
  listingId: "l1",
  otherUser: { name: "Nando Pena" },
  offerAmount: 1200,
  offerListedPrice: 1500,
  offerBy: "buyer",
  offerState: "live",
  offerVersion: 3,
  offerExpiresAt: "2999-01-01T00:00:00.000Z",
  ...offer,
});

const card = (listing: object = {}, viewer: object | null = me) => (
  <BuyCard listing={{ ...base, ...listing } as never} me={viewer as never} />
);
const button = (name: string) => screen.getByRole("button", { name }) as HTMLButtonElement;
const click = (name: string) => fireEvent.click(button(name));
const type = (label: string, value: string) =>
  fireEvent.input(screen.getByLabelText(label), { target: { value } });

describe("<BuyCard />", () => {
  beforeEach(() => {
    mutate.mockReset();
    action = { isPending: false, error: null };
    threads = { data: [], isPending: false };
    existing = null;
  });
  afterEach(cleanup);

  test("buys at the full price, and says the seller still has to accept", () => {
    render(card());
    click("Buy for $15");
    expect(screen.getByText(/Nando still has to accept/)).toBeTruthy();
    type("Message (optional)", " Saturday? ");
    click("Send to Nando");
    expect(mutate.mock.calls[0]![0]).toEqual({
      action: "makeOffer",
      listingId: "l1",
      amount: 1500,
      note: "Saturday?",
    });
  });

  test("only sends whole dollars up to the listed price", () => {
    render(card());
    click("Make an offer");
    expect(document.activeElement).toBe(screen.getByLabelText("Your offer"));
    expect(button("Send offer").disabled).toBe(true);
    type("Your offer", "18");
    expect(screen.getByText("Offer $15 or less. That's the listed price.")).toBeTruthy();
    expect(button("Send offer").disabled).toBe(true);
    type("Your offer", "12.50");
    expect(screen.getByText("Offer a whole dollar amount.")).toBeTruthy();
    fireEvent.submit(button("Send offer").closest("form")!);
    expect(mutate).not.toHaveBeenCalled();
    type("Your offer", "12");
    click("Offer $12");
    expect(mutate.mock.calls[0]![0]).toMatchObject({ amount: 1200, note: null });
  });

  test("cancelling puts focus back on the button", () => {
    render(card());
    click("Make an offer");
    click("Cancel");
    expect(document.activeElement).toBe(button("Make an offer"));
  });

  test("a failed send keeps the amount and the message", () => {
    const view = render(card());
    click("Make an offer");
    type("Your offer", "12");
    type("Message (optional)", "Hello");
    action = { isPending: true, error: null };
    view.rerender(card());
    expect(button("Sending…").disabled).toBe(true);
    action = { isPending: false, error: new TypeError("Failed to fetch") };
    view.rerender(card());
    expect(screen.getByRole("alert").textContent).toBe("Your offer didn't send. Try again.");
    expect((screen.getByLabelText("Your offer") as HTMLInputElement).value).toBe("12");
    expect((screen.getByLabelText("Message (optional)") as HTMLTextAreaElement).value).toBe(
      "Hello",
    );
    action = { isPending: false, error: new GtcActionError("This listing is gone.") };
    view.rerender(card());
    expect(screen.getByRole("alert").textContent).toBe("This listing is gone.");
  });

  test("says so when another offer is accepted while writing", () => {
    const view = render(card());
    click("Make an offer");
    type("Your offer", "12");
    view.rerender(card({ status: "pending" }));
    expect(screen.getByRole("alert").textContent).toBe(
      "Your $12 offer didn't go through. Nando accepted another one while you were writing.",
    );
    expect(button("Ask a question")).toBeTruthy();
  });

  test("doesn't offer the buttons again before a sent offer arrives", () => {
    mutate.mockImplementation((_action, options) => options.onSuccess?.("c1"));
    const view = render(card());
    click("Buy for $15");
    click("Send to Nando");
    expect(screen.getByRole("status").textContent).toBe("Sent. Waiting for Nando.");
    expect(screen.queryByRole("button", { name: "Buy for $15" })).toBeNull();
    threads = { data: [threadWith({ offerAmount: 1500 })], isPending: false };
    view.rerender(card());
    expect(screen.getByText("You offered the full price.")).toBeTruthy();
  });

  test("a buyer with an offer sees it below the price instead of the buttons", () => {
    threads = { data: [threadWith()], isPending: false };
    render(card());
    expect(screen.getByText("Waiting for Nando")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Make an offer" })).toBeNull();
    expect(button("Change offer")).toBeTruthy();
  });

  test("a buyer who only asked a question can still make an offer", () => {
    threads = { data: [threadWith({ offerState: null })], isPending: false };
    render(card());
    expect(button("Make an offer")).toBeTruthy();
    expect(screen.getByRole("region", { name: "Conversation with Nando Pena" })).toBeTruthy();
    // The message box replaces it.
    expect(screen.queryByRole("button", { name: "Ask a question" })).toBeNull();
    expect(screen.getByLabelText("Message to Nando")).toBeTruthy();
  });

  test("waits for the buyer's threads before showing the buttons", () => {
    threads = { isPending: true };
    render(card());
    expect(screen.queryByRole("button")).toBeNull();
  });

  test("a free game has one way to ask, for nothing", () => {
    render(card({ price: 0 }));
    expect(screen.getByText("Free")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Make an offer" })).toBeNull();
    click("Ask for this game");
    click("Send to Nando");
    expect(mutate.mock.calls[0]![0]).toMatchObject({ action: "makeOffer", amount: 0 });
  });

  test("a withdrawn request for a free game can be sent again", () => {
    const thread = threadWith({ offerAmount: 0, offerListedPrice: 0 });
    threads = { data: [thread], isPending: false };
    const view = render(card({ price: 0 }));
    expect(screen.queryByRole("button", { name: "Change offer" })).toBeNull();
    threads = { data: [{ ...thread, offerState: "withdrawn" }], isPending: false };
    view.rerender(card({ price: 0 }));
    click("Ask again");
    expect(mutate.mock.calls[0]![0]).toMatchObject({ action: "changeOffer", amount: 0 });
  });

  test("pending takes questions but no offers, and names nobody", () => {
    render(card({ status: "pending" }));
    expect(screen.getByRole("status").textContent).toBe("Pending: the seller accepted an offer");
    expect(screen.getAllByRole("button")).toHaveLength(1);
    click("Ask a question");
    type("Question for Nando Pena", "Still there?");
    click("Send message");
    expect(mutate.mock.calls[0]![0]).toMatchObject({
      action: "startConversation",
      recipientId: "seller",
      listingId: "l1",
      text: "Still there?",
    });
  });

  test("traded starts no new thread but keeps an existing one", () => {
    const view = render(card({ status: "complete" }));
    expect(screen.getByText("This game has been traded")).toBeTruthy();
    expect(screen.queryByRole("button")).toBeNull();
    threads = { data: [threadWith({ offerState: null })], isPending: false };
    view.rerender(card({ status: "complete" }));
    expect(screen.getByLabelText("Message to Nando")).toBeTruthy();
  });

  test("a question confirms it was sent, and says when they already talk", () => {
    mutate.mockImplementation((_action, options) => options.onSuccess?.("c9"));
    existing = { $id: "c9" };
    render(card());
    click("Ask a question");
    expect(screen.getByText(/already talking with Nando Pena/)).toBeTruthy();
    type("Question for Nando Pena", "Hi");
    click("Send message");
    expect(screen.getByRole("status").textContent).toContain("Message sent.");
    expect(button("Make an offer")).toBeTruthy();
  });

  test("signed-out visitors come back to the listing", () => {
    threads = { isPending: true };
    render(card({}, null));
    expect(screen.getByRole("link", { name: "Sign in to buy or offer" }).getAttribute("href")).toBe(
      "/sign-in?returnTo=%2Flistings%2Fl1",
    );
  });
});
