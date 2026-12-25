import {
  changeAmountError,
  conversationPairKey,
  conversationRole,
  currentOfferState,
  dealActions,
  formatPrice,
  offerActions,
  offerAmountError,
  offerExpiresAt,
  offerMessageId,
  offerTurn,
  type Conversation,
  type GtcActionResult,
  type Listing,
  type ListingDeal,
  type Message,
  type MessageKind,
  type Offer,
  type OfferAction,
  type OfferState,
  type ParsedGtcAction,
} from "@omnium/schemas";
import {
  LAST_MESSAGE_PREVIEW_LENGTH,
  done,
  fail,
  loadOwnConversation,
  ownListing,
  readTimeKey,
  refreshHasUnread,
  type Deps,
  type Failure,
} from "./common.ts";
import { ConflictError, MAX_WRITES, type Data, type Write } from "./store.ts";

/**
 * Offer and deal actions. Each one saves in a single transaction, and two fixed row ids decide
 * who wins when requests overlap: `messages/<conversation>.<version>` for everything that happens
 * to one offer, and `listingDeals/<listing>` for everything that takes the listing off the market.
 */

type Action<Name extends ParsedGtcAction["action"]> = Extract<ParsedGtcAction, { action: Name }>;

const MAX_ATTEMPTS = 4;
const CHANGED = fail("conflict", "This offer changed. Check the latest version and try again.");
const DELETING = fail("conflict", "The seller is deleting this listing.");
export const BUSY = fail("conflict", "Something else changed at the same moment. Try again.");

// ---------------------------------------------------------------- reading offers

const STATE_AFTER: Partial<Record<MessageKind, OfferState>> = {
  offer: "live",
  change: "live",
  counter: "live",
  release: "live",
  hold: "held",
  accept: "accepted",
  reject: "rejected",
  withdraw: "withdrawn",
  expire: "expired",
  cancel: "cancelled",
  close: "closed",
  trade: "traded",
};
/** Entries that set the amount, and whose sender is the person who made the offer. */
const SETS_AMOUNT: readonly MessageKind[] = ["offer", "change", "counter"];

/**
 * The offer as its own messages tell it. The copy on the conversation can be out of date, because
 * messages and read markers update the same row. Only the listed price at the time isn't on the
 * messages; it is shown to people but never used to decide anything, so it comes from the copy.
 */
function offerFromMessages(
  messages: Message[],
  conversation: Conversation,
  listing: Listing | null,
): Offer | null {
  const entries = messages
    .filter((message) => message.offerVersion != null && STATE_AFTER[message.kind])
    .sort((a, b) => a.offerVersion! - b.offerVersion!);
  const newest = entries.at(-1);
  if (!newest) return null;
  const terms = entries.findLast((entry) => SETS_AMOUNT.includes(entry.kind));
  if (terms?.offerAmount == null) throw new Error(`Offer ${newest.$id} has no amount`);
  const clockStart = entries.findLast((entry) => STATE_AFTER[entry.kind] === "live")!;
  return {
    amount: terms.offerAmount,
    listedPrice: conversation.offerListedPrice ?? listing?.price ?? terms.offerAmount,
    by: terms.senderId,
    state: STATE_AFTER[newest.kind]!,
    version: newest.offerVersion!,
    expiresAt: offerExpiresAt(new Date(clockStart.$createdAt)),
  };
}

const offerColumns = (offer: Offer | null) => ({
  offerAmount: offer?.amount ?? null,
  offerListedPrice: offer?.listedPrice ?? null,
  offerBy: offer?.by ?? null,
  offerState: offer?.state ?? null,
  offerVersion: offer?.version ?? null,
  offerExpiresAt: offer?.expiresAt ?? null,
});

/** The conversation's offer from its messages, and the conversation with that offer copied on. */
async function loadOffer(deps: Deps, conversation: Conversation, listing: Listing | null) {
  const messages = await deps.store.listOfferMessages([conversation.$id]);
  const offer = offerFromMessages(messages, conversation, listing);
  return { offer, conversation: { ...conversation, ...offerColumns(offer) } };
}

