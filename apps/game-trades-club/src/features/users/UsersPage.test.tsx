import { afterEach, beforeEach, describe, expect, test, vi } from "vite-plus/test";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/preact";

type Query = { data?: unknown; isError?: boolean };
let me: Query;
let profile: Query;
let listings: Query;
const refetchProfile = vi.fn();
const refetchListings = vi.fn();
const send = vi.fn();

vi.mock("@omnium/appwrite", () => ({
  gtc: { listingThumbUrl: (id: string) => id, gameThumbUrl: (id: string) => id },
}));
vi.mock("@omnium/query", () => ({
  GtcActionError: Error,
  useMe: () => me,
  useProfile: () => ({ isError: false, ...profile, refetch: refetchProfile }),
  useListings: () => ({ isError: false, ...listings, refetch: refetchListings }),
  useUnreadListingIds: () => new Set(),
  useInboxThreads: () => ({ data: [] }),
  useExistingConversation: () => ({ data: null }),
  useGtcAction: () => ({ isPending: false, error: null, mutate: send }),
}));
vi.mock("./BggSection", () => ({ BggSection: () => <p>BGG account</p> }));

const { UsersPage } = await import("./UsersPage");

const nando = {
  $id: "nando",
  $createdAt: "2026-12-16T12:00:00.000Z",
  name: "Nando Pena",
  avatarUrl: null as string | null,
};
const game = (gameName: string, status = "open") => ({
  $id: gameName,
  gameName,
  status,
  price: 500,
  condition: "new",
  coverImageId: null,
  gameImageFileId: null,
});
const mixed = [
  game("Parkade"),
  game("Rail Pass", "pending"),
  game("Frag"),
  game("One Hit Kill", "complete"),
];

const show = (id = "nando") => render(<UsersPage id={id} />);
const games = () => screen.queryAllByRole("heading", { level: 3 }).map((h) => h.textContent);
const statuses = () => within(screen.getByRole("group", { name: "Show listings by status" }));
const button = (name: string) => screen.getByRole("button", { name });

beforeEach(() => {
  vi.clearAllMocks();
  me = { data: { id: "dana", email: "dana@example.com", name: "Dana" } };
  profile = { data: nando };
  listings = { data: mixed };
});
afterEach(cleanup);

describe("member header", () => {
  test("shows who they are and counts pending games as for sale", () => {
    show();
    expect(screen.getByRole("heading", { level: 1, name: "Nando Pena" })).toBeTruthy();
    expect(screen.getByText("Member since December 2026")).toBeTruthy();
    expect(screen.getByText("3 games for sale · 1 traded")).toBeTruthy();
    expect(document.title).toContain("Nando Pena");
  });

  test.each([
    [[game("Parkade")], "1 game for sale"],
    [[], "Nothing for sale"],
    [[game("Frag", "complete")], "Nothing for sale · 1 traded"],
  ])("words the counts", (data, text) => {
    listings = { data };
    show();
    expect(screen.getByText(text)).toBeTruthy();
  });

  test("shows the picture when there is one", () => {
    profile = { data: { ...nando, avatarUrl: "https://img.test/nando" } };
    const { container } = show();
    expect(container.querySelector("section img")!.getAttribute("src")).toBe(
      "https://img.test/nando",
    );
  });

  test("a member without a name is still readable", () => {
    profile = { data: { ...nando, name: null } };
    show();
    expect(screen.getByRole("heading", { level: 1, name: "A neighbor" })).toBeTruthy();
    expect(screen.getByRole("heading", { level: 2, name: "Games" })).toBeTruthy();
    fireEvent.click(button("Send a message"));
    expect(screen.getByLabelText("Message this member")).toBeTruthy();
  });
});

