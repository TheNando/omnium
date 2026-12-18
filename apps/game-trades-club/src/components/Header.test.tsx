import { afterEach, beforeEach, describe, expect, test, vi } from "vite-plus/test";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/preact";

const signOut = vi.fn();
let me: { data: unknown; isPending: boolean };
let unread = 0;
let location = { url: "/browse", path: "/browse" };

vi.mock("preact-iso", () => ({ useLocation: () => location }));
vi.mock("@omnium/query", () => ({
  useMe: () => me,
  useUnreadCount: () => unread,
  useSignOut: () => ({ mutate: signOut }),
}));

const { Header } = await import("./Header");

const member = {
  id: "u1",
  email: "player@example.com",
  name: "Robin",
  avatarUrl: null,
  isAdmin: false,
};

const mainNav = () => within(screen.getAllByRole("navigation", { name: "Main" })[0]!);

describe("<Header />", () => {
  beforeEach(() => {
    me = { data: null, isPending: false };
    unread = 0;
    location = { url: "/browse", path: "/browse" };
    signOut.mockReset();
  });

  afterEach(() => cleanup());

  test("signed out: marks the current page and links to sign in and selling", () => {
    location = { url: "/shops?city=sa", path: "/shops" };
    render(<Header />);

    expect(mainNav().getByRole("link", { name: "Pickup shops" }).getAttribute("aria-current")).toBe(
      "page",
    );
    expect(mainNav().getByRole("link", { name: "Browse" }).getAttribute("aria-current")).toBeNull();
    expect(mainNav().queryByRole("link", { name: /Messages/ })).toBeNull();
    expect(screen.getAllByRole("link", { name: "Sign in" })[0]!.getAttribute("href")).toBe(
      "/sign-in?returnTo=%2Fshops%3Fcity%3Dsa",
    );
    expect(screen.getAllByRole("link", { name: "Sell a game" })[0]!.getAttribute("href")).toBe(
      "/add-listing",
    );
  });

  test("while the session loads, shows no sign-in link or loading text", () => {
    me = { data: undefined, isPending: true };
    render(<Header />);
    expect(screen.queryByRole("link", { name: "Sign in" })).toBeNull();
    expect(screen.queryByText(/Checking/)).toBeNull();
  });

  test("signed in: shows Messages with the unread count", () => {
    me = { data: member, isPending: false };
    unread = 2;
    render(<Header />);
    const messages = mainNav().getByRole("link", { name: "Messages 2 unread" });
    expect(messages.getAttribute("href")).toBe("/inbox");
  });

  test("the account menu opens, lists account links, and closes on Escape", () => {
    me = { data: { ...member, isAdmin: true }, isPending: false };
    render(<Header />);

    const button = screen.getByRole("button", { name: "Your account" });
    expect(button.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(button);
    expect(button.getAttribute("aria-expanded")).toBe("true");

    const menu = within(screen.getByRole("menu", { name: "Account" }));
    expect(menu.getByRole("menuitem", { name: "Profile" }).getAttribute("href")).toBe("/users/u1");
    expect(menu.getByRole("menuitem", { name: "Shops" }).getAttribute("href")).toBe("/admin/shops");
    expect(menu.getByRole("menuitem", { name: "Game ranks" }).getAttribute("href")).toBe(
      "/admin/ranks",
    );
    expect(document.activeElement).toBe(menu.getByRole("menuitem", { name: "Inbox" }));

    fireEvent.click(menu.getByRole("menuitem", { name: "Sign out" }));
    expect(signOut).toHaveBeenCalled();
    expect(screen.queryByRole("menu")).toBeNull();

    fireEvent.click(button);
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("menu")).toBeNull();
    expect(document.activeElement).toBe(button);
  });

  test("the mobile menu toggles with the menu button", () => {
    render(<Header />);
    const toggle = screen.getByRole("button", { name: "Menu" });
    const panel = document.getElementById(toggle.getAttribute("aria-controls")!)!;
    expect(panel.hidden).toBe(true);
    fireEvent.click(toggle);
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    expect(panel.hidden).toBe(false);
  });

  test("Escape closes the mobile menu and returns focus to the menu button", () => {
    render(<Header />);
    const toggle = screen.getByRole("button", { name: "Menu" });
    fireEvent.click(toggle);
    const panel = document.getElementById(toggle.getAttribute("aria-controls")!)!;
    within(panel).getByRole("link", { name: "Browse" }).focus();

    fireEvent.keyDown(document, { key: "Escape" });
    expect(panel.hidden).toBe(true);
    expect(document.activeElement).toBe(toggle);
  });

  test("the account button points at the menu only while it is open", () => {
    me = { data: member, isPending: false };
    render(<Header />);
    const button = screen.getByRole("button", { name: "Your account" });
    expect(button.hasAttribute("aria-controls")).toBe(false);
    fireEvent.click(button);
    expect(button.getAttribute("aria-controls")).toBe(screen.getByRole("menu").id);
  });

  test("Tab leaves the account menu from its button", () => {
    me = { data: member, isPending: false };
    render(<Header />);
    const button = screen.getByRole("button", { name: "Your account" });
    fireEvent.click(button);
    fireEvent.keyDown(screen.getByRole("menuitem", { name: "Inbox" }), { key: "Tab" });
    expect(screen.queryByRole("menu")).toBeNull();
    expect(document.activeElement).toBe(button);
  });
});