// ---------------------------------------------------------------- writing offers

type Entry = {
  kind: MessageKind;
  text: string;
  /** The offer after this entry. Its version names the message, which is what stops a rival. */
  offer: Offer;
  senderId: string;
  note?: string | null;
  previousAmount?: number;
  /** Written for the seller by the app, so it doesn't count as the seller reading the thread. */
  automatic?: boolean;
};

const nextOffer = (offer: Offer, change: Partial<Offer>): Offer => ({
  ...offer,
  ...change,
  version: offer.version + 1,
});

/** The permanent message for an entry, and what it changes on the conversation. */
function writeEntry(deps: Deps, conversation: Conversation, entry: Entry) {
  const { kind, text, offer, senderId, note = null, previousAmount = null } = entry;
  const now = deps.now().toISOString();
  const message: Write = {
    create: "messages",
    id: offerMessageId(conversation.$id, offer.version),
    data: {
      conversationId: conversation.$id,
      senderId,
      text,
      kind,
      offerVersion: offer.version,
      offerAmount: offer.amount,
      offerPreviousAmount: previousAmount,
      note,
    },
    readers: [conversation.senderId, conversation.recipientId],
  };
  const changes: Partial<Data<Conversation>> = {
    ...offerColumns(offer),
    lastMessageText: text.slice(0, LAST_MESSAGE_PREVIEW_LENGTH),
    lastMessageAt: now,
    lastSenderId: senderId,
    ...(entry.automatic ? {} : { [readTimeKey(conversation, senderId)]: now }),
  };
  return { message, changes };
}

function entryWrites(deps: Deps, conversation: Conversation, entry: Entry): Write[] {
  const { message, changes } = writeEntry(deps, conversation, entry);
  return [message, { update: "conversations", id: conversation.$id, data: changes }];
}

type Plan = { writes: Write[]; id: string; created?: boolean };

/**
 * Saves a plan. A refused commit doesn't say why, so `plan` runs again on fresh data: it either
 * finds what changed and returns the reason, or finds nothing that matters and is saved again.
 */
export async function save(
  deps: Deps,
  plan: () => Promise<Plan | GtcActionResult>,
): Promise<{ result: GtcActionResult }> {
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    const next = await plan();
    if ("ok" in next) return { result: next };
    try {
      await deps.store.commit(next.writes);
      return { result: done(next.id, next.created) };
    } catch (error) {
      if (!(error instanceof ConflictError)) throw error;
      deps.logError(`Commit ${attempt} for ${next.id} failed: ${String(error)}`);
    }
  }
  return { result: BUSY };
}

// ---------------------------------------------------------------- other buyers' offers

const AUTOMATIC: Partial<Record<OfferState, { kind: MessageKind; text: string }>> = {
  held: {
    kind: "hold",
    text: "On hold: the seller accepted another offer. This one comes back if that deal is cancelled.",
  },
  live: {
    kind: "release",
    text: "Back on: the other deal was cancelled. This offer is open for another 7 days.",
  },
  closed: { kind: "close", text: "Closed: the game was traded." },
};
/** Each offer takes a message and a conversation update. */
const SETTLE_BATCH = Math.floor(MAX_WRITES / 2);
const SETTLE_PASSES = 4;

/** The writes that bring one conversation in line with its listing; none when it already is. */
function settleWrites(
  deps: Deps,
  stored: Conversation,
  messages: Message[],
  listing: Listing,
  deal: ListingDeal | null,
): Write[] {
  const offer = offerFromMessages(messages, stored, listing);
  if (!offer) return [];
  // Only a real deal holds offers, and only its end releases them. A listing set to Pending by hand,
  // before only deals could change the status, has no deal.
  const follows =
    listing.status === "complete" || (listing.status === "pending") === (deal?.kind === "offer");
  // An offer still running when the deal was made is on hold, even if nobody has recorded it yet.
  const asOf = listing.status === "pending" && deal ? new Date(deal.$createdAt) : deps.now();
  const state = currentOfferState(offer, listing.status, asOf);
  const automatic = AUTOMATIC[state];
  if (follows && automatic && state !== offer.state) {
    const change = state === "live" ? { state, expiresAt: offerExpiresAt(deps.now()) } : { state };
    return entryWrites(deps, stored, {
      ...automatic,
      offer: nextOffer(offer, change),
      senderId: listing.userId,
      automatic: true,
    });
  }
  // Repair a copy that a message or read marker put back to an older version.
  if (stored.offerVersion !== offer.version || stored.offerState !== offer.state) {
    return [{ update: "conversations", id: stored.$id, data: offerColumns(offer) }];
  }
  return [];
}

