import type { ListingDetail, ListingThread } from "@omnium/appwrite";
import { useGtcAction, useListingThreads } from "@omnium/query";
import { conversationOffer, currentOfferState, offerActions } from "@omnium/schemas";
import { useEffect, useRef, useState } from "preact/hooks";
import { Button, CARD, Dialog, LinkButton, cx, errorClass } from "../../components/ui";
import { errorMessage, firstName, formatPrice } from "../../lib/format";
import { OfferDialog } from "../threads/OfferDialog";
import type { OfferView } from "../threads/describeOffer";
import { offerHistory } from "../threads/offerHistory";
import { ConfirmDialog, type Confirmation } from "./ConfirmDialog";
import { standing } from "./OffersSection";

type Props = {
  listing: ListingDetail;
  meId: string;
  isEditing: boolean;
  onEdit: () => void;
};

type OpenDialog =
  /** `about` is what the question was asked about, to notice when that changes. */
  | { kind: "confirm"; about: string; confirmation: Confirmation }
  | { kind: "cancelDeal"; threadId: string }
  | { kind: "deleteBlocked" };

const LOOKS = {
  open: { tag: "Open", color: "bg-mint!" },
  pending: { tag: "Pending", color: "bg-sun!" },
  complete: { tag: "Traded", color: "bg-line!" },
};

/**
 * Where the seller's listing stands, and what they can do about it. The status is never picked by
 * hand: it follows from accepting an offer, cancelling the deal, trading the game or reopening.
 */
