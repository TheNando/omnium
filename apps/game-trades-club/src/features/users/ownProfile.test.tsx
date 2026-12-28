import { afterEach, beforeEach, describe, expect, test, vi } from "vite-plus/test";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/preact";
import { LocationProvider, Route, Router } from "preact-iso";

// The real router, query hooks and site header, over a pretend Appwrite.
const EMAIL = "nando@example.com";
let savedName: string;
let viewerId: string | null;
let listings: unknown[];
const gtc = {
  getCurrentUser: vi.fn(async () =>
    viewerId
      ? { id: viewerId, email: EMAIL, name: savedName, avatarUrl: null, isAdmin: false }
      : null,
  ),
  getProfile: vi.fn(async (id: string) => ({
    $id: id,
    $createdAt: "2026-12-16T12:00:00.000Z",
    name: savedName,
    avatarUrl: null,
  })),
  listListings: vi.fn(async () => listings),
  listConversations: vi.fn(async () => [] as unknown[]),
  listInboxThreads: vi.fn(async () => []),
  subscribeToConversations: () => () => {},
  setDisplayName: vi.fn(async (name: string) => {
    savedName = name;
  }),
  listingThumbUrl: (id: string) => id,
  gameThumbUrl: (id: string) => id,
};
vi.mock("@omnium/appwrite", () => ({ gtc }));
vi.mock("./BggSection", () => ({ BggSection: () => <p>BGG account</p> }));

const { QueryClientProvider, createQueryClient } = await import("@omnium/query");
const { Header } = await import("../../components/Header");
const { UsersPage } = await import("./UsersPage");

const game = (gameName: string) => ({
  $id: gameName,
  userId: "nando",
  gameName,
  status: "open",
  price: 500,
  condition: "new",
  coverImageId: null,
  gameImageFileId: null,
});

const open = (path: string) => {
  history.pushState(null, "", path);
  return render(
    <QueryClientProvider client={createQueryClient()}>
      <LocationProvider>
        <Header />
        <Router>
          <Route path="/users/:id/:tab?" component={UsersPage} />
          <Route default component={() => <p>Other page</p>} />
        </Router>
      </LocationProvider>
    </QueryClientProvider>,
  );
};
const tabs = async () => within(await screen.findByRole("navigation", { name: "Your profile" }));
const currentTab = async () =>
  (await tabs())
    .getAllByRole("link")
    .filter((link) => link.getAttribute("aria-current") === "page")
    .map((link) => link.textContent);
const listingsHeading = (name: string) => screen.findByRole("heading", { level: 2, name });

beforeEach(() => {
  vi.clearAllMocks();
  savedName = "Nando Pena";
  viewerId = "nando";
  listings = [game("Parkade")];
});
afterEach(cleanup);

