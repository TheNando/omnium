import { GtcActionError, useGtcAction } from "@omnium/query";
import { MAX_MESSAGE_LENGTH, changeAmountError, type OfferAction } from "@omnium/schemas";
import { useId, useState } from "preact/hooks";
import { AmountField, offerCents } from "../../components/AmountField";
import { Button, Dialog, errorClass, fieldClass, labelClass } from "../../components/ui";
import { formatPrice } from "../../lib/format";
import { OfferAmount } from "./Amounts";
import { capitalize, describeOffer, type OfferView } from "./describeOffer";

export type OfferDialogKind = Extract<
  OfferAction,
  "accept" | "counter" | "reject" | "change" | "withdraw" | "cancelDeal"
>;

type Props = {
  kind: OfferDialogKind;
  conversationId: string;
  /** The offer as it stands now. The dialog notices when it changes while open. */
  view: OfferView;
  /** What the person may do now, from `offerActions`. */
  actions: OfferAction[];
  /** `done` when the action went through. */
  onClose: (done: boolean) => void;
};

/**
 * Confirms one action on an offer, with an optional message. Nobody can answer an amount they
 * haven't seen: when the offer changes first, this says so and asks again.
 */
export function OfferDialog({ kind, conversationId, view: latest, actions, onClose }: Props) {
  const noteId = useId();
  const send = useGtcAction();
  /** The offer this person is answering. */
  const [seen, setSeen] = useState(latest);
  const [openedVersion] = useState(latest.offer.version);
  const [note, setNote] = useState("");
  const [amount, setAmount] = useState(() => {
    const { offer, listing } = latest;
    const usable = kind === "change" && offer.amount <= (listing?.price ?? 0);
    return usable && offer.amount % 100 === 0 ? String(offer.amount / 100) : "";
  });

  const busy = send.isPending || send.isSuccess;
  // Our own change can arrive before the reply to it does, so hold the picture still meanwhile.
  const view = busy ? seen : latest;
  const { offer, state, them, role, meId, listing } = view;
  const price = listing?.price ?? 0;
  const moved = offer.version !== seen.offer.version;
  // A new amount stands on its own, so a change keeps its form and only mentions what happened.
  const outdated = !busy && (!actions.includes(kind) || (moved && kind !== "change"));
  const cents = offerCents(amount, price);
  const copy = describeAction(kind, view, cents);
  const needsAmount = kind === "counter" || kind === "change";
  const unchanged = cents !== null && changeAmountError(cents, price, offer, state) !== null;

  const submit = () => {
    if (busy) return;
    const answered = {
      conversationId,
      version: latest.offer.version,
      note: note.trim() || null,
    };
    const options = { onSuccess: () => onClose(true) };
    if (kind === "accept" || kind === "reject") {
      send.mutate({ action: "answerOffer", answer: kind, ...answered }, options);
    } else if (kind === "withdraw") {
      send.mutate({ action: "withdrawOffer", ...answered }, options);
    } else if (kind === "cancelDeal") {
      send.mutate({ action: "cancelDeal", ...answered }, options);
    } else if (cents === null || unchanged) {
      return;
    } else if (kind === "counter") {
      send.mutate(
        { action: "answerOffer", answer: "counter", amount: cents, ...answered },
        options,
      );
    } else {
      send.mutate({ action: "changeOffer", amount: cents, ...answered }, options);
    }
    setSeen(latest);
  };

  const noteField = (
    <>
      <label class={`${labelClass} mt-4`} for={noteId}>
        Message (optional)
      </label>
      <textarea
        id={noteId}
        class={`${fieldClass} py-3`}
        rows={2}
        maxLength={MAX_MESSAGE_LENGTH}
        placeholder={copy.placeholder}
        value={note}
        readOnly={busy}
        onInput={(event) => setNote(event.currentTarget.value)}
      />
    </>
  );

  if (outdated) {
    const nothing = NOTHING_HAPPENED[kind];
    const again = actions.includes(kind);
    const words = again
      ? {
          title: "This offer changed",
          text:
            offer.amount === seen.offer.amount
              ? "It was updated while you were deciding."
              : `${offer.by === meId ? "You" : capitalize(them)} changed it from ${formatPrice(seen.offer.amount)} to ${formatPrice(offer.amount)} while you were deciding.`,
        }
      : overtaken(kind, view);
    return (
      <Dialog title={words.title} onClose={() => onClose(false)}>
        <p class="mt-2.5 mb-0 text-[15px] leading-normal">
          {words.text}{" "}
          {state === "accepted" || (kind === "cancelDeal" && state === "cancelled")
            ? null
            : nothing}
        </p>
        {again ? (
          <OfferAmount
            class="mt-4"
            amount={offer.amount}
            previous={offer.amount === seen.offer.amount ? null : seen.offer.amount}
          />
        ) : null}
        {/* They wrote this about the old amount, so show it before it goes with the new one. */}
        {again && note.trim() && kind !== "counter" ? noteField : null}
        <div class="mt-[18px] flex flex-wrap justify-end gap-3">
          <Button
            variant={again ? "secondary" : "primary"}
            shadow={again ? "none" : "flame"}
            size="lg"
            onClick={() => onClose(false)}
          >
            {state === "accepted" ? "See the deal" : "Close"}
          </Button>
          {again ? (
            <Button
              size="lg"
              shadow="flame"
              onClick={() => {
                if (kind !== "counter") return submit();
                send.reset();
                setSeen(latest);
              }}
            >
              {kind === "counter" ? `Counter ${formatPrice(offer.amount)}` : copy.confirm}
            </Button>
          ) : null}
        </div>
      </Dialog>
    );
  }

  return (
    <Dialog title={copy.title} busy={send.isPending} onClose={() => onClose(false)}>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
      >
        {copy.text ? <p class="mt-2.5 mb-0 text-[15px] leading-normal">{copy.text}</p> : null}
        {kind === "change" && offer.version !== openedVersion && !busy ? (
          <p
            role="alert"
            class="mt-3.5 mb-0 rounded-xl border-2 border-ink bg-sun px-3.5 py-2.5 text-[15px] leading-normal font-semibold"
          >
            {offer.by !== meId && state === "live"
              ? `${capitalize(them)} countered with ${formatPrice(offer.amount)} while you were writing. Close this to accept it.`
              : "Your offer was updated while you were writing."}
          </p>
        ) : null}
        {needsAmount ? (
          <>
            {kind === "change" ? (
              <OfferAmount
                class="mt-3.5"
                amount={cents ?? offer.amount}
                previous={cents === null || cents === offer.amount ? null : offer.amount}
              />
            ) : null}
            <div class="mt-4">
              <AmountField
                label={kind === "counter" ? "Your price" : "New offer"}
                value={amount}
                onValue={setAmount}
                listedPrice={price}
                hint={
                  unchanged && (kind === "counter" || moved)
                    ? "That's already the amount."
                    : role === "seller"
                      ? `Up to ${formatPrice(price)}, your listed price.`
                      : `Up to ${formatPrice(price)}. ${capitalize(them)} sees the old and new amounts.`
                }
                readOnly={busy}
                autofocus
              />
            </div>
          </>
        ) : null}
        {noteField}
        {send.error && !moved ? (
          <p role="alert" class={`${errorClass} mt-3.5 mb-0`}>
            {send.error instanceof GtcActionError
              ? send.error.message
              : "That didn't go through. Try again."}
          </p>
        ) : null}
        <div class="mt-[18px] flex flex-wrap justify-end gap-3">
          <Button
            variant="secondary"
            size="lg"
            shadow="none"
            disabled={busy}
            onClick={() => onClose(false)}
          >
            {copy.cancel}
          </Button>
          <Button
            type="submit"
            variant={kind === "cancelDeal" ? "danger" : "primary"}
            size="lg"
            shadow={kind === "cancelDeal" ? "none" : "flame"}
            disabled={busy || (needsAmount && (cents === null || unchanged))}
          >
            {busy ? "Sending…" : copy.confirm}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

const NOTHING_HAPPENED: Record<OfferDialogKind, string> = {
  accept: "Nothing was accepted.",
  reject: "Nothing was rejected.",
  counter: "Your counter wasn't sent.",
  change: "Your change wasn't sent.",
  withdraw: "Nothing was withdrawn.",
  cancelDeal: "The deal wasn't cancelled.",
};

type Copy = {
  title: string;
  text: string | null;
  confirm: string;
  cancel: string;
  placeholder?: string;
};

/** The question, and the words on its buttons. `cents` is the typed amount, when it's valid. */
function describeAction(kind: OfferDialogKind, view: OfferView, cents: number | null): Copy {
  const { offer, state, them, role, buyerCanChange } = view;
  const Them = capitalize(them);
  const amount = formatPrice(offer.amount);
  const free = offer.amount === 0;
  const seller = role === "seller";
  const thing = seller === (offer.by === view.meId) ? "counter" : free ? "request" : "offer";
  const named = free ? thing : `${amount} ${thing}`;

  switch (kind) {
    case "accept":
      return {
        title: seller
          ? free
            ? `Give this game to ${them}?`
            : `Accept ${them}'s ${named}?`
          : `Accept ${them}'s ${amount} price?`,
        text: seller
          ? "Your listing turns Pending and other offers go on hold until you trade the game or cancel."
          : `This agrees the deal. You pay ${amount} when you meet.`,
        confirm: seller && free ? `Give to ${them}` : `Accept ${amount}`,
        cancel: "Not yet",
        placeholder: "Saturday at noon works for me",
      };
    case "counter":
      return {
        title: `Counter ${them}'s ${named}`,
        text: null,
        confirm: cents === null ? "Send counter" : `Counter with ${formatPrice(cents)}`,
        cancel: "Cancel",
      };
    case "reject":
      return {
        title: `Reject ${them}'s ${named}?`,
        text: seller
          ? free
            ? `${Them} can ask again.`
            : `${Them} can change the offer and send it again.`
          : "You can still send a new amount.",
        confirm: `Reject ${thing}`,
        cancel: "Cancel",
        placeholder: "Let them know why",
      };
    case "change":
      return {
        title: "Change your offer",
        text: null,
        confirm:
          cents === null
            ? "Change offer"
            : cents === offer.amount && state !== "live"
              ? `Send ${formatPrice(cents)} again`
              : `Change to ${formatPrice(cents)}`,
        cancel: "Cancel",
      };
    case "withdraw":
      return {
        title: `Withdraw your ${named}?`,
        text: seller
          ? `${Them} won't be able to accept it.${buyerCanChange ? ` ${Them} can still send a new amount.` : ""}`
          : `${Them} won't be able to accept it.${buyerCanChange ? " You can send it again later." : ""}`,
        confirm: `Withdraw ${thing}`,
        cancel: `Keep ${thing}`,
      };
    case "cancelDeal":
      return {
        title: seller ? `Cancel the deal with ${them}?` : "Cancel this deal?",
        text: seller
          ? `Your listing opens again and any offers on hold come back. ${Them} is told.`
          : `${Them} is told, and the game is available again.`,
        confirm: "Cancel deal",
        cancel: "Keep deal",
        placeholder: "Let them know why",
      };
  }
}

/** Why the action isn't possible any more. */
function overtaken(kind: OfferDialogKind, view: OfferView): { title: string; text: string } {
  const { offer, state, them, meId } = view;
  if (kind !== "cancelDeal" && state === "accepted" && offer.by === meId && offer.amount > 0) {
    const amount = formatPrice(offer.amount);
    const thing = view.role === "seller" ? "counter" : "offer";
    const before = kind === "withdraw" ? "you withdrew it" : "this change arrived";
    return {
      title: `${capitalize(them)} already accepted`,
      text: `Your ${amount} ${thing} was accepted before ${before}, so ${amount} is the deal. You can still cancel it.`,
    };
  }
  const { title, lines } = describeOffer(view);
  return { title, text: lines[0] ?? "" };
}
