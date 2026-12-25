import { afterEach, beforeEach, describe, expect, test, vi } from "vite-plus/test";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/preact";

const opened = vi.fn();
let threads: { data?: unknown[]; isPending?: boolean; isError?: boolean };

vi.mock("@omnium/query", () => ({
  GtcActionError: Error,
  useGtcAction: () => ({ isPending: false, error: null, mutate: vi.fn(), reset: vi.fn() }),
  useListingThreads: () => ({ ...threads, refetch: vi.fn() }),
  // The real one marks the conversation read.
  useConversation: (id: string) => {
    opened(id);
    return { isPending: true };
  },
}));

const { OffersSection, ThreadScreen } = await import("./OffersSection");

const listing = { $id: "l1", gameName: "Temporum", status: "open", price: 1500 };
const person = (id: string, offer: object = {}) => ({
  $id: `c-${id}`,
  senderId: id,
  recipientId: "me",
  listingId: "l1",
  otherUserId: id,
  otherUser: { name: id },
  lastMessageAt: null,
  offerPreviousAmount: null,
  ...offer,
});
const offer = (offerAmount: number, offerBy: string, more: object = {}) => ({
  offerAmount,
  offerBy,
  offerListedPrice: 1500,
  offerState: "live",
  offerVersion: 1,
  offerExpiresAt: "2999-01-01T00:00:00.000Z",
  ...more,
});
const everyone = () => [
  person("Sam", offer(1300, "me")),
  person("Marcus", {
    lastMessageAt: "2026-12-24T00:00:00.000Z",
    lastSenderId: "Marcus",
    recipientLastReadAt: "2026-12-01T00:00:00.000Z",
  }),
  person("Dana", offer(1200, "Dana", { offerPreviousAmount: 1000 })),
  person("Priya", offer(1500, "Priya")),
];

const section = (wide: boolean, on: object = {}, threadId: string | null = null) => (
  <OffersSection
    listing={{ ...listing, ...on } as never}
    meId="me"
    wide={wide}
    threadId={threadId}
  />
);
const tabs = () => screen.getAllByRole("tab");
const key = (name: string) => fireEvent.keyDown(document.activeElement!, { key: name });

describe("<OffersSection />", () => {
  beforeEach(() => {
    opened.mockClear();
    threads = { data: everyone() };
  });
  afterEach(cleanup);

  test("has a tab per person, questions too, with the seller's turn first", () => {
    render(section(true));
    expect(tabs().map((tab) => tab.textContent)).toEqual([
      "DDana$12, was $10Your turn",
      "PPriya$15, full priceYour turn",
      "SSam$13, your counterWaiting",
      "MMarcusQuestionNew",
    ]);
    expect(screen.getByRole("tabpanel", { name: /Dana/ })).toBeTruthy();
  });

  test("arrow keys move between tabs without opening them", () => {
    render(section(true));
    tabs()[0]!.focus();
    key("ArrowDown");
    expect(document.activeElement).toBe(tabs()[1]);
    key("End");
    expect(document.activeElement).toBe(tabs()[3]);
    key("ArrowDown");
    expect(document.activeElement).toBe(tabs()[0]);
    key("ArrowUp");
    expect(new Set(opened.mock.calls.flat())).toEqual(new Set(["c-Dana"]));
    fireEvent.click(document.activeElement!);
    expect(tabs()[3]!.getAttribute("aria-selected")).toBe("true");
    expect(tabs().map((tab) => tab.tabIndex)).toEqual([-1, -1, -1, 0]);
    expect(opened).toHaveBeenLastCalledWith("c-Marcus");
    expect(screen.getByText("No offer, just a question")).toBeTruthy();
  });

  test("a new offer doesn't replace the conversation being read", () => {
    const view = render(section(true));
    threads = { data: [person("Zoe", offer(1400, "Zoe")), ...everyone()] };
    view.rerender(section(true));
    expect(tabs()[0]!.textContent).toContain("Zoe");
    expect(screen.getByRole("tabpanel", { name: /Dana/ })).toBeTruthy();
  });

  test("the deal comes first while the others are on hold", () => {
    threads = {
      data: [
        person("Priya", offer(1500, "Priya")),
        person("Dana", offer(1200, "Dana", { offerState: "accepted" })),
      ],
    };
    render(section(true, { status: "pending" }));
    expect(tabs().map((tab) => tab.textContent)).toEqual([
      "DDana$12Deal",
      "PPriya$15, full priceOn hold",
    ]);
  });

  test("on phones it is a list that opens nothing by itself", async () => {
    render(section(false, {}, "c-Priya"));
    expect(screen.queryByRole("tab")).toBeNull();
    expect(opened).not.toHaveBeenCalled();
    const links = screen.getAllByRole("link");
    expect(links.map((link) => link.getAttribute("href"))).toContain("/listings/l1?thread=c-Dana");
    await waitFor(() => expect(document.activeElement).toBe(links[1]));
  });

  test("says when nobody has written, and when loading failed", () => {
    threads = { data: [] };
    render(section(true));
    expect(screen.getByText(/Nobody has written yet/)).toBeTruthy();
    cleanup();
    threads = { isError: true };
    render(section(true));
    expect(screen.getByRole("button", { name: "Try again" })).toBeTruthy();
  });

  test("a person's own screen has the way back, and takes focus", async () => {
    render(<ThreadScreen listing={listing as never} meId="me" threadId="c-Dana" />);
    const heading = screen.getByRole("heading", { level: 1, name: "Dana" });
    await waitFor(() => expect(document.activeElement).toBe(heading));
    expect(screen.getByRole("link", { name: "All offers for Temporum" }).getAttribute("href")).toBe(
      "/listings/l1",
    );
    cleanup();
    render(<ThreadScreen listing={listing as never} meId="me" threadId="gone" />);
    expect(screen.getByRole("alert").textContent).toBe("We can't find that conversation.");
  });
});
