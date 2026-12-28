import { afterEach, beforeEach, expect, test, vi } from "vite-plus/test";
import { cleanup, fireEvent, render, screen } from "@testing-library/preact";

class PhotoMetadataError extends Error {}
const gtc = {
  PhotoMetadataError,
  uploadListingImage: vi.fn<(file: File, userId: string) => Promise<string>>(),
  deleteUploadedImage: vi.fn(async () => {}),
  runGtcAction: vi.fn(async () => ({ ok: true, id: "image-1" })),
};
vi.mock("@omnium/appwrite", () => ({ gtc }));

const { GtcActionError, QueryClientProvider, createQueryClient, gtcKeys, useAddListingImage } =
  await import("@omnium/query");

function Probe() {
  const { mutate, error } = useAddListingImage();
  const file = new File(["x"], "shelf.jpg");
  return (
    <>
      <button onClick={() => mutate({ listingId: "l1", file })}>Add</button>
      <p>
        {error ? `${error instanceof GtcActionError ? "Shown" : "Hidden"}: ${error.message}` : ""}
      </p>
    </>
  );
}

function add() {
  const client = createQueryClient();
  client.setQueryData(gtcKeys.me, { id: "me" });
  render(
    <QueryClientProvider client={client}>
      <Probe />
    </QueryClientProvider>,
  );
  fireEvent.click(screen.getByRole("button", { name: "Add" }));
}

beforeEach(() => vi.clearAllMocks());
afterEach(cleanup);

test("a photo that can't be cleaned gives a reason to show, and isn't attached", async () => {
  gtc.uploadListingImage.mockRejectedValue(new PhotoMetadataError("Not cleaned"));
  add();
  expect(await screen.findByText("Shown: Not cleaned")).toBeTruthy();
  expect(gtc.runGtcAction).not.toHaveBeenCalled();
});

test("other upload errors stay as they are", async () => {
  gtc.uploadListingImage.mockRejectedValue(new Error("Offline"));
  add();
  expect(await screen.findByText("Hidden: Offline")).toBeTruthy();
  expect(gtc.runGtcAction).not.toHaveBeenCalled();
});
