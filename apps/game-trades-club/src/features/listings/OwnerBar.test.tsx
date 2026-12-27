import { afterEach, beforeEach, describe, expect, test, vi } from "vite-plus/test";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/preact";

class GtcActionError extends Error {}
const mutate = vi.fn<(action: Record<string, unknown>) => void>();
const mutateAsync = vi.fn<(action: Record<string, unknown>) => Promise<string>>();
const never = () => new Promise<string>(() => {});
const shop = (id: string, name: string) => ({ $id: id, name, city: "Austin", state: "TX" });
let shops: object[] | undefined;
let action: { isPending: boolean; error: Error | null };
let threads: object[] | undefined;

vi.mock("@omnium/query", () => ({
  GtcActionError,
  useGtcAction: () => ({ ...action, mutate, mutateAsync, reset: vi.fn() }),
  useListingThreads: () => ({ data: threads }),
  useShops: () => ({ data: shops }),
  useConversation: () => ({ isPending: true }),
}));

const { OwnerBar } = await import("./OwnerBar");
const { ListingEditForm } = await import("./ListingEditForm");

const listing = { $id: "l1", gameName: "Temporum", status: "open", price: 1500, condition: "new" };
const person = (name: string, offerState: string | null, more: object = {}) => ({
  $id: `c-${name}`,
  senderId: name,
  recipientId: "me",
  listingId: "l1",
  otherUserId: name,
  otherUser: { name: `${name} Lee` },
  ...(offerState && {
    offerAmount: 1200,
    offerBy: name,
    offerListedPrice: 1500,
    offerState,
    offerVersion: 3,
    offerExpiresAt: "2999-01-01T00:00:00.000Z",
  }),
  ...more,
});

const bar = (status: string, isEditing = false) => (
  <OwnerBar
    listing={{ ...listing, status } as never}
    meId="me"
    isEditing={isEditing}
    onEdit={vi.fn()}
  />
);
const region = () => screen.getByRole("region", { name: "Owner controls" });
const buttons = () => screen.getAllByRole("button").map((item) => item.textContent);
const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const dialog = () => screen.getByRole("dialog");
const clickIn = (name: string) => fireEvent.click(within(dialog()).getByRole("button", { name }));
const sent = () => (mutateAsync.mock.lastCall ?? mutate.mock.lastCall)?.[0];

