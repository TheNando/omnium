import type { ConversationItem, ListingThread } from "@omnium/appwrite";
import { GtcActionError, useConversation, useGtcAction } from "@omnium/query";
import {
  MAX_MESSAGE_LENGTH,
  changeAmountError,
  conversationOffer,
  conversationRole,
  currentOfferState,
  offerActions,
} from "@omnium/schemas";
import type { ComponentChildren } from "preact";
import { useEffect, useId, useRef, useState } from "preact/hooks";
import {
  Button,
  CARD,
  LinkButton,
  Strip,
  cx,
  errorClass,
  fieldClass,
  hintClass,
  labelClass,
} from "../../components/ui";
import { firstName, formatPrice } from "../../lib/format";
import { OfferAmount } from "./Amounts";
import { OfferDialog, type OfferDialogKind } from "./OfferDialog";
import { ThreadLog } from "./ThreadLog";
import { describeOffer, type OfferView, type ThreadListing } from "./describeOffer";
import { offerHistory } from "./offerHistory";

type Props = {
  /** With `offerPreviousAmount` when known, so a change shows before the messages load. */
  conversation: ConversationItem | ListingThread;
  /**
   * Null when there is no listing, or it was deleted. Undefined when it didn't load: the messages
   * still work, but the offer stays hidden because nobody knows where it stands.
   */
  listing: ThreadListing | null | undefined;
  meId: string;
  /** Level of the "Conversation with" heading. */
  headingLevel?: 2 | 3;
  /** Leaves out the shadow, for use inside another card. */
  flat?: boolean;
};

/**
 * One conversation: the offer as it stands with the controls for whoever's turn it is, then the
 * messages, then a box to write in. Marks the conversation read, so mount it only when shown.
 * Give it the conversation id as `key`.
 */
export function Thread({
  conversation: known,
  listing: maybeListing,
  meId,
  headingLevel = 2,
  flat = false,
}: Props) {
  const listing = maybeListing ?? null;
  const query = useConversation(known.$id);
  const resend = useGtcAction();
  const [dialog, setDialog] = useState<OfferDialogKind | null>(null);
  const rootRef = useRef<HTMLElement>(null);
  /** What opened the dialog, or null once the action went through and its button is outdated. */
  const openerRef = useRef<HTMLElement | null>(null);
  const wasOpen = useRef(false);

  // Two queries hold this conversation and refetch separately, so go by the newer offer.
  const loaded = query.data?.conversation;
  const conversation =
    loaded && (loaded.offerVersion ?? 0) >= (known.offerVersion ?? 0) ? loaded : known;
  const messages = query.data?.messages ?? [];
  const now = new Date();
  const offer = conversationOffer(conversation);
  const role =
    conversationRole(conversation, meId) ??
    // A deleted listing takes the roles with it, but only buyers ever start an offer.
    (offer ? (conversation.senderId === meId ? "buyer" : "seller") : null);
  const fullName = conversation.otherUser?.name?.trim() || null;
  const them =
    firstName(fullName) ??
    (role === "buyer" ? "the seller" : role === "seller" ? "the buyer" : "your neighbor");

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

  const actionsOf = (userId: string) => offerActions({ conversation, listing, userId, now });
  const actions = actionsOf(meId);
  const state = offer && currentOfferState(offer, listing?.status ?? "complete", now);
  const view: OfferView | null =
    offer && state && role && maybeListing !== undefined
      ? {
          role,
          meId,
          them,
          offer,
          state,
          history: offerHistory(
            messages,
            offer,
            "offerPreviousAmount" in known && known.offerVersion === offer.version
              ? known.offerPreviousAmount
              : null,
          ),
          listing,
          buyerCanChange: actionsOf(conversation.senderId).includes("change"),
        }
      : null;

  const open = (kind: OfferDialogKind) => (event: Event) => {
    resend.reset();
    openerRef.current = event.currentTarget as HTMLElement;
    setDialog(kind);
  };

  const Heading = headingLevel === 3 ? "h3" : "h2";
  return (
    <section
      ref={rootRef}
      tabIndex={-1}
      aria-label={
        !view
          ? `Conversation with ${fullName ?? them}`
          : role === "buyer"
            ? "Your offer"
            : `Offer from ${them}`
      }
      class={cx(CARD, "scroll-mt-24 outline-none", flat && "shadow-none!")}
    >
      {view ? (
        <OfferPanel
          view={view}
          controls={
            <Controls
              view={view}
              actions={actions}
              open={open}
              sending={resend.isPending}
              onResend={(amount) =>
                resend.mutate(
                  {
                    action: "changeOffer",
                    conversationId: conversation.$id,
                    version: view.offer.version,
                    amount,
                    note: null,
                  },
                  { onSuccess: () => rootRef.current?.focus() },
                )
              }
            />
          }
          error={resend.error}
        />
      ) : role === "seller" && !offer ? (
        <>
          <Strip tone="wait">No offer, just a question</Strip>
          {listing?.status === "open" ? (
            <p class="m-0 text-[15px] leading-normal">
              {fullName ? them : "They"} can still make an offer from the listing.
            </p>
          ) : null}
        </>
      ) : null}
      {view || (role === "seller" && !offer && listing?.status === "open") ? (
        <hr class="-mx-6 my-[22px] border-0 border-t-2 border-ink" />
      ) : null}

      <Heading class={labelClass}>Conversation with {fullName ?? them}</Heading>
      {query.data ? (
        <ThreadLog messages={messages} meId={meId} role={role} them={them} />
      ) : query.isPending ? (
        <p role="status" class={`${hintClass} m-0`}>
          Loading messages…
        </p>
      ) : (
        <div role="alert">
          <p class={`${errorClass} mt-0 mb-3`}>The messages didn't load.</p>
          <Button variant="secondary" shadow="none" onClick={() => void query.refetch()}>
            Try again
          </Button>
        </div>
      )}
      <ReplyForm conversationId={conversation.$id} meId={meId} them={them} />

      {dialog && view ? (
        <OfferDialog
          kind={dialog}
          conversationId={conversation.$id}
          view={view}
          actions={actions}
          onClose={(done) => {
            if (done) openerRef.current = null;
            setDialog(null);
          }}
        />
      ) : null}
    </section>
  );
}