/**
 * Holds, releases or closes every offer that no longer matches its listing. It works from what is
 * stored now, not from what just happened, so a run that crashed is finished by the next one: every
 * offer action on the listing ends here. Until then `currentOfferState` already gives the right
 * answer. Returns false when something could not be saved.
 */
async function settle(deps: Deps, listingId: string): Promise<boolean> {
  const { store } = deps;
  for (let pass = 0; pass < SETTLE_PASSES; pass++) {
    const listing = await store.getListing(listingId);
    if (!listing) return true;
    const deal = await store.getDeal(listingId);
    const conversations = await store.listListingConversations(listingId);
    if (conversations.length === 0) return true;
    const messages = await store.listOfferMessages(conversations.map(({ $id }) => $id));
    const pending = conversations
      .map((conversation) => {
        const own = messages.filter((message) => message.conversationId === conversation.$id);
        return settleWrites(deps, conversation, own, listing, deal);
      })
      .filter((writes) => writes.length > 0);
    if (pending.length === 0) return true;
    // One busy conversation refuses its whole batch, so later passes save them one by one.
    const size = pass === 0 ? SETTLE_BATCH : 1;
    for (let start = 0; start < pending.length; start += size) {
      try {
        await store.commit(pending.slice(start, start + size).flat());
      } catch (error) {
        if (!(error instanceof ConflictError)) throw error;
        deps.logError(`Settling offers on ${listingId} failed: ${String(error)}`);
      }
    }
    // The next pass checks the result, and that the listing didn't change in the meantime.
  }
  return false;
}

/** `settle` for when the action itself is already decided: a failure here must not undo that. */
async function trySettle(deps: Deps, listingId: string): Promise<void> {
  try {
    await settle(deps, listingId);
  } catch (error) {
    deps.logError(`Unable to settle offers on ${listingId}: ${String(error)}`);
  }
}

/** Runs after every action. A refusal can mean the person was shown an outdated copy: fix that too. */
async function finish(
  deps: Deps,
  listingId: string | null,
  { result }: { result: GtcActionResult },
): Promise<GtcActionResult> {
  if (!listingId || (!result.ok && result.error !== "conflict")) return result;
  await trySettle(deps, listingId);
  try {
    await refreshHasUnread(deps.store, listingId);
  } catch (error) {
    deps.logError(`Unable to update unread state of ${listingId}: ${String(error)}`);
  }
  return result;
}

// ---------------------------------------------------------------- offer actions

type Context = {
  conversation: Conversation;
  offer: Offer | null;
  listing: Listing | null;
  userId: string;
  now: Date;
};

const REFUSED_STATE: Partial<Record<OfferState, string>> = {
  rejected: "This offer was already rejected.",
  withdrawn: "This offer was withdrawn.",
  expired: "This offer expired.",
  cancelled: "This deal was cancelled.",
  closed: "This offer is closed.",
};