describe("your tabs", () => {
  test("each has its own URL, and the back button returns to the last one", async () => {
    open("/users/nando");
    expect(await currentTab()).toEqual(["Listings"]);
    await listingsHeading("Your listings");
    expect(screen.queryByText("BGG account")).toBeNull();

    fireEvent.click((await tabs()).getByRole("link", { name: "BoardGameGeek" }));
    await screen.findByText("BGG account");
    expect(location.pathname).toBe("/users/nando/bgg");
    expect(await currentTab()).toEqual(["BoardGameGeek"]);
    expect(screen.queryByRole("heading", { name: "Your listings" })).toBeNull();

    // What the browser does on Back.
    history.replaceState(null, "", "/users/nando");
    dispatchEvent(new PopStateEvent("popstate"));
    await listingsHeading("Your listings");
    expect(await currentTab()).toEqual(["Listings"]);
  });

  test("a reload opens the tab in the URL, without showing the listings first", async () => {
    let answer = () => {};
    gtc.getCurrentUser.mockImplementationOnce(async () => {
      await new Promise<void>((resolve) => (answer = resolve));
      return { id: "nando", email: EMAIL, name: savedName, avatarUrl: null, isAdmin: false };
    });
    open("/users/nando/bgg");
    await screen.findByRole("heading", { level: 1, name: "Nando Pena" });
    expect(screen.queryByRole("heading", { level: 2 })).toBeNull();
    answer();
    await screen.findByText("BGG account");
    expect(await currentTab()).toEqual(["BoardGameGeek"]);
  });

  test.each([
    ["another member", "dana"],
    ["someone signed out", null],
  ])("%s gets your listings, not the private tab", async (_who, id) => {
    viewerId = id;
    open("/users/nando/bgg");
    await listingsHeading("Nando's games");
    await screen.findByRole("heading", { level: 3, name: "Parkade" });
    expect(screen.queryByText("BGG account")).toBeNull();
    expect(screen.queryByRole("navigation", { name: "Your profile" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Edit profile" })).toBeNull();
  });

  test("still shows the listings when it can't tell who is looking", async () => {
    gtc.getCurrentUser.mockRejectedValueOnce(new Error("offline"));
    open("/users/nando/bgg");
    await listingsHeading("Nando's games");
    expect(screen.queryByText("BGG account")).toBeNull();
  });

  test("a tab that doesn't exist is a 404", async () => {
    open("/users/nando/nope");
    await screen.findByText("Error 404");
  });
});

describe("your listings", () => {
  test("mark the ones with unread messages", async () => {
    listings = [game("Parkade"), game("Frag")];
    gtc.listConversations.mockResolvedValue([
      {
        listingId: "Frag",
        senderId: "dana",
        recipientId: "nando",
        lastSenderId: "dana",
        lastMessageAt: "2026-12-02T00:00:00.000Z",
        senderLastReadAt: "2026-12-01T00:00:00.000Z",
        recipientLastReadAt: "2026-12-01T00:00:00.000Z",
      },
    ]);
    open("/users/nando");
    const card = async (name: string) =>
      (await screen.findByRole("heading", { level: 3, name })).closest("li")!;
    const frag = await card("Frag");
    await waitFor(() => expect(frag.textContent).toMatch(/unread/i));
    expect((await card("Parkade")).textContent).not.toMatch(/unread/i);
  });

  test("with none yet, link to Sell and the BGG import", async () => {
    listings = [];
    open("/users/nando");
    const empty = await screen.findByRole("heading", { name: "You haven't listed anything yet" });
    const links = within(empty.parentElement!).getAllByRole("link");
    expect(links.map((link) => link.getAttribute("href"))).toEqual(["/add-listing", "/import/bgg"]);
  });
});

describe("editing your name", () => {
  const nameField = () => screen.getByLabelText<HTMLInputElement>("Name");
  const typeName = (value: string) => fireEvent.input(nameField(), { target: { value } });
  const press = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
  const openForm = async () => {
    open("/users/nando");
    fireEvent.click(await screen.findByRole("button", { name: "Edit profile" }));
  };

  test("starts with your name, and shows your email as text", async () => {
    await openForm();
    expect(nameField().value).toBe("Nando Pena");
    expect(document.activeElement).toBe(nameField());
    expect(screen.getByText(EMAIL).tagName).toBe("DD");
    expect(screen.getAllByRole("textbox")).toEqual([nameField()]);
  });

  test("a saved name shows in the page and site headers without a reload", async () => {
    await openForm();
    typeName("  Zoe Pena ");
    press("Save changes");
    await screen.findByRole("heading", { level: 1, name: "Zoe Pena" });
    expect(gtc.setDisplayName.mock.calls[0]![0]).toBe("Zoe Pena");
    await waitFor(() =>
      expect(screen.getByRole("banner").querySelector("button .font-display")!.textContent).toBe(
        "Z",
      ),
    );
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Edit profile" }));
  });

  test("a name that is too short says why and keeps what you typed", async () => {
    await openForm();
    typeName("N");
    press("Save changes");
    await screen.findByText("Use at least 2 characters.");
    expect(nameField().value).toBe("N");
    expect(nameField().getAttribute("aria-invalid")).toBe("true");
    expect(gtc.setDisplayName).not.toHaveBeenCalled();
  });

  test("a name that didn't save says why, keeps what you typed, and can be retried", async () => {
    gtc.setDisplayName.mockRejectedValueOnce(new Error("Too many attempts."));
    await openForm();
    typeName("Zoe Pena");
    press("Save changes");
    expect((await screen.findByRole("alert")).textContent).toBe("Too many attempts.");
    expect(nameField().value).toBe("Zoe Pena");
    press("Save changes");
    await screen.findByRole("heading", { level: 1, name: "Zoe Pena" });
  });

  test("Cancel changes nothing", async () => {
    await openForm();
    typeName("Zoe Pena");
    press("Cancel");
    await screen.findByRole("heading", { level: 1, name: "Nando Pena" });
    expect(gtc.setDisplayName).not.toHaveBeenCalled();
    press("Edit profile");
    expect(nameField().value).toBe("Nando Pena");
  });
});
