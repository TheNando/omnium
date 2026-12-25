import type { ThreadMessage } from "@omnium/appwrite";
import type { ComponentChildren } from "preact";
import { cx } from "../../components/ui";
import { formatDayTime, formatPrice } from "../../lib/format";
import { AmountChange } from "./Amounts";
import { capitalize } from "./describeOffer";
import { offerEntries } from "./offerHistory";

type Props = {
  messages: ThreadMessage[];
  meId: string;
  role: "buyer" | "seller" | null;
  them: string;
};

/** Messages as bubbles, and everything that happened to the offer as entries in between. */
export function ThreadLog({ messages, meId, role, them }: Props) {
  const entries = offerEntries(messages);
  return (
    // Mounted with the messages in it, so only later ones are announced.
    <div role="log" aria-label="Messages">
      <ol class="m-0 flex list-none flex-col gap-3 p-0">
        {messages.map((message) => {
          const mine = message.senderId === meId;
          const when = <When at={message.$createdAt} />;
          if (message.kind === "text") {
            return (
              <Bubble key={message.$id} mine={mine} them={them} text={message.text}>
                {when}
              </Bubble>
            );
          }
          const before = entries[entries.indexOf(message) - 1] ?? null;
          return [
            <li
              key={message.$id}
              class="rounded-xl border-2 border-dashed border-ink bg-paper px-3.5 py-2.5 text-[15px] leading-normal font-semibold break-words"
            >
              <p class="m-0">{entryWords({ message, before, mine, role, them })}</p>
              {when}
            </li>,
            message.note ? (
              <Bubble key={`${message.$id}-note`} mine={mine} them={them} text={message.note}>
                {when}
              </Bubble>
            ) : null,
          ];
        })}
      </ol>
    </div>
  );
}

function When({ at }: { at: string }) {
  return (
    <time dateTime={at} class="mt-0.5 block text-[13px] font-normal text-ink-muted">
      {formatDayTime(at)}
    </time>
  );
}

type BubbleProps = { mine: boolean; them: string; text: string; children: ComponentChildren };

function Bubble({ mine, them, text, children }: BubbleProps) {
  return (
    <li
      class={cx(
        "max-w-[84%] rounded-[14px] border-2 border-ink px-3.5 py-2.5 text-[15px] leading-normal",
        mine ? "self-end bg-[#c9efdc]" : "self-start bg-white",
      )}
    >
      {/* Sides and colors say who wrote it; this says it in words. */}
      <span class="sr-only">{mine ? "You" : capitalize(them)}: </span>
      <p class="m-0 break-words whitespace-pre-wrap">{text}</p>
      {children}
    </li>
  );
}

type EntryProps = {
  message: ThreadMessage;
  /** The offer entry before this one. */
  before: ThreadMessage | null;
  mine: boolean;
  role: Props["role"];
  them: string;
};

/** What happened, from the point of view of the person reading. */
function entryWords({ message, before, mine, role, them }: EntryProps): ComponentChildren {
  const amount = message.offerAmount ?? 0;
  const previous = message.offerPreviousAmount ?? null;
  const Who = mine ? "You" : capitalize(them);
  const their = `${them}'s`;
  const sentByBuyer = mine === (role === "buyer");
  /** "$12 offer", "$13 counter" or "request". Answers are about what the other person sent. */
  const thing = (byBuyer: boolean) =>
    amount === 0 ? (
      "request"
    ) : (
      <>
        <strong class="font-extrabold">{formatPrice(amount)}</strong>{" "}
        {byBuyer ? "offer" : "counter"}
      </>
    );
  const strong = <strong class="font-extrabold">{formatPrice(amount)}</strong>;

  switch (message.kind) {
    case "offer":
      return amount === 0 ? (
        `${Who} asked for this game`
      ) : (
        <>
          {Who} offered {strong}
        </>
      );
    case "change":
      if (previous === null || previous === amount) {
        return amount === 0 ? (
          `${Who} asked again`
        ) : (
          <>
            {Who} offered {strong} again
          </>
        );
      }
      return (
        <>
          {Who} changed {mine ? "your" : "the"} offer: <AmountChange from={previous} to={amount} />
        </>
      );
    case "counter":
      return previous === null ? (
        <>
          {Who} countered with {strong}
        </>
      ) : (
        <>
          {Who} countered: <AmountChange from={previous} to={amount} />
        </>
      );
    case "accept":
    case "reject":
      return (
        <>
          {Who} {message.kind === "accept" ? "accepted" : "rejected"} {mine ? their : "your"}{" "}
          {thing(!sentByBuyer)}
        </>
      );
    case "withdraw":
      return (
        <>
          {Who} withdrew {mine ? "your" : "the"} {thing(sentByBuyer)}
        </>
      );
    case "hold":
      return `${Who} accepted another offer. ${mine ? "This one" : "Yours"} is on hold.`;
    case "release":
      return amount === 0 ? (
        "The game is available again. The request is back."
      ) : (
        <>The game is available again. The {strong} offer is back.</>
      );
    case "cancel":
      return before?.kind === "trade"
        ? `${Who} reopened the listing. The trade didn't happen.`
        : `${Who} cancelled the deal`;
    case "trade":
      return `${Who} marked the game as traded`;
    case "price":
      return (
        <>
          {Who} changed the listed price: <AmountChange from={previous ?? amount} to={amount} />
        </>
      );
    default:
      // The stored text says why it closed, and always reads on its own.
      return message.text;
  }
}