/** Why `offerActions` doesn't include an action, in words for the person who tried it. */
function refusal({ conversation, offer, listing, userId, now }: Context, action: OfferAction) {
  if (!listing) return fail("not_found", "This listing is gone.");
  const buyer = conversationRole(conversation, userId) === "buyer";
  if (action === "change" && !buyer) {
    return fail("forbidden", "Only the buyer can change the offer.");
  }
  const state = offer && currentOfferState(offer, listing.status, now);
  if (listing.status === "complete") return fail("conflict", "This game was already traded.");
  if (action === "cancelDeal") return fail("conflict", "There's no deal to cancel here.");
  if (state === "accepted") return fail("conflict", "This offer was already accepted.");
  if (listing.status === "pending") {
    return state === "held"
      ? fail("conflict", "The seller accepted another offer, so this one is on hold.")
      : fail("conflict", "The seller already accepted an offer on this game.");
  }
  if (!offer || !state) return fail("conflict", "There's no offer here yet.");
  const reason = REFUSED_STATE[state];
  if (reason) return fail("conflict", reason);
  if (action === "withdraw") {
    return fail("forbidden", "Only the person who made this offer can withdraw it.");
  }
  if (offerTurn(conversation, offer) !== userId) {
    return fail("forbidden", "Only the person who received this offer can answer it.");
  }
  if (action === "counter") {
    return buyer
      ? fail("invalid_request", "Change your offer instead of countering.")
      : fail("invalid_request", "A free game can't be countered.");
  }
  return CHANGED;
}

type Allowed = { conversation: Conversation; offer: Offer; listing: Listing };

/** Runs an action on an existing offer: loads it, checks the rules, saves, then settles. */
async function actOnOffer(
  deps: Deps,
  action: { conversationId: string; version?: number | undefined },
  userId: string,
  name: OfferAction,
  plan: (allowed: Allowed) => Promise<Write[] | Failure>,
): Promise<GtcActionResult> {
  const { store } = deps;
  let listingId: string | null = null;
  // Without a version from the person, a retry still may not act on an offer that changed.
  let seen = action.version;
  const outcome = await save(deps, async () => {
    const own = await loadOwnConversation(store, action.conversationId, userId);
    if ("ok" in own) return own;
    if (!own.listingId) return fail("not_found", "This listing is gone.");
    listingId = own.listingId;
    const listing = await store.getListing(own.listingId);
    const { offer, conversation } = await loadOffer(deps, own, listing);
    const now = deps.now();
    seen ??= offer?.version;
    const changed = offer !== null && offer.version !== seen;
    // Once the listing moved on, saying so helps more than "this offer changed".
    if (changed && listing?.status === "open") return CHANGED;
    if (!listing || !offer || !offerActions({ conversation, listing, userId, now }).includes(name))
      return refusal({ conversation, offer, listing, userId, now }, name);
    if (changed) return CHANGED;
    const revives = name === "change" || name === "counter";
    if (revives && (await store.getDeal(listing.$id))?.kind === "deleted") return DELETING;
    const writes = await plan({ conversation, offer, listing });
    return Array.isArray(writes) ? { writes, id: conversation.$id } : writes;
  });
  return finish(deps, listingId, outcome);
}

export async function makeOffer(
  deps: Deps,
  { listingId, amount, note }: Action<"makeOffer">,
  userId: string,
): Promise<GtcActionResult> {
  const { store } = deps;
  const outcome = await save(deps, async () => {
    const listing = await store.getListing(listingId);
    if (!listing) return fail("not_found", "This listing is gone.");
    const sellerId = listing.userId;
    if (sellerId === userId) {
      return fail("invalid_request", "You can't make an offer on your own game.");
    }
    if ((await store.getDeal(listingId))?.kind === "deleted") return DELETING;
    const now = deps.now();
    const time = now.toISOString();
    const pairKey = conversationPairKey(userId, sellerId, listingId);
    const existing = await store.findConversationByPairKey(pairKey);
    const loaded = existing && (await loadOffer(deps, existing, listing));
    const id = existing?.$id ?? deps.newId();
    const data: Data<Conversation> = {
      participantIds: [userId, sellerId],
      senderId: userId,
      recipientId: sellerId,
      listingId,
      listingGameName: listing.gameName,
      pairKey,
      lastMessageText: null,
      lastMessageAt: null,
      lastSenderId: null,
      senderLastReadAt: time,
      recipientLastReadAt: time,
    };
    const conversation = loaded?.conversation ?? {
      $id: id,
      $createdAt: time,
      $updatedAt: time,
      ...data,
    };
    if (!offerActions({ conversation, listing, userId, now }).includes("make")) {
      return loaded?.offer && listing.status === "open"
        ? fail("conflict", "You already made an offer on this game. Change that one instead.")
        : refusal({ conversation, offer: loaded?.offer ?? null, listing, userId, now }, "make");
    }
    const amountError = offerAmountError(amount, listing.price);
    if (amountError) return fail("invalid_request", amountError);

    const entry = writeEntry(deps, conversation, {
      kind: "offer",
      text: `Offered ${formatPrice(amount)}`,
      note,
      senderId: userId,
      offer: {
        amount,
        listedPrice: listing.price,
        by: userId,
        state: "live",
        version: 1,
        expiresAt: offerExpiresAt(now),
      },
    });
    const saveConversation: Write = existing
      ? { update: "conversations", id, data: entry.changes }
      : {
          create: "conversations",
          id,
          data: { ...data, ...entry.changes },
          readers: data.participantIds,
        };
    return { writes: [entry.message, saveConversation], id, created: !existing };
  });
  return finish(deps, listingId, outcome);
}

