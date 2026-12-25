import { afterEach, beforeEach, describe, expect, test, vi } from "vite-plus/test";
import { cleanup, render, screen, waitFor } from "@testing-library/preact";
import { useEffect } from "preact/hooks";

const unsubscribe = vi.fn();
let onListingChange = () => {};
const gtc = {
  getCurrentUser: vi.fn(async () => ({ id: "me" })),
  getListingDetail: vi.fn(async () => ({ $id: "l1" })),
  subscribeToListing: vi.fn((_id: string, onChange: () => void) => {
    onListingChange = onChange;
    return unsubscribe;
  }),
  subscribeToConversations: vi.fn(() => () => {}),
  listConversations: vi.fn(async () => [] as unknown[]),
  listListingThreads: vi.fn(async () => [] as unknown[]),
  runGtcAction: vi.fn(async () => ({
    ok: false,
    error: "conflict",
    message: "This offer changed",
  })),
};
vi.mock("@omnium/appwrite", () => ({ gtc }));

const {
  QueryClientProvider,
  createQueryClient,
  useGtcAction,
  useListing,
  useListingThreads,
  useUnreadListingIds,
} = await import("@omnium/query");

const show = (Probe: () => preact.JSX.Element) =>
  render(
    <QueryClientProvider client={createQueryClient()}>
      <Probe />
    </QueryClientProvider>,
  );

const thread = (listingId: string, recipientId: string, lastSenderId: string | null) => ({
  listingId,
  senderId: recipientId === "me" ? "them" : "me",
  recipientId,
  lastSenderId,
  lastMessageAt: "2026-12-02T00:00:00.000Z",
  senderLastReadAt: "2026-12-01T00:00:00.000Z",
  recipientLastReadAt: "2026-12-01T00:00:00.000Z",
});

describe("offer hooks", () => {
  beforeEach(() => vi.clearAllMocks());
  afterEach(cleanup);

  test("unread listings are the member's own with an unread thread", async () => {
    gtc.listConversations.mockResolvedValue([
      thread("mine", "me", "them"),
      thread("notice", "me", null),
      thread("answered", "me", "me"),
      thread("theirs", "them", "them"),
    ]);
    show(() => <p>{[...useUnreadListingIds()].join(",")}</p>);
    await waitFor(() => expect(screen.getByText("mine,notice")).toBeTruthy());
  });

  test("an open listing refetches when it changes, and unsubscribes", async () => {
    const view = show(() => <p>{useListing("l1").data?.$id}</p>);
    await waitFor(() => expect(screen.getByText("l1")).toBeTruthy());
    await waitFor(() => expect(gtc.subscribeToListing).toHaveBeenCalled());
    // Wait for the fetch made once the viewer is known, so it isn't mistaken for the refetch.
    await waitFor(() => expect(gtc.getListingDetail).toHaveBeenCalledTimes(2));
    const calls = gtc.getListingDetail.mock.calls.length;
    onListingChange();
    await waitFor(() => expect(gtc.getListingDetail.mock.calls.length).toBeGreaterThan(calls));
    view.unmount();
    await waitFor(() => expect(unsubscribe).toHaveBeenCalled());
  });

  test("a refused action gives the reason and refetches the threads", async () => {
    show(() => {
      const threads = useListingThreads("l1");
      const action = useGtcAction();
      useEffect(() => {
        if (threads.isSuccess) action.mutate({ action: "withdrawOffer", conversationId: "c1" });
      }, [threads.isSuccess]);
      return <p>{action.error?.message}</p>;
    });
    await waitFor(() => expect(screen.getByText("This offer changed")).toBeTruthy());
    await waitFor(() => expect(gtc.listListingThreads.mock.calls.length).toBeGreaterThan(1));
  });
});
