import { afterEach, beforeEach, describe, expect, test, vi } from "vite-plus/test";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/preact";

class GtcActionError extends Error {}
const addImage = vi.fn<(input: { listingId: string; file: File }) => Promise<string>>();
const send = vi.fn<(action: object) => Promise<string>>();

vi.mock("@omnium/appwrite", () => ({ gtc: { listingThumbUrl: (id: string) => `thumb-${id}` } }));
vi.mock("@omnium/query", () => ({
  GtcActionError,
  useAddListingImage: () => ({ mutateAsync: addImage }),
  useGtcAction: () => ({ isPending: false, isSuccess: false, error: null, mutateAsync: send }),
}));

const { ListingPhotosEditor } = await import("./ListingPhotosEditor");

const onBusyChange = vi.fn();
const editor = (count: number) => (
  <ListingPhotosEditor
    listingId="l1"
    images={Array.from({ length: count }, (_, i) => ({ $id: `i${i}`, fileId: `f${i}` })) as never}
    onBusyChange={onBusyChange}
  />
);
const photo = (name: string, type = "image/png", size = 10) => {
  const file = new File(["x"], name, { type });
  Object.defineProperty(file, "size", { value: size });
  return file;
};
const input = () => screen.queryByLabelText<HTMLInputElement>(/Add photo/);
const pick = (...files: File[]) => fireEvent.change(input()!, { target: { files } });
const title = () => screen.getByText("Photos");

describe("<ListingPhotosEditor />", () => {
  beforeEach(() => {
    addImage.mockReset().mockResolvedValue("new");
    send.mockReset().mockResolvedValue("i0");
    onBusyChange.mockReset();
  });
  afterEach(cleanup);

  test("offers to add only while there's room", () => {
    const view = render(editor(2));
    expect(input()!.multiple).toBe(false);
    view.rerender(editor(3));
    expect(input()).toBeNull();
    expect(screen.getAllByRole("button", { name: /Remove seller photo/ })).toHaveLength(3);
  });

  test("adds the picked photos in order, one at a time", async () => {
    let finish = (_id: string) => {};
    addImage.mockImplementationOnce(() => new Promise((resolve) => (finish = resolve)));
    render(editor(1));
    pick(photo("a.png"), photo("b.png"));
    await waitFor(() => expect(screen.getByRole("status").textContent).toBe("Adding 2 photos…"));
    expect(addImage).toHaveBeenCalledTimes(1);
    expect(input()).toBeNull();
    expect(document.activeElement).toBe(title());
    expect(onBusyChange).toHaveBeenLastCalledWith(true);
    finish("x");
    await waitFor(() => expect(onBusyChange).toHaveBeenLastCalledWith(false));
    expect(addImage.mock.calls.map(([{ file }]) => file.name)).toEqual(["a.png", "b.png"]);
  });

  test("explains files it can't take, and sends none", () => {
    render(editor(1));
    pick(photo("a.png"), photo("b.png"), photo("c.png"));
    expect(screen.getByRole("alert").textContent).toContain("You can add 2 more photos.");
    pick(photo("a.png"), photo("notes.pdf", "application/pdf"));
    expect(screen.getByRole("alert").textContent).toContain("notes.pdf isn't a JPG");
    pick(photo("big.png", "image/png", 10 * 1024 * 1024 + 1));
    expect(screen.getByRole("alert").textContent).toBe("big.png is larger than 10 MB.");
    expect(addImage).not.toHaveBeenCalled();
  });

  test("a failed upload names the photo and stops", async () => {
    addImage.mockRejectedValue(new GtcActionError("You can upload up to 3 images."));
    render(editor(1));
    pick(photo("a.png"), photo("b.png"));
    expect((await screen.findByRole("alert")).textContent).toBe(
      "a.png wasn't added. You can upload up to 3 images.",
    );
    expect(addImage).toHaveBeenCalledTimes(1);
    expect(input()).toBeTruthy();
  });

  test("says what happens to photos", () => {
    render(editor(1));
    expect(input()!.getAttribute("aria-describedby")).toBe(
      screen.getByText(/We remove location and other hidden details before upload/).id,
    );
  });

  test("asks before removing, then moves focus to the photos", async () => {
    render(editor(2));
    const button = screen.getByRole("button", { name: "Remove seller photo 1" });
    fireEvent.click(button);
    const dialog = () => within(screen.getByRole("dialog"));
    expect(screen.getByRole("dialog").textContent).toContain("the next photo becomes the cover");
    fireEvent.click(dialog().getByRole("button", { name: "Keep it" }));
    await waitFor(() => expect(document.activeElement).toBe(button));
    expect(send).not.toHaveBeenCalled();

    fireEvent.click(button);
    fireEvent.click(dialog().getByRole("button", { name: "Remove photo" }));
    expect(send).toHaveBeenCalledWith({
      action: "removeListingImage",
      listingId: "l1",
      imageId: "i0",
    });
    await waitFor(() => expect(document.activeElement).toBe(title()));
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});
