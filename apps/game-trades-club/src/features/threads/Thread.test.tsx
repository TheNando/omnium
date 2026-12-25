import { afterEach, beforeEach, describe, expect, test, vi } from "vite-plus/test";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/preact";

class GtcActionError extends Error {}
type Options = { onSuccess?: (id: string) => void };
const mutate = vi.fn<(action: Record<string, unknown>, options: Options) => void>();
let action: { isPending: boolean; isSuccess?: boolean; error: Error | null };
let detail: { data?: unknown; isPending: boolean };

vi.mock("@omnium/query", () => ({
  GtcActionError,
  useGtcAction: () => ({ ...action, mutate, reset: vi.fn() }),
  useConversation: () => detail,
}));

const { Thread } = await import("./Thread");

const listing = { status: "open", price: 1500, preferredShop: { name: "The Printed Meeple" } };
const conversation = {
  $id: "c1",
  senderId: "dana",
  recipientId: "nando",
  listingId: "l1",
  offerAmount: 1200,
  offerListedPrice: 1500,
  offerBy: "dana",
  offerState: "live",
  offerVersion: 2,
  offerExpiresAt: "2999-01-01T00:00:00.000Z",
};
const counter = { offerAmount: 1300, offerBy: "nando", offerVersion: 3 };
const names: Record<string, string> = { dana: "Dana Lee", nando: "Nando Pena" };

type Change = Record<string, unknown>;
let messages: object[] | null;
/** The thread as `meId` sees it. */
const thread = (meId: "dana" | "nando", offer: Change = {}, on: Change | null = {}) => {
  const seen = {
    ...conversation,
    ...offer,
    otherUser: { name: names[meId === "dana" ? "nando" : "dana"] },
  };
  detail = messages
    ? { data: { conversation: seen, messages }, isPending: false }
    : { isPending: true };
  return (
    <Thread
      conversation={seen as never}
      listing={on && ({ ...listing, ...on } as never)}
      meId={meId}
    />
  );
};
let clock = 0;
const entry = (kind: string, senderId: string, more: Change = {}) => ({
  $id: `m${++clock}`,
  $createdAt: new Date(Date.UTC(2026, 11, 23, 12, clock)).toISOString(),
  senderId,
  kind,
  text: "",
  note: null,
  ...more,
});
const load = (...loaded: object[]) => {
  messages = loaded;
};

const button = (name: string) => screen.getByRole("button", { name }) as HTMLButtonElement;
const buttons = () => screen.getAllByRole("button").map((item) => item.textContent);
const click = (name: string) => fireEvent.click(button(name));
const dialog = () => screen.getByRole("dialog");
/** Clicks a button in the open dialog; the thread behind it can have one with the same name. */
const clickIn = (name: string) => fireEvent.click(within(dialog()).getByRole("button", { name }));
const type = (label: string, value: string) =>
  fireEvent.input(screen.getByLabelText(label), { target: { value } });
const sent = () => mutate.mock.calls.at(-1)![0];