export const changeOffer = (deps: Deps, action: Action<"changeOffer">, userId: string) =>
  actOnOffer(deps, action, userId, "change", async ({ conversation, offer, listing }) => {
    const { amount, note } = action;
    const now = deps.now();
    const state = currentOfferState(offer, listing.status, now);
    const error = changeAmountError(amount, listing.price, offer, state);
    if (error) return fail("invalid_request", error);
    return entryWrites(deps, conversation, {
      kind: "change",
      text:
        amount === offer.amount
          ? `Offered ${formatPrice(amount)} again`
          : `Changed the offer from ${formatPrice(offer.amount)} to ${formatPrice(amount)}`,
      note,
      senderId: userId,
      previousAmount: offer.amount,
      offer: nextOffer(offer, {
        amount,
        listedPrice: listing.price,
        by: userId,
        state: "live",
        expiresAt: offerExpiresAt(now),
      }),
    });
  });

export function answerOffer(deps: Deps, action: Action<"answerOffer">, userId: string) {
  const { note } = action;
  return actOnOffer(deps, action, userId, action.answer, async (allowed) => {
    const { conversation, offer, listing } = allowed;
    if (action.answer === "accept") return acceptWrites(deps, allowed, userId, note);
    if (action.answer === "reject") {
      return entryWrites(deps, conversation, {
        kind: "reject",
        text: `Rejected ${formatPrice(offer.amount)}`,
        note,
        senderId: userId,
        offer: nextOffer(offer, { state: "rejected" }),
      });
    }
    const { amount } = action;
    const error = changeAmountError(amount, listing.price, offer, "live");
    if (error) return fail("invalid_request", error);
    return entryWrites(deps, conversation, {
      kind: "counter",
      text: `Countered ${formatPrice(offer.amount)} with ${formatPrice(amount)}`,
      note,
      senderId: userId,
      previousAmount: offer.amount,
      offer: nextOffer(offer, {
        amount,
        listedPrice: listing.price,
        by: userId,
        expiresAt: offerExpiresAt(deps.now()),
      }),
    });
  });
}

const DEAL_TAKEN = {
  offer: "The seller already accepted an offer on this game.",
  elsewhere: "This game was already traded.",
  deleted: "The seller is deleting this listing.",
} as const;

async function acceptWrites(
  deps: Deps,
  { conversation, offer, listing }: Allowed,
  userId: string,
  note: string | null,
): Promise<Write[] | Failure> {
  const taken = await deps.store.getDeal(listing.$id);
  if (taken) return fail("conflict", DEAL_TAKEN[taken.kind]);
  return [
    {
      create: "listingDeals",
      id: listing.$id,
      data: {
        kind: "offer",
        sellerId: listing.userId,
        buyerId: conversation.senderId,
        conversationId: conversation.$id,
        offerVersion: offer.version,
        amount: offer.amount,
        completedAt: null,
      },
      readers: [conversation.senderId, listing.userId],
    },
    ...entryWrites(deps, conversation, {
      kind: "accept",
      text: `Accepted ${formatPrice(offer.amount)}`,
      note,
      senderId: userId,
      offer: nextOffer(offer, { state: "accepted" }),
    }),
    { update: "listings", id: listing.$id, data: { status: "pending" } },
  ];
}