export function OwnerBar({ listing, meId, isEditing, onEdit }: Props) {
  const query = useListingThreads(listing.$id);
  const remove = useGtcAction();
  const [dialog, setDialog] = useState<OpenDialog | null>(null);
  const [deleteError, setDeleteError] = useState("");
  const rootRef = useRef<HTMLElement>(null);
  /** What opened the dialog, or null once the action went through and its button is outdated. */
  const openerRef = useRef<HTMLElement | null>(null);
  const wasOpen = useRef(false);
  const wasEditing = useRef(isEditing);

  useEffect(() => {
    if (dialog) {
      wasOpen.current = true;
      return;
    }
    if (!wasOpen.current) return;
    wasOpen.current = false;
    const opener = openerRef.current;
    (opener?.isConnected ? opener : rootRef.current)?.focus();
  }, [dialog]);

  // The edit form is further down the page, so come back here when it closes.
  useEffect(() => {
    if (wasEditing.current && !isEditing) {
      const edit = rootRef.current?.querySelector<HTMLElement>("[data-edit]");
      (edit ?? rootRef.current)?.focus();
    }
    wasEditing.current = isEditing;
  }, [isEditing]);

  const { status } = listing;
  const threads = query.data ?? [];
  const loaded = query.data !== undefined;
  const deal = status === "open" ? null : findDeal(threads, listing, meId);
  const { title, text } = describe(listing, threads, deal, loaded, meId);
  const about = `${status}:${deal?.thread.$id ?? ""}`;
  const { tag, color } = LOOKS[status];

  const open = (next: OpenDialog) => (event: Event) => {
    setDeleteError("");
    openerRef.current = event.currentTarget as HTMLElement;
    setDialog(next);
  };
  const close = (done: boolean) => {
    if (done) openerRef.current = null;
    setDialog(null);
  };

  const handleDelete = async () => {
    if (!window.confirm("Delete this listing? This cannot be undone.")) return;
    setDeleteError("");
    try {
      await remove.mutateAsync({ action: "deleteListing", listingId: listing.$id });
      window.location.href = "/browse";
    } catch (error) {
      setDeleteError(errorMessage(error, "Unable to delete this listing. Please try again."));
    }
  };

  const markTraded = open({
    kind: "confirm",
    about,
    confirmation: {
      ...describeTrade(listing, threads, deal, meId),
      confirm: "Mark as traded",
      action: {
        action: "completeListing",
        listingId: listing.$id,
        conversationId: deal?.thread.$id ?? null,
      },
    },
  });
  const reopen = open({
    kind: "confirm",
    about,
    confirmation: {
      title: "Reopen this listing?",
      text: "It goes back in Browse and takes new offers. Closed offers stay closed.",
      confirm: "Reopen listing",
      cancel: "Cancel",
      action: { action: "reopenListing", listingId: listing.$id },
    },
  });

  const dealThread =
    dialog?.kind === "cancelDeal"
      ? threads.find((thread) => thread.$id === dialog.threadId)
      : undefined;
  const dealView = dealThread && offerView(dealThread, listing, meId);

  return (
    <section
      ref={rootRef}
      tabIndex={-1}
      aria-label="Owner controls"
      class={cx(CARD, color, "mb-7 px-5! py-[18px]! outline-none md:px-6!")}
    >
      <div class="flex flex-wrap items-center gap-x-6 gap-y-3.5">
        <div class="min-w-0 flex-[1_1_320px]">
          <div class="flex flex-wrap items-center gap-3">
            <h2 class="font-display m-0 min-w-0 text-2xl leading-[1.2] font-extrabold break-words">
              {title}
            </h2>
            <span class="rounded-full bg-ink px-3 py-1 text-[13px] font-bold text-sun">{tag}</span>
          </div>
          <p role="status" class="mt-1.5 mb-0 text-[15px] leading-normal font-semibold">
            {text}
          </p>
        </div>
        <div class="flex flex-wrap items-center gap-x-3.5 gap-y-2.5">
          {status === "open" && !isEditing ? (
            <Button
              variant="secondary"
              shadow="none"
              class="min-h-12 max-md:w-full"
              data-edit
              onClick={onEdit}
            >
              Edit listing
            </Button>
          ) : null}
          {status === "open" ? (
            <LinkButton class="px-2" disabled={!loaded} onClick={markTraded}>
              Mark as traded
            </LinkButton>
          ) : null}
          {status === "pending" ? (
            <Button
              shadow="flame"
              class="min-h-12 max-md:w-full"
              disabled={!loaded}
              onClick={markTraded}
            >
              Mark as traded
            </Button>
          ) : null}
          {status === "pending" && deal ? (
            <LinkButton
              class="px-2"
              onClick={open({ kind: "cancelDeal", threadId: deal.thread.$id })}
            >
              Cancel deal
            </LinkButton>
          ) : null}
          {status === "pending" && !isEditing ? (
            <LinkButton class="px-2" data-edit onClick={onEdit}>
              Edit listing
            </LinkButton>
          ) : null}
          {status === "complete" ? (
            <Button
              variant="secondary"
              shadow="none"
              class="min-h-12 max-md:w-full"
              onClick={reopen}
            >
              Reopen listing
            </Button>
          ) : null}
          <LinkButton
            class="px-2"
            disabled={remove.isPending}
            onClick={status === "pending" ? open({ kind: "deleteBlocked" }) : handleDelete}
          >
            {remove.isPending ? "Deleting…" : "Delete"}
          </LinkButton>
        </div>
      </div>
      {deleteError ? (
        <p
          role="alert"
          class={cx(
            errorClass,
            "mt-3 mb-0 rounded-xl border-2 border-ink bg-surface px-3.5 py-2.5",
          )}
        >
          {deleteError}
        </p>
      ) : null}

      {dialog?.kind === "confirm" ? (
        <ConfirmDialog {...dialog.confirmation} outdated={dialog.about !== about} onClose={close} />
      ) : null}
      {dealThread && dealView ? (
        <OfferDialog
          kind="cancelDeal"
          conversationId={dealThread.$id}
          view={dealView}
          actions={offerActions({
            conversation: dealThread,
            listing,
            userId: meId,
            now: new Date(),
          })}
          onClose={close}
        />
      ) : null}
      {dialog?.kind === "deleteBlocked" ? (
        <Dialog
          title={
            status !== "pending"
              ? "You can delete it now"
              : deal || !loaded
                ? "Cancel the deal first"
                : "This listing is Pending"
          }
          onClose={() => close(false)}
        >
          <p class="mt-2.5 mb-0 text-[15px] leading-normal">
            {status !== "pending"
              ? "The deal ended while this was open, so the listing can be deleted."
              : deal
                ? `You agreed to ${deal.free ? "give" : "sell"} this to ${deal.them}. Cancel the deal, then you can delete the listing.`
                : loaded
                  ? "Mark it as traded first, then you can delete it."
                  : "You accepted an offer on this game. Cancel the deal, then you can delete the listing."}
          </p>
          <div class="mt-[18px] flex flex-wrap justify-end gap-3">
            <Button variant="secondary" size="lg" shadow="none" onClick={() => close(false)}>
              Close
            </Button>
            {status === "pending" && deal ? (
              <Button
                variant="secondary"
                size="lg"
                shadow="none"
                // Keeps the opener: focus still goes back to the button behind the dialog.
                onClick={() => setDialog({ kind: "cancelDeal", threadId: deal.thread.$id })}
              >
                Cancel deal
              </Button>
            ) : null}
          </div>
        </Dialog>
      ) : null}
    </section>
  );
}