describe("<Thread />", () => {
  beforeEach(() => {
    mutate.mockReset();
    action = { isPending: false, error: null };
    messages = null;
    clock = 0;
  });
  afterEach(cleanup);

  test("gives the controls to whoever's turn it is", () => {
    render(thread("nando"));
    expect(buttons()).toEqual(["Accept $12", "Counter", "Reject", "Send message"]);
    cleanup();
    render(thread("dana"));
    expect(buttons()).toEqual(["Change offer", "Withdraw", "Send message"]);
    cleanup();
    render(thread("dana", counter));
    expect(screen.getByText("Your turn: Nando countered")).toBeTruthy();
    expect(buttons()).toEqual(["Accept $13", "Change offer", "Reject", "Send message"]);
    cleanup();
    render(thread("nando", counter));
    expect(buttons()).toEqual(["Withdraw counter", "Send message"]);
  });

  test("a changed offer shows both amounts, in words too, and is in the conversation", () => {
    load(
      entry("offer", "dana", { offerVersion: 1, offerAmount: 1000 }),
      entry("change", "dana", { offerVersion: 2, offerAmount: 1200, offerPreviousAmount: 1000 }),
    );
    const { container } = render(thread("nando"));
    expect(screen.getByText("Changed")).toBeTruthy();
    expect(container.querySelector("del")!.textContent).toBe("$10");
    expect(container.querySelector("del")!.getAttribute("aria-hidden")).toBe("true");
    expect(screen.getByText("Was $10, now $12.")).toBeTruthy();
    expect(
      screen.getByText("Dana changed the offer from $10 to $12. You're asking $15."),
    ).toBeTruthy();
    const log = within(screen.getByRole("log"));
    expect(log.getByText(/Dana changed the offer:/)).toBeTruthy();
    expect(log.getByText("from $10 to $12")).toBeTruthy();
  });

  test("an amount that answers a counter doesn't read as the buyer's own change", () => {
    load(
      entry("offer", "dana", { offerVersion: 1, offerAmount: 1000 }),
      entry("counter", "nando", { offerVersion: 2, offerAmount: 1400, offerPreviousAmount: 1000 }),
      entry("change", "dana", { offerVersion: 3, offerAmount: 1200, offerPreviousAmount: 1400 }),
    );
    render(thread("nando", { offerVersion: 3 }));
    expect(
      screen.getByText("You asked for $14. Dana offered $12 instead. You're asking $15."),
    ).toBeTruthy();
  });

  test("shows the note sent with an offer as a message", () => {
    load(
      entry("offer", "dana", { offerVersion: 1, offerAmount: 1200, note: "Any evening" }),
      entry("text", "nando", { text: "Sounds good" }),
    );
    render(thread("nando", { offerVersion: 1 }));
    expect(screen.getByText("Any evening")).toBeTruthy();
    expect(screen.getByText("Sounds good")).toBeTruthy();
  });

  test("accepts the version that was shown, with a message", () => {
    render(thread("nando"));
    click("Accept $12");
    expect(dialog().textContent).toContain("Accept Dana's $12 offer?");
    type("Message (optional)", " Saturday? ");
    clickIn("Accept $12");
    expect(sent()).toEqual({
      action: "answerOffer",
      answer: "accept",
      conversationId: "c1",
      version: 2,
      note: "Saturday?",
    });
  });

  test("an accept on an outdated offer says so, and asks again with the new amount", () => {
    const view = render(thread("nando"));
    click("Accept $12");
    clickIn("Accept $12");
    action = { isPending: false, error: new GtcActionError("This offer changed.") };
    view.rerender(thread("nando"));
    expect(within(dialog()).getByRole("alert").textContent).toBe("This offer changed.");
    view.rerender(thread("nando", { offerAmount: 1000, offerVersion: 3 }));
    expect(within(dialog()).getByRole("heading").textContent).toBe("This offer changed");
    expect(dialog().textContent).toContain(
      "Dana changed it from $12 to $10 while you were deciding. Nothing was accepted.",
    );
    expect(dialog().textContent).toContain("Was $12, now $10.");
    expect(mutate).toHaveBeenCalledTimes(1);
    clickIn("Accept $10");
    expect(sent()).toMatchObject({ answer: "accept", version: 3 });
  });

  test("an offer withdrawn while deciding can't be accepted", () => {
    const view = render(thread("nando"));
    click("Accept $12");
    view.rerender(thread("nando", { offerState: "withdrawn", offerVersion: 3 }));
    expect(within(dialog()).getByRole("heading").textContent).toBe("Dana withdrew this offer");
    expect(dialog().textContent).toContain("Nothing was accepted.");
    expect(within(dialog()).getAllByRole("button")).toHaveLength(1);
  });

  test("our own accept arriving early doesn't look like someone else's change", () => {
    const view = render(thread("nando"));
    click("Accept $12");
    clickIn("Accept $12");
    action = { isPending: true, error: null };
    view.rerender(
      thread("nando", { offerState: "accepted", offerVersion: 3 }, { status: "pending" }),
    );
    expect(dialog().textContent).toContain("Accept Dana's $12 offer?");
    expect(within(dialog()).getByRole("button", { name: "Sending…" })).toBeTruthy();
  });

  test("counters with a whole amount up to the listed price", () => {
    render(thread("nando"));
    click("Counter");
    expect(document.activeElement).toBe(screen.getByLabelText("Your price"));
    type("Your price", "16");
    expect(screen.getByText("Offer $15 or less. That's the listed price.")).toBeTruthy();
    type("Your price", "12");
    expect(screen.getByText("That's already the amount.")).toBeTruthy();
    fireEvent.submit(dialog().querySelector("form")!);
    expect(mutate).not.toHaveBeenCalled();
    type("Your price", "13");
    clickIn("Counter with $13");
    expect(sent()).toMatchObject({ answer: "counter", amount: 1300, version: 2, note: null });
  });

  test("rejects and withdraws", () => {
    render(thread("dana", counter));
    click("Reject");
    clickIn("Reject counter");
    expect(sent()).toMatchObject({ answer: "reject", version: 3 });
    cleanup();
    render(thread("dana"));
    click("Withdraw");
    type("Message (optional)", "Found one");
    clickIn("Withdraw offer");
    expect(sent()).toEqual({
      action: "withdrawOffer",
      conversationId: "c1",
      version: 2,
      note: "Found one",
    });
  });

  test("a counter that arrives while changing the offer is pointed out, and keeps the form", () => {
    const view = render(thread("dana"));
    click("Change offer");
    expect((screen.getByLabelText("New offer") as HTMLInputElement).value).toBe("12");
    type("New offer", "11");
    view.rerender(thread("dana", counter));
    expect(screen.getByRole("alert").textContent).toContain("Nando countered with $13");
    expect((screen.getByLabelText("New offer") as HTMLInputElement).value).toBe("11");
    clickIn("Change to $11");
    expect(sent()).toEqual({
      action: "changeOffer",
      conversationId: "c1",
      version: 3,
      amount: 1100,
      note: null,
    });
  });

  test("a change that comes after the accept explains the deal", () => {
    const view = render(thread("dana"));
    click("Change offer");
    view.rerender(
      thread("dana", { offerState: "accepted", offerVersion: 3 }, { status: "pending" }),
    );
    expect(within(dialog()).getByRole("heading").textContent).toBe("Nando already accepted");
    expect(dialog().textContent).toContain("so $12 is the deal.");
    clickIn("See the deal");
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  test.each([
    ["expired", { offerExpiresAt: "2020-01-01T00:00:00.000Z" }],
    ["cancelled", { offerState: "cancelled" }],
  ])("an offer that is %s can be sent again as it is, or changed", (_name, offer) => {
    render(thread("dana", offer));
    expect(button("Change offer")).toBeTruthy();
    click("Send $12 again");
    expect(sent()).toMatchObject({ action: "changeOffer", amount: 1200, version: 2 });
  });

  test("can't send again above a price that has dropped", () => {
    render(thread("dana", { offerState: "cancelled" }, { price: 1000 }));
    expect(buttons()).toEqual(["Change offer", "Send message"]);
  });

  test("a rejected offer only offers a change, and shows why", () => {
    load(
      entry("offer", "dana", { offerVersion: 1, offerAmount: 1200 }),
      entry("reject", "nando", { offerVersion: 2, offerAmount: 1200, note: "Too low" }),
    );
    render(thread("dana", { offerState: "rejected" }));
    expect(screen.getByText("Nando rejected this offer")).toBeTruthy();
    expect(screen.getByText("“Too low”")).toBeTruthy();
    expect(buttons()).toEqual(["Change offer", "Send message"]);
  });

  test("a free game is given or asked for, without amounts", () => {
    const free = { offerAmount: 0, offerListedPrice: 0 };
    render(thread("nando", free, { price: 0 }));
    expect(buttons()).toEqual(["Give to Dana", "Reject", "Send message"]);
    click("Give to Dana");
    expect(dialog().textContent).toContain("Give this game to Dana?");
    cleanup();
    render(thread("dana", { ...free, offerState: "withdrawn" }, { price: 0 }));
    click("Ask again");
    expect(sent()).toMatchObject({ action: "changeOffer", amount: 0 });
  });

  test("on hold, both sides are told, and nobody can accept", () => {
    render(thread("nando", {}, { status: "pending" }));
    expect(screen.getByText("On hold")).toBeTruthy();
    expect(buttons()).toEqual(["Send message"]);
    cleanup();
    render(thread("dana", {}, { status: "pending" }));
    expect(buttons()).toEqual(["Withdraw offer", "Send message"]);
  });

  test("the buyer can cancel an accepted deal, with a message", () => {
    const deal = { offerState: "accepted", offerVersion: 3 };
    render(thread("dana", deal, { status: "pending" }));
    expect(buttons()).toEqual(["Cancel deal", "Send message"]);
    click("Cancel deal");
    expect(dialog().textContent).toContain("Nando is told, and the game is available again.");
    type("Message (optional)", "Sorry, plans changed");
    clickIn("Cancel deal");
    expect(sent()).toEqual({
      action: "cancelDeal",
      conversationId: "c1",
      version: 3,
      note: "Sorry, plans changed",
    });
  });

  test("a deal can't be cancelled once traded, or from the seller's thread", () => {
    render(thread("dana", { offerState: "traded" }, { status: "complete" }));
    expect(buttons()).toEqual(["Send message"]);
    cleanup();
    render(thread("nando", { offerState: "accepted" }, { status: "pending" }));
    expect(buttons()).toEqual(["Send message"]);
  });

  test("cancelling a deal the seller already ended says so", () => {
    const deal = { offerState: "accepted", offerVersion: 3 };
    const view = render(thread("dana", deal, { status: "pending" }));
    click("Cancel deal");
    view.rerender(
      thread("dana", { offerState: "traded", offerVersion: 4 }, { status: "complete" }),
    );
    expect(within(dialog()).getByRole("heading").textContent).toBe("Traded: it's yours");
    expect(dialog().textContent).toContain("The deal wasn't cancelled.");
    view.rerender(thread("dana", { offerState: "cancelled", offerVersion: 4 }));
    expect(within(dialog()).getByRole("heading").textContent).toBe("The deal was cancelled");
    expect(dialog().textContent).not.toContain("wasn't cancelled");
  });

  test("closing a dialog returns focus to its button, finishing it to the thread", async () => {
    render(thread("nando"));
    const opener = button("Reject");
    opener.focus();
    fireEvent.click(opener);
    expect(opener).not.toBe(document.activeElement);
    fireEvent(dialog(), new Event("cancel", { cancelable: true }));
    await waitFor(() => expect(document.activeElement).toBe(opener));
    expect(screen.queryByRole("dialog")).toBeNull();

    mutate.mockImplementation((_action, options) => options.onSuccess?.("c1"));
    fireEvent.click(opener);
    clickIn("Reject offer");
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole("region", { name: "Offer from Dana" })),
    );
  });

  test("works without a listing, and keeps an unsent message", () => {
    render(thread("dana", { offerState: null, listingId: null, senderId: "x" }, null));
    expect(screen.getByRole("region", { name: "Conversation with Nando Pena" })).toBeTruthy();
    type("Message to Nando", "Hello");
    cleanup();
    render(thread("dana", { offerState: null, listingId: null, senderId: "x" }, null));
    mutate.mockImplementation((_action, options) => options.onSuccess?.("c1"));
    click("Send message");
    expect(sent()).toEqual({ action: "sendMessage", conversationId: "c1", text: "Hello" });
    expect((screen.getByLabelText("Message to Nando") as HTMLTextAreaElement).value).toBe("");
  });
});