describe("messaging", () => {
  test("opens the form, and Cancel returns to the button", () => {
    show();
    fireEvent.click(button("Message Nando"));
    expect(screen.getByLabelText("Message Nando").tagName).toBe("TEXTAREA");
    fireEvent.click(button("Cancel"));
    expect(document.activeElement).toBe(button("Message Nando"));
  });

  test("links to the conversation once sent", () => {
    send.mockImplementation((_action, { onSuccess }) => onSuccess("c1"));
    show();
    fireEvent.click(button("Message Nando"));
    fireEvent.input(screen.getByLabelText("Message Nando"), { target: { value: "Hi!" } });
    fireEvent.click(button("Send message"));
    expect(send.mock.calls[0]![0]).toMatchObject({ recipientId: "nando", text: "Hi!" });
    const link = screen.getByRole("link", { name: "Open the conversation" });
    expect(link.getAttribute("href")).toBe("/inbox/c1");
  });

  test("a draft does not carry over to another member", () => {
    const { rerender } = show();
    fireEvent.click(button("Message Nando"));
    profile = { data: { ...nando, $id: "ana", name: "Ana" } };
    rerender(<UsersPage id="ana" />);
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(button("Message Ana")).toBeTruthy();
  });

  test("asks signed-out people to sign in, and brings them back", () => {
    me = { data: null };
    show();
    const link = screen.getByRole("link", { name: "Sign in to message Nando" });
    expect(link.getAttribute("href")).toBe("/sign-in?returnTo=%2Fusers%2Fnando");
  });

  test("offers neither until it knows who is looking", () => {
    me = {};
    show();
    expect(screen.queryByText(/message/i)).toBeNull();
  });
});

describe("listings by status", () => {
  test("starts on Open, and each button's count matches what it shows", () => {
    show();
    expect(
      statuses()
        .getAllByRole("button")
        .map((b) => b.textContent),
    ).toEqual(["Open 2", "Pending 1", "Traded 1"]);
    expect(button("Open 2").getAttribute("aria-pressed")).toBe("true");
    expect(games()).toEqual(["Parkade", "Frag"]);

    fireEvent.click(button("Traded 1"));
    expect(button("Traded 1").getAttribute("aria-pressed")).toBe("true");
    expect(button("Open 2").getAttribute("aria-pressed")).toBe("false");
    expect(games()).toEqual(["One Hit Kill"]);
  });

  test("leaves out a status with no games", () => {
    listings = { data: [game("Parkade"), game("Frag", "complete")] };
    show();
    expect(statuses().queryByRole("button", { name: /Pending/ })).toBeNull();
  });

  test("with only open games there are no buttons", () => {
    listings = { data: [game("Parkade")] };
    show();
    expect(screen.queryByRole("group")).toBeNull();
    expect(games()).toEqual(["Parkade"]);
  });

  test("with no open games it starts on the first status that has some", () => {
    listings = { data: [game("Frag", "complete")] };
    show();
    expect(button("Traded 1").getAttribute("aria-pressed")).toBe("true");
    expect(games()).toEqual(["Frag"]);
  });

  test("says when there are none", () => {
    listings = { data: [] };
    show();
    expect(screen.getByText("Nando has nothing for sale right now")).toBeTruthy();
  });

  test("a failed load keeps the header and can be retried", () => {
    listings = { isError: true };
    show();
    expect(screen.getByRole("heading", { level: 1, name: "Nando Pena" })).toBeTruthy();
    expect(screen.queryByText(/for sale/)).toBeNull();
    fireEvent.click(button("Try again"));
    expect(refetchListings).toHaveBeenCalled();
  });
});

describe("the page", () => {
  test("says when it is loading", () => {
    profile = {};
    show();
    expect(screen.getByRole("status").textContent).toBe("Loading profile");
  });

  test("says when there is no such member", () => {
    profile = { data: null };
    show();
    expect(screen.getByRole("heading", { name: "We can't find this member" })).toBeTruthy();
  });

  test("a failed load can be retried", () => {
    profile = { isError: true };
    show();
    fireEvent.click(button("Try again"));
    expect(refetchProfile).toHaveBeenCalled();
  });
});

describe("what only the member sees", () => {
  test("someone else's profile leaves out the BGG account and email", () => {
    const { container } = show();
    expect(screen.queryByText("BGG account")).toBeNull();
    expect(container.textContent).not.toContain("@");
  });

  test("your own has Sell a game in place of the message button", () => {
    me = { data: { id: "nando", email: "nando@example.com", name: "Nando Pena" } };
    show();
    expect(screen.getByRole("link", { name: "Sell a game" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Message/ })).toBeNull();
    expect(screen.getByRole("heading", { level: 2, name: "Your listings" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Edit profile" })).toBeTruthy();
  });
});