type Deal = { thread: ListingThread; them: string; amount: string; free: boolean };

const nameOf = (thread: ListingThread) => firstName(thread.otherUser?.name) ?? "the buyer";

/** The offer the listing is going, or went, to. Null for a game traded outside the club. */
function findDeal(threads: ListingThread[], listing: ListingDetail, meId: string): Deal | null {
  for (const thread of threads) {
    const now = standing(thread, listing, meId);
    if (now?.state !== "accepted" && now?.state !== "traded") continue;
    const { amount } = now.offer;
    return { thread, them: nameOf(thread), amount: formatPrice(amount), free: amount === 0 };
  }
  return null;
}

/** The offer as the cancel dialog needs it. The bar doesn't load messages, so no history. */
function offerView(thread: ListingThread, listing: ListingDetail, meId: string): OfferView | null {
  const offer = conversationOffer(thread);
  if (!offer) return null;
  const now = new Date();
  return {
    role: "seller",
    meId,
    them: nameOf(thread),
    offer,
    state: currentOfferState(offer, listing.status, now),
    history: offerHistory([], offer, null),
    listing,
    buyerCanChange: offerActions({
      conversation: thread,
      listing,
      userId: thread.senderId,
      now,
    }).includes("change"),
  };
}

function countOffers(
  threads: ListingThread[],
  listing: ListingDetail,
  meId: string,
  matches: (now: NonNullable<ReturnType<typeof standing>>) => boolean,
): number {
  return threads.filter((thread) => {
    const now = standing(thread, listing, meId);
    return now !== null && matches(now);
  }).length;
}

function describe(
  listing: ListingDetail,
  threads: ListingThread[],
  deal: Deal | null,
  loaded: boolean,
  meId: string,
): { title: string; text: string } {
  const count = (matches: Parameters<typeof countOffers>[3]) =>
    countOffers(threads, listing, meId, matches);

  if (listing.status === "open") {
    const waiting = count((now) => now.isMyTurn);
    const text = !loaded
      ? "Visible in Browse."
      : waiting === 1
        ? "1 offer is waiting for your answer."
        : waiting > 1
          ? `${waiting} offers are waiting for your answer.`
          : count(() => true) === 0
            ? "Visible in Browse. No offers yet."
            : "Visible in Browse. No offers need your answer.";
    return { title: "This is your listing", text };
  }

  if (listing.status === "pending") {
    if (!deal) {
      return {
        title: "This is your listing",
        text: loaded ? "Mark it as traded once it's gone." : "Checking who is buying it…",
      };
    }
    const held = count((now) => now.state === "held") > 0 ? " Other offers are on hold." : "";
    return deal.free
      ? {
          title: `You're giving this to ${deal.them}`,
          text: `Meet up, hand it over, then mark it as traded.${held}`,
        }
      : {
          title: `${deal.them === "the buyer" ? "Someone" : deal.them} is buying this for ${deal.amount}`,
          text: `Meet up, get paid, then mark it as traded.${held}`,
        };
  }

  const moved = "Moved to your past listings and out of Browse.";
  if (deal) {
    return {
      title: deal.free ? `Given to ${deal.them}` : `Traded to ${deal.them} for ${deal.amount}`,
      text: `${moved} Only you see the buyer${deal.free ? "" : " and price"}.`,
    };
  }
  if (!loaded) return { title: "This game was traded", text: moved };
  const closed = count((now) => now.state === "closed") > 0 ? " Waiting offers were closed." : "";
  return { title: "Traded outside the club", text: moved + closed };
}

/** The question before marking the game as traded. */
function describeTrade(
  listing: ListingDetail,
  threads: ListingThread[],
  deal: Deal | null,
  meId: string,
): Pick<Confirmation, "title" | "text" | "cancel"> {
  if (deal) {
    const met = deal.free ? "handed it over" : `been paid ${deal.amount}`;
    return {
      title: `Traded with ${deal.them}?`,
      text: `Do this once you've met and ${met}. Other offers close and the game leaves Browse.`,
      cancel: "Not yet",
    };
  }
  const running = countOffers(
    threads,
    listing,
    meId,
    (now) => now.state === "live" || now.state === "held",
  );
  const effect =
    running === 0
      ? "The game leaves Browse."
      : running === 1
        ? "The waiting offer closes, and that person is told the game is gone."
        : `The ${running} waiting offers close, and those people are told the game is gone.`;
  return {
    title: "Traded to someone else?",
    text: `${effect} You can reopen the listing later.`,
    cancel: "Cancel",
  };
}