describe("<OwnerBar />", () => {
  beforeEach(() => {
    action = { isPending: false, error: null };
    threads = [];
    mutate.mockReset();
    mutateAsync.mockReset().mockImplementation(never);
    window.location.href = "http://localhost/listings/l1";
  });
  afterEach(cleanup);

  test("an open listing counts the offers that need an answer, and can't be set Pending", () => {
    const view = render(bar("open"));
    expect(region().textContent).toContain("Visible in Browse. No offers yet.");
    expect(buttons()).toEqual(["Edit listing", "Mark as traded", "Delete"]);
    threads = [
      person("Dana", "live"),
      person("Priya", "live"),
      person("Sam", "live", { offerBy: "me" }),
      person("Marcus", null),
    ];
    view.rerender(bar("open"));
    expect(region().textContent).toContain("2 offers are waiting for your answer.");
  });

  test("open to traded: outside the club, closing the waiting offers", () => {
    threads = [person("Dana", "live"), person("Sam", "live", { offerBy: "me" })];
    render(bar("open"));
    click("Mark as traded");
    expect(dialog().textContent).toContain("The 2 waiting offers close");
    clickIn("Mark as traded");
    expect(sent()).toEqual({ action: "completeListing", listingId: "l1", conversationId: null });
  });

  test("pending names the buyer and price; traded sends the deal it is about", () => {
    threads = [person("Priya", "held"), person("Dana", "accepted")];
    render(bar("pending"));
    expect(region().textContent).toContain("Dana is buying this for $12");
    expect(region().textContent).toContain("Other offers are on hold.");
    expect(buttons()).toEqual(["Mark as traded", "Cancel deal", "Edit listing", "Delete"]);
    click("Mark as traded");
    expect(dialog().textContent).toContain("Do this once you've met and been paid $12.");
    clickIn("Mark as traded");
    expect(sent()).toEqual({
      action: "completeListing",
      listingId: "l1",
      conversationId: "c-Dana",
    });
  });

  test("pending to open: cancels the deal, with a message", () => {
    threads = [person("Dana", "accepted")];
    render(bar("pending"));
    click("Cancel deal");
    expect(dialog().textContent).toContain("Cancel the deal with Dana?");
    expect(dialog().textContent).toContain("any offers on hold come back");
    fireEvent.input(screen.getByLabelText("Message (optional)"), { target: { value: "Sorry" } });
    clickIn("Cancel deal");
    expect(sent()).toEqual({
      action: "cancelDeal",
      conversationId: "c-Dana",
      version: 3,
      note: "Sorry",
    });
  });

  test("the buyer cancelling first is explained", () => {
    threads = [person("Dana", "accepted")];
    const view = render(bar("pending"));
    click("Cancel deal");
    threads = [person("Dana", "cancelled", { offerVersion: 4 })];
    view.rerender(bar("open"));
    expect(within(dialog()).getByRole("heading").textContent).toBe("The deal was cancelled");
    expect(within(dialog()).getAllByRole("button")).toHaveLength(1);
  });

  test("delete while pending explains why not, and offers to cancel the deal", () => {
    threads = [person("Dana", "accepted")];
    render(bar("pending"));
    click("Delete");
    expect(dialog().textContent).toContain("You agreed to sell this to Dana.");
    expect(mutateAsync).not.toHaveBeenCalled();
    clickIn("Cancel deal");
    expect(dialog().textContent).toContain("Cancel the deal with Dana?");
  });

  test("the delete explanation follows a deal that ends meanwhile", () => {
    threads = [person("Dana", "accepted")];
    const view = render(bar("pending"));
    click("Delete");
    threads = [person("Dana", "cancelled")];
    view.rerender(bar("open"));
    expect(within(dialog()).getByRole("heading").textContent).toBe("You can delete it now");
  });

  test("traded to open: shows who bought it, and reopens", () => {
    threads = [person("Dana", "traded"), person("Priya", "closed")];
    render(bar("complete"));
    expect(region().textContent).toContain("Traded to Dana for $12");
    expect(buttons()).toEqual(["Reopen listing", "Delete"]);
    click("Reopen listing");
    clickIn("Reopen listing");
    expect(sent()).toEqual({ action: "reopenListing", listingId: "l1" });
  });

  test("a game traded outside the club names nobody", () => {
    threads = [person("Dana", "closed")];
    render(bar("complete"));
    expect(region().textContent).toContain("Traded outside the club");
    expect(region().textContent).toContain("Waiting offers were closed.");
    expect(region().textContent).not.toContain("Dana");
  });

  test("a free game has no price", () => {
    threads = [person("Dana", "accepted", { offerAmount: 0, offerListedPrice: 0 })];
    render(bar("pending"));
    expect(region().textContent).toContain("You're giving this to Dana");
    expect(region().textContent).not.toContain("$");
  });

  test("doesn't act on a deal it hasn't loaded", () => {
    threads = undefined;
    const view = render(bar("pending"));
    const traded = () => screen.getByRole("button", { name: "Mark as traded" });
    expect((traded() as HTMLButtonElement).disabled).toBe(true);
    // Pending from before offers existed: nothing to cancel, but it can still be finished.
    threads = [];
    view.rerender(bar("pending"));
    expect((traded() as HTMLButtonElement).disabled).toBe(false);
    expect(screen.queryByRole("button", { name: "Cancel deal" })).toBeNull();
  });

  test("a listing that changes while deciding asks to check again", () => {
    threads = [person("Dana", "live")];
    const view = render(bar("open"));
    click("Mark as traded");
    threads = [person("Dana", "accepted")];
    view.rerender(bar("pending"));
    expect(within(dialog()).getByRole("heading").textContent).toBe("This listing changed");
    clickIn("Close");
    expect(mutateAsync).not.toHaveBeenCalled();
  });

  test("a refusal shows its reason", () => {
    render(bar("complete"));
    action = { isPending: false, error: new GtcActionError("Try again in a moment.") };
    click("Reopen listing");
    expect(within(dialog()).getByRole("alert").textContent).toBe("Try again in a moment.");
  });

  test("focus goes back to the button, or to the bar once done", async () => {
    render(bar("complete"));
    const opener = screen.getByRole("button", { name: "Reopen listing" });
    fireEvent.click(opener);
    clickIn("Cancel");
    await waitFor(() => expect(document.activeElement).toBe(opener));
    mutateAsync.mockResolvedValue("l1");
    fireEvent.click(opener);
    clickIn("Reopen listing");
    await waitFor(() => expect(document.activeElement).toBe(region()));
  });

  test("delete asks first, moves focus into the dialog and back", async () => {
    render(bar("open"));
    const opener = screen.getByRole("button", { name: "Delete" });
    fireEvent.click(opener);
    expect(within(dialog()).getByRole("heading").textContent).toBe("Delete this listing?");
    expect(dialog().contains(document.activeElement)).toBe(true);
    expect(mutateAsync).not.toHaveBeenCalled();
    clickIn("Cancel");
    await waitFor(() => expect(document.activeElement).toBe(opener));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(mutateAsync).not.toHaveBeenCalled();
  });

  test("a deleted listing goes to Browse, even when it left the page first", async () => {
    let reply = (_id: string) => {};
    mutateAsync.mockReturnValue(new Promise((resolve) => (reply = resolve)));
    const view = render(bar("complete"));
    click("Delete");
    clickIn("Delete listing");
    expect(sent()).toEqual({ action: "deleteListing", listingId: "l1" });
    // Realtime can report the delete before the reply to it arrives.
    view.unmount();
    expect(window.location.pathname).toBe("/listings/l1");
    reply("l1");
    await waitFor(() => expect(window.location.pathname).toBe("/browse"));
  });

  test("a failed delete says so and stays on the page", async () => {
    mutateAsync.mockRejectedValue(new Error("Failed to fetch"));
    const view = render(bar("open"));
    click("Delete");
    clickIn("Delete listing");
    action = { isPending: false, error: new Error("Failed to fetch") };
    view.rerender(bar("open"));
    expect((await within(dialog()).findByRole("alert")).textContent).toBe(
      "The listing wasn't deleted. Try again.",
    );
    expect(window.location.pathname).toBe("/listings/l1");
  });

  test("a deal that arrives while deciding stops the delete", () => {
    const view = render(bar("open"));
    click("Delete");
    threads = [person("Dana", "accepted")];
    view.rerender(bar("pending"));
    expect(within(dialog()).getByRole("heading").textContent).toBe("This listing changed");
    expect(within(dialog()).queryByRole("button", { name: "Delete listing" })).toBeNull();
  });

  test("loading who bought a traded game doesn't interrupt deleting it", () => {
    threads = undefined;
    const view = render(bar("complete"));
    click("Delete");
    threads = [person("Dana", "traded")];
    view.rerender(bar("complete"));
    expect(within(dialog()).getByRole("heading").textContent).toBe("Delete this listing?");
  });

  test("closing the edit form returns focus to Edit", async () => {
    const view = render(bar("open", true));
    expect(screen.queryByRole("button", { name: "Edit listing" })).toBeNull();
    view.rerender(bar("open"));
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole("button", { name: "Edit listing" })),
    );
  });
});

