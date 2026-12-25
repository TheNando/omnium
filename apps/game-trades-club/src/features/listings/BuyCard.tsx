import type { GtcUser, ListingDetail } from "@omnium/appwrite";
import { GtcActionError, useGtcAction, useListingThreads } from "@omnium/query";
import { conversationOffer, currentOfferState } from "@omnium/schemas";
import type { ComponentChildren } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import { MessageForm, MessageSent } from "../../components/MessageForm";
import { Button, CARD, Strip, hintClass } from "../../components/ui";
import { dollarsToCents, firstName, formatPrice } from "../../lib/format";
import { signInHref } from "../../lib/signIn";
import { Thread } from "../threads/Thread";
import { ListingHeading } from "./ListingHeading";
import { OfferForm } from "./OfferForm";

type Props = { listing: ListingDetail; me: GtcUser | null };

/** What the card shows below the price. `sent` lasts until the offer itself arrives. */
type Mode = "start" | "buy" | "offer" | "ask" | "sent";

/** Price and ways to get the game, for everyone but the seller, plus the buyer's own conversation. */
export function BuyCard({ listing, me }: Props) {
  const threads = useListingThreads(listing.$id);
  const send = useGtcAction();
  const [mode, setMode] = useState<Mode>("start");
  const [amount, setAmount] = useState("");
  const [askedId, setAskedId] = useState<string | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const lastMode = useRef<Mode>("start");

  const thread = me ? (threads.data?.find((item) => item.senderId === me.id) ?? null) : null;
  const offer = thread && conversationOffer(thread);
  const state = offer && currentOfferState(offer, listing.status, new Date());
  const free = listing.price === 0;
  const open = listing.status === "open";
  const sellerLabel = listing.seller?.name ?? "the seller";
  const sellerName = firstName(listing.seller?.name);
  const formOpen = mode === "buy" || mode === "offer";

  // The form and its buttons replace each other, so put focus back where the person was.
  useEffect(() => {
    const previous = lastMode.current;
    lastMode.current = mode;
    if (mode === "sent") rootRef.current?.focus();
    if (mode === "start" && previous !== "start" && !askedId) {
      rootRef.current?.querySelector<HTMLElement>(`[data-opens="${previous}"]`)?.focus();
    }
  }, [mode, askedId]);

  const openForm = (next: "buy" | "offer" | "ask") => {
    send.reset();
    setAskedId(null);
    setAmount("");
    setMode(next);
  };

  const sendOffer = (cents: number, text: string) => {
    send.mutate(
      { action: "makeOffer", listingId: listing.$id, amount: cents, note: text || null },
      { onSuccess: () => setMode("sent") },
    );
  };

  const askButton = (variant: "secondary" | "link") =>
    variant === "secondary" ? (
      <Button
        variant="secondary"
        size="lg"
        shadow="none"
        class="w-full"
        data-opens="ask"
        onClick={() => openForm("ask")}
      >
        Ask a question
      </Button>
    ) : (
      <p class="mt-1.5 mb-0 text-center">
        <button
          type="button"
          class="inline-flex min-h-11 cursor-pointer items-center text-[15px] font-bold underline decoration-2 underline-offset-4"
          data-opens="ask"
          onClick={() => openForm("ask")}
        >
          Ask a question
        </button>
      </p>
    );

  /** The seller took another offer, or traded the game, while this person was writing theirs. */
  const interrupted = formOpen && !open && !send.isPending;

  let body: ComponentChildren;
  if (offer) {
    // The thread below has the buttons.
    body = null;
  } else if (interrupted) {
    const cents = mode === "buy" ? listing.price : dollarsToCents(amount);
    const what = free
      ? "Your request"
      : cents === null
        ? "Your offer"
        : `Your ${formatPrice(cents)} offer`;
    const why =
      listing.status === "pending"
        ? `${sellerName ?? "The seller"} accepted another one`
        : "The game was traded";
    body = (
      <div class="mt-5">
        <p role="alert" class="m-0 text-base leading-normal font-semibold">
          {what} didn't go through. {why} while you were writing.
        </p>
        <div class="mt-[18px] flex flex-col gap-3.5">
          {!thread && listing.status === "pending" ? askButton("secondary") : null}
          <Button href="/browse" size="lg" shadow="flame" class="w-full">
            Browse other games
          </Button>
        </div>
      </div>
    );
  } else if (formOpen && (open || send.isPending)) {
    body = (
      <OfferForm
        kind={mode === "buy" ? "buy" : "offer"}
        listedPrice={listing.price}
        sellerName={sellerName}
        amount={amount}
        onAmount={setAmount}
        sending={send.isPending}
        error={
          send.error
            ? send.error instanceof GtcActionError
              ? send.error.message
              : "Your offer didn't send. Try again."
            : null
        }
        onSend={sendOffer}
        onCancel={() => setMode("start")}
      />
    );
  } else if (mode === "ask") {
    body = (
      <div class="mt-5">
        <MessageForm
          recipientId={listing.userId}
          recipientName={sellerLabel}
          listingId={listing.$id}
          onSuccess={(conversationId) => {
            setAskedId(conversationId);
            setMode("start");
          }}
          onCancel={() => setMode("start")}
        />
      </div>
    );
  } else if (mode === "sent") {
    body = (
      <p role="status" class="mt-5 mb-0 text-base font-bold">
        Sent. Waiting for {sellerName ?? "the seller"}.
      </p>
    );
  } else if (listing.status === "complete") {
    body = (
      <div class="mt-5">
        <Button href="/browse" size="lg" shadow="flame" class="w-full">
          Browse other games
        </Button>
      </div>
    );
  } else if (!me) {
    body = (
      <div class="mt-5">
        <Button
          href={signInHref(`/listings/${listing.$id}`)}
          size="lg"
          shadow="flame"
          class="w-full"
        >
          {!open
            ? "Sign in to ask a question"
            : free
              ? "Sign in to ask for it"
              : "Sign in to buy or offer"}
        </Button>
        <p class={`${hintClass} mt-3.5 mb-0`}>
          {open ? null : "New offers are paused while a deal is pending. "}
          We email you a code. No password needed. You'll come back to this game.
        </p>
      </div>
    );
  } else if (threads.isPending) {
    // Until we know whether this person already has an offer, don't invite a second one.
    body = (
      <p role="status" class="mt-5 mb-0 text-[15px] text-ink-muted">
        Checking for your offers…
      </p>
    );
  } else if (!open) {
    body = (
      <div class="mt-5">
        {thread ? null : askButton("secondary")}
        <p class={`${hintClass} ${thread ? "m-0" : "mt-3.5 mb-0"}`}>
          New offers are paused. If the deal falls through, you can make one.
        </p>
      </div>
    );
  } else {
    body = (
      <div class="mt-5">
        <Button
          size="lg"
          shadow="flame"
          class="w-full"
          data-opens="buy"
          onClick={() => openForm("buy")}
        >
          {free ? "Ask for this game" : `Buy for ${formatPrice(listing.price)}`}
        </Button>
        {free ? null : (
          <Button
            variant="secondary"
            size="lg"
            shadow="none"
            class="mt-3.5 w-full"
            data-opens="offer"
            onClick={() => openForm("offer")}
          >
            Make an offer
          </Button>
        )}
        {/* Someone who already asked has the message box below. */}
        {thread ? null : askButton("link")}
        <p class={`${hintClass} mt-3.5 mb-0`}>
          {free
            ? "The seller picks who gets it. You meet at a pickup shop."
            : "Pay the seller when you meet at a pickup shop. Nothing gets shipped."}
        </p>
      </div>
    );
  }

  // The thread already says it when the listing's status is about this buyer's own offer.
  const saidBelow =
    state === "held" || state === "accepted" || state === "traded" || state === "closed";
  return (
    <div ref={rootRef} tabIndex={-1} class="flex flex-col gap-6 outline-none">
      <section class={CARD} aria-label="Get this game">
        {open || saidBelow ? null : listing.status === "pending" ? (
          <Strip tone="turn">Pending: the seller accepted an offer</Strip>
        ) : (
          <Strip tone="shut">This game has been traded</Strip>
        )}
        <ListingHeading listing={listing} />
        {body}
        {askedId ? <MessageSent conversationId={askedId} /> : null}
      </section>
      {thread && me ? (
        <Thread key={thread.$id} conversation={thread} listing={listing} meId={me.id} />
      ) : null}
    </div>
  );
}
