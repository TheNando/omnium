import { afterEach, beforeEach, describe, expect, test, vi } from "vite-plus/test";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/preact";

const createListing = vi.fn();
const addImage = vi.fn();

vi.mock("@omnium/appwrite", () => ({ gtc: { signInWithGoogle: vi.fn() } }));
vi.mock("@omnium/query", () => ({
  useMe: () => ({ data: { id: "user-1", email: "u@example.com", name: "User" }, isPending: false }),
  useShops: () => ({ data: [] }),
  useGames: (q: string) => ({
    data: q.length >= 2 ? [{ $id: "1", name: "Catan", year: 1995 }] : [],
    isFetching: false,
    isError: false,
  }),
  useGtcAction: () => ({ mutateAsync: createListing }),
  useAddListingImage: () => ({ mutateAsync: addImage }),
}));

const { AddListingPage: AddListing } = await import("./AddListingPage");

describe("<AddListing />", () => {
  beforeEach(() => {
    createListing.mockReset().mockResolvedValue("listing-1");
    let attempts = 0;
    addImage.mockReset().mockImplementation(async () => {
      attempts += 1;
      if (attempts === 1) return "image-1";
      throw new Error("Unable to upload image.");
    });
  });

  afterEach(() => cleanup());

  test("shows a validation error when more than three files are selected", async () => {
    render(<AddListing />);
    await screen.findByText("Add A Listing");
    const files = ["one", "two", "three", "four"].map(
      (name) => new File([name], `${name}.png`, { type: "image/png" }),
    );
    fireEvent.change(screen.getByLabelText("Images"), { target: { files } });
    expect(screen.getByText("You can upload up to 3 images.")).not.toBeNull();
  });

  async function fillAndSubmit() {
    render(<AddListing />);
    await screen.findByText("Add A Listing");
    fireEvent.input(screen.getByLabelText("Game"), { target: { value: "Ca" } });
    await waitFor(() => {
      expect(document.querySelector('#game-list option[label^="Catan"]')).not.toBeNull();
    });
    fireEvent.input(screen.getByLabelText("Game"), { target: { value: "1" } });
    fireEvent.input(screen.getByLabelText("Price ($)"), { target: { value: "25" } });
    fireEvent.change(screen.getByLabelText("Images"), {
      target: {
        files: [
          new File(["front"], "front.png", { type: "image/png" }),
          new File(["back"], "back.png", { type: "image/png" }),
        ],
      },
    });
    fireEvent.submit(screen.getByRole("button", { name: "Publish listing" }).closest("form")!);
  }

  test("creates the listing (price in cents) before uploading, then offers retry/cancel", async () => {
    await fillAndSubmit();
    await waitFor(() => {
      expect(screen.getByText("1 of 2 uploaded")).not.toBeNull();
      expect(screen.getByRole("button", { name: "Retry failed uploads" })).not.toBeNull();
    });
    expect(createListing).toHaveBeenCalledWith({
      action: "createListing",
      listing: expect.objectContaining({ gameId: "1", price: 2500, status: "open" }),
    });
    expect(addImage.mock.calls[0]![0]).toMatchObject({ listingId: "listing-1" });
  });

  test("hides retry controls after cancelling remaining uploads", async () => {
    await fillAndSubmit();
    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Cancel remaining uploads" })).not.toBeNull();
    });
    fireEvent.click(screen.getByRole("button", { name: "Cancel remaining uploads" }));
    await waitFor(() => {
      expect(screen.queryByRole("button", { name: "Retry failed uploads" })).toBeNull();
      expect(
        screen.getByText("Listing created. Remaining image uploads cancelled."),
      ).not.toBeNull();
    });
  });
});