describe("<ListingEditForm />", () => {
  const onSaved = vi.fn();
  beforeEach(() => {
    action = { isPending: false, error: null };
    shops = [shop("s1", "Dragon's Lair"), shop("s2", "Tribe")];
    onSaved.mockReset();
    mutateAsync.mockReset().mockResolvedValue("l1");
  });
  afterEach(cleanup);
  const form = (more: object = {}) => (
    <ListingEditForm
      listing={{ ...listing, description: "Old", preferredShop: null, ...more } as never}
      addingPhotos={false}
      onCancel={vi.fn()}
      onSaved={onSaved}
    />
  );
  const price = () => screen.getByLabelText<HTMLInputElement>("Price (whole dollars)");
  const radio = (name: string) => screen.getByRole<HTMLInputElement>("radio", { name });
  const pickup = () => screen.getByLabelText<HTMLSelectElement>("Pickup shop");
  const description = () => screen.getByLabelText<HTMLTextAreaElement>("Description");
  const type = (field: HTMLElement, value: string) => fireEvent.input(field, { target: { value } });
  const save = () => click("Save changes");
  const saved = () => mutateAsync.mock.lastCall?.[0]["listing"];

  test("takes focus, and saves what changed", async () => {
    render(form());
    expect(document.activeElement).toBe(screen.getByRole("heading", { name: "Edit listing" }));
    type(price(), "20");
    fireEvent.click(radio("Good"));
    fireEvent.change(pickup(), { target: { value: "s2" } });
    type(description(), " New ");
    save();
    expect(mutateAsync).toHaveBeenCalledWith({
      action: "updateListing",
      listingId: "l1",
      listing: { description: "New", preferredShopId: "s2", condition: "good", price: 2000 },
    });
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
  });

  test("clears the description and the pickup shop", () => {
    render(form({ preferredShop: shop("s1", "Dragon's Lair") }));
    expect(pickup().value).toBe("s1");
    fireEvent.change(pickup(), { target: { value: "" } });
    type(description(), "");
    save();
    expect(saved()).toMatchObject({ description: "", preferredShopId: null });
  });

  test("keeps the listing's shop when the shops haven't loaded", () => {
    shops = undefined;
    render(form({ preferredShop: shop("s9", "Far Shop") }));
    expect(pickup().selectedOptions[0]?.textContent).toContain("Far Shop");
    save();
    expect(saved()).toMatchObject({ preferredShopId: "s9" });
  });

  test("explains a price that can't be saved", () => {
    render(form());
    type(price(), "12.50");
    expect(screen.getByRole("alert").textContent).toBe("Enter a whole dollar amount.");
    expect(price().getAttribute("aria-invalid")).toBe("true");
    type(price(), "100001");
    expect(screen.getByRole("alert").textContent).toBe("Enter $100,000 or less.");
    type(price(), "");
    expect(screen.queryByRole("alert")).toBeNull();
    save();
    expect(screen.getByRole("alert").textContent).toBe("Enter a whole dollar amount.");
    expect(document.activeElement).toBe(price());
    expect(mutateAsync).not.toHaveBeenCalled();
  });

  test("leaves an old price with cents alone until it's changed", () => {
    render(form({ price: 1250 }));
    expect(price().value).toBe("12.50");
    save();
    expect(saved()).not.toHaveProperty("price");
  });

  test("a failed save keeps what was typed", async () => {
    mutateAsync.mockRejectedValue(new Error("Failed to fetch"));
    render(form());
    type(description(), "New");
    save();
    expect((await screen.findByRole("alert")).textContent).toBe(
      "Your changes weren't saved. Try again.",
    );
    expect(description().value).toBe("New");
    expect(onSaved).not.toHaveBeenCalled();
  });

  test("locks the agreed price and condition while a deal is pending", () => {
    const view = render(form());
    type(price(), "20");
    fireEvent.click(radio("Good"));
    // The deal can arrive while the form is open.
    view.rerender(form({ status: "pending" }));
    expect(price().disabled).toBe(true);
    expect(price().value).toBe("15");
    expect(screen.getByRole("group", { name: "Condition" }).matches(":disabled")).toBe(true);
    expect(radio("New").checked).toBe(true);
    expect(screen.getByRole("status").textContent).toContain(
      "can't change while a deal is pending",
    );
    type(description(), "New");
    save();
    expect(saved()).toEqual({ description: "New", preferredShopId: null });
  });
});