export const withdrawOffer = (deps: Deps, action: Action<"withdrawOffer">, userId: string) =>
  actOnOffer(deps, action, userId, "withdraw", async ({ conversation, offer }) =>
    entryWrites(deps, conversation, {
      kind: "withdraw",
      text: `Withdrew ${formatPrice(offer.amount)}`,
      note: action.note,
      senderId: userId,
      offer: nextOffer(offer, { state: "withdrawn" }),
    }),
  );

export function cancelDeal(deps: Deps, action: Action<"cancelDeal">, userId: string) {
  let settled = false;
  return actOnOffer(deps, action, userId, "cancelDeal", async (allowed) => {
    const { conversation, offer, listing } = allowed;
    // Finish an interrupted hold first. Otherwise those offers would look like they were never on
    // hold, and wouldn't get their 7 days back.
    if (!settled) await trySettle(deps, listing.$id);
    settled = true;
    const deal = await deps.store.getDeal(listing.$id);
    if (deal && deal.conversationId !== conversation.$id) return CHANGED;
    return [
      ...entryWrites(deps, conversation, {
        kind: "cancel",
        text: `Cancelled the ${formatPrice(offer.amount)} deal`,
        note: action.note,
        senderId: userId,
        offer: nextOffer(offer, { state: "cancelled" }),
      }),
      ...(deal ? [{ delete: "listingDeals", id: listing.$id } as const] : []),
      { update: "listings", id: listing.$id, data: { status: "open" } },
    ];
  });
}

// ---------------------------------------------------------------- listing actions

/**
 * Before a listing is deleted: closes its running offers and detaches its conversations, which
 * stay. Returns false when a conversation couldn't be saved; deleting again picks up from there.
 */
export async function closeThreads(deps: Deps, listing: Listing): Promise<boolean> {
  const { store } = deps;
  for (const { $id } of await store.listListingConversations(listing.$id)) {
    const { result } = await save(deps, async () => {
      const stored = await store.getConversation($id);
      if (!stored) return fail("not_found", "Conversation not found");
      const { offer, conversation } = await loadOffer(deps, stored, listing);
      const state = offer && currentOfferState(offer, "open", deps.now());
      const writes: Write[] =
        offer && state === "live"
          ? entryWrites(deps, conversation, {
              kind: "close",
              text: "Closed: the listing was deleted.",
              offer: nextOffer(offer, { state: "closed" }),
              senderId: listing.userId,
              automatic: true,
            })
          : [];
      writes.push({ update: "conversations", id: $id, data: { listingId: null } });
      return { writes, id: $id };
    });
    if (!result.ok && result.error !== "not_found") return false;
  }
  return true;
}

/** What a thread with a running offer records when the seller changes the listed price. */
function priceWrites(
  deps: Deps,
  conversation: Conversation,
  sellerId: string,
  from: number,
  to: number,
): Write[] {
  const text = `Changed the price from ${formatPrice(from)} to ${formatPrice(to)}`;
  return [
    {
      create: "messages",
      id: deps.newId(),
      data: {
        conversationId: conversation.$id,
        senderId: sellerId,
        text,
        kind: "price",
        offerAmount: to,
        offerPreviousAmount: from,
      },
      readers: [conversation.senderId, conversation.recipientId],
    },
    {
      update: "conversations",
      id: conversation.$id,
      data: {
        lastMessageText: text,
        lastMessageAt: deps.now().toISOString(),
        lastSenderId: sellerId,
      },
    },
  ];
}