type OfferPanelProps = { view: OfferView; controls: ComponentChildren; error: Error | null };

/** Whose turn it is, the amount, and what it means. */
function OfferPanel({ view, controls, error }: OfferPanelProps) {
  const { tone, title, tag, previous, lines } = describeOffer(view);
  return (
    <>
      <Strip tone={tone}>{title}</Strip>
      <OfferAmount amount={view.offer.amount} previous={previous} tag={tag} />
      {lines.map((line, index) => (
        <p
          key={line}
          class={cx(
            "mt-2.5 mb-0 text-[15px] leading-normal break-words",
            index > 0 && "text-ink-muted",
          )}
        >
          {line}
        </p>
      ))}
      {error ? (
        <p role="alert" class={`${errorClass} mt-3.5 mb-0`}>
          {error instanceof GtcActionError ? error.message : "Your offer didn't send. Try again."}
        </p>
      ) : null}
      {controls}
    </>
  );
}

type ControlsProps = {
  view: OfferView;
  actions: ReturnType<typeof offerActions>;
  open: (kind: OfferDialogKind) => (event: Event) => void;
  sending: boolean;
  onResend: (amount: number) => void;
};

const ROW = "mt-[18px] flex flex-wrap gap-3";
const HALF = "flex-[1_1_120px] px-3.5!";

/** The buttons for what this person may do now. */
function Controls({ view, actions, open, sending, onResend }: ControlsProps) {
  const { offer, state, them, role, listing, meId } = view;
  const can = (action: (typeof actions)[number]) => actions.includes(action);
  const amount = formatPrice(offer.amount);
  const free = listing?.price === 0;
  const noun = role === "seller" ? "counter" : offer.amount === 0 ? "request" : "offer";

  if (can("accept")) {
    return (
      <div class={ROW}>
        <Button size="lg" shadow="flame" class="flex-[1_1_270px] px-3.5!" onClick={open("accept")}>
          {role === "seller" && offer.amount === 0 ? `Give to ${them}` : `Accept ${amount}`}
        </Button>
        {can("counter") ? (
          <Button
            variant="secondary"
            size="lg"
            shadow="none"
            class={HALF}
            onClick={open("counter")}
          >
            Counter
          </Button>
        ) : null}
        {can("change") && !free ? (
          <Button variant="secondary" size="lg" shadow="none" class={HALF} onClick={open("change")}>
            Change offer
          </Button>
        ) : null}
        <Button variant="secondary" size="lg" shadow="none" class={HALF} onClick={open("reject")}>
          Reject
        </Button>
      </div>
    );
  }

  // The seller cancels from the bar above their listing.
  if (role === "buyer" && can("cancelDeal")) {
    return (
      <p class="mt-2.5 mb-0">
        <LinkButton onClick={open("cancelDeal")}>Cancel deal</LinkButton>
      </p>
    );
  }

  if (state === "closed" && role === "buyer") {
    return (
      <div class={ROW}>
        <Button href="/browse" size="lg" shadow="flame" class="flex-auto">
          Browse other games
        </Button>
      </div>
    );
  }

  // One tap sends the same amount again. A free game has no other amount to send.
  const sameAmount = free ? 0 : offer.amount;
  const canResend =
    can("change") &&
    listing !== null &&
    (free || state === "expired" || state === "cancelled") &&
    changeAmountError(sameAmount, listing.price, offer, state) === null;
  const resendLabel = free
    ? state === "live"
      ? "Ask for it free"
      : "Ask again"
    : offer.by === meId
      ? `Send ${amount} again`
      : `Offer ${amount}`;
  const canChange = can("change") && !free;
  const canWithdraw = can("withdraw");
  if (!canResend && !canChange && !canWithdraw) return null;

  // On hold there is nothing to do, so taking the offer back is only a link.
  if (state === "held") {
    return (
      <p class="mt-2.5 mb-0">
        <LinkButton onClick={open("withdraw")}>Withdraw {noun}</LinkButton>
      </p>
    );
  }
  return (
    <div class={ROW}>
      {canResend ? (
        <Button
          size="lg"
          shadow="flame"
          class="flex-auto"
          disabled={sending}
          onClick={() => onResend(sameAmount)}
        >
          {sending ? "Sending…" : resendLabel}
        </Button>
      ) : null}
      {canChange ? (
        <Button
          variant={canResend ? "secondary" : "primary"}
          size="lg"
          shadow={canResend ? "none" : "flame"}
          class="flex-auto"
          disabled={sending}
          onClick={open("change")}
        >
          Change offer
        </Button>
      ) : null}
      {canWithdraw ? (
        <Button
          variant="secondary"
          size="lg"
          shadow="none"
          class="flex-auto"
          disabled={sending}
          onClick={open("withdraw")}
        >
          {role === "seller" ? "Withdraw counter" : "Withdraw"}
        </Button>
      ) : null}
    </div>
  );
}

/** Unsent text by person and conversation, so looking at another thread doesn't lose it. */
const drafts = new Map<string, string>();

type ReplyFormProps = { conversationId: string; meId: string; them: string };

function ReplyForm({ conversationId, meId, them }: ReplyFormProps) {
  const id = useId();
  const draftKey = `${meId}:${conversationId}`;
  const textRef = useRef<HTMLTextAreaElement>(null);
  const [text, setText] = useState(drafts.get(draftKey) ?? "");
  const send = useGtcAction();

  const write = (value: string) => {
    setText(value);
    if (value) drafts.set(draftKey, value);
    else drafts.delete(draftKey);
  };

  return (
    <form
      class="mt-[18px]"
      onSubmit={(event) => {
        event.preventDefault();
        if (!text.trim() || send.isPending) return;
        send.mutate(
          { action: "sendMessage", conversationId, text: text.trim() },
          {
            onSuccess: () => {
              write("");
              textRef.current?.focus();
            },
          },
        );
      }}
    >
      <label class={labelClass} for={id}>
        Message to {them}
      </label>
      <textarea
        ref={textRef}
        id={id}
        class={`${fieldClass} py-3`}
        rows={2}
        maxLength={MAX_MESSAGE_LENGTH}
        value={text}
        readOnly={send.isPending}
        onInput={(event) => write(event.currentTarget.value)}
      />
      {send.error ? (
        <p role="alert" class={`${errorClass} mt-2 mb-0`}>
          {send.error instanceof GtcActionError
            ? send.error.message
            : "Your message didn't send. Try again."}
        </p>
      ) : null}
      <div class="mt-3 flex justify-end">
        <Button
          type="submit"
          variant="secondary"
          shadow="none"
          class="min-h-12"
          disabled={!text.trim() || send.isPending}
        >
          {send.isPending ? "Sending…" : "Send message"}
        </Button>
      </div>
    </form>
  );
}