/** The price entries for every thread on the listing whose offer is still running. */
export async function priceChangeWrites(
  deps: Deps,
  listing: Listing,
  price: number,
): Promise<Write[][]> {
  const conversations = await deps.store.listListingConversations(listing.$id);
  if (conversations.length === 0) return [];
  const messages = await deps.store.listOfferMessages(conversations.map(({ $id }) => $id));
  return conversations.flatMap((stored) => {
    const own = messages.filter((message) => message.conversationId === stored.$id);
    const offer = offerFromMessages(own, stored, listing);
    if (!offer || currentOfferState(offer, listing.status, deps.now()) !== "live") return [];
    return [priceWrites(deps, stored, listing.userId, listing.price, price)];
  });
}

/** The entry that ends or reverts the deal's own offer. None when that offer isn't in `from`. */
async function dealEntry(
  deps: Deps,
  deal: ListingDeal | null,
  listing: Listing,
  from: OfferState,
  entry: { kind: MessageKind; text: (amount: string) => string; state: OfferState },
): Promise<Write[]> {
  if (deal?.kind !== "offer" || !deal.conversationId) return [];
  const stored = await deps.store.getConversation(deal.conversationId);
  if (!stored) return [];
  const { offer, conversation } = await loadOffer(deps, stored, listing);
  if (offer?.state !== from) return [];
  return entryWrites(deps, conversation, {
    kind: entry.kind,
    text: entry.text(formatPrice(offer.amount)),
    senderId: listing.userId,
    offer: nextOffer(offer, { state: entry.state }),
  });
}

export async function completeListing(
  deps: Deps,
  action: Action<"completeListing">,
  userId: string,
): Promise<GtcActionResult> {
  const { store } = deps;
  const { listingId } = action;
  const outcome = await save(deps, async () => {
    const listing = await ownListing(store, listingId, userId);
    if (!listing) return fail("not_found", "Listing not found");
    if (!dealActions(listing.status).includes("complete")) {
      return fail("conflict", "This game was already traded.");
    }
    const deal = await store.getDeal(listingId);
    if (deal?.kind === "deleted") return fail("conflict", "This listing is being deleted.");
    const accepted = deal?.kind === "offer" ? deal.conversationId : null;
    if (accepted !== action.conversationId) {
      return accepted
        ? fail("conflict", "An offer on this game was just accepted. Check it and try again.")
        : fail("conflict", "That deal was cancelled.");
    }
    const completedAt = deps.now().toISOString();
    return {
      id: listingId,
      writes: [
        deal
          ? { update: "listingDeals", id: listingId, data: { completedAt } }
          : {
              create: "listingDeals",
              id: listingId,
              data: {
                kind: "elsewhere",
                sellerId: userId,
                buyerId: null,
                conversationId: null,
                offerVersion: null,
                amount: null,
                completedAt,
              },
              readers: [userId],
            },
        ...(await dealEntry(deps, deal, listing, "accepted", {
          kind: "trade",
          text: (amount) => `Traded for ${amount}`,
          state: "traded",
        })),
        { update: "listings", id: listingId, data: { status: "complete" } },
      ],
    };
  });
  return finish(deps, listingId, outcome);
}

export async function reopenListing(
  deps: Deps,
  listingId: string,
  userId: string,
): Promise<GtcActionResult> {
  const { store } = deps;
  const outcome = await save(deps, async () => {
    const listing = await ownListing(store, listingId, userId);
    if (!listing) return fail("not_found", "Listing not found");
    if (!dealActions(listing.status).includes("reopen")) {
      return fail("conflict", "This listing isn't marked as traded.");
    }
    // Finish an interrupted close first, or offers that ended with the trade would come back.
    if (!(await settle(deps, listingId))) return BUSY;
    const deal = await store.getDeal(listingId);
    return {
      id: listingId,
      writes: [
        // The trade didn't happen after all, so that buyer can make an offer again.
        ...(await dealEntry(deps, deal, listing, "traded", {
          kind: "cancel",
          text: (amount) => `Reopened the listing: the ${amount} trade didn't happen`,
          state: "cancelled",
        })),
        ...(deal ? [{ delete: "listingDeals", id: listingId } as const] : []),
        { update: "listings", id: listingId, data: { status: "open" } },
      ],
    };
  });
  return finish(deps, listingId, outcome);
}
