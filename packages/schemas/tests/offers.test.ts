import { describe, expect, test } from "vite-plus/test";
import config from "../../../appwrite.config.json" with { type: "json" };
import {
  conversationSchema,
  GTC_TABLES,
  listingDealSchema,
  messageSchema,
  type Conversation,
  type ListingStatus,
} from "../src/gtc.ts";
import {
  changeAmountError,
  conversationOffer,
  currentOfferState,
  DEAL_KIND_VALUES,
  dealActions,
  MESSAGE_KIND_VALUES,
  OFFER_STATE_VALUES,
  OFFER_TTL_MS,
  offerActions,
  offerAmountError,
  offerExpiresAt,
  offerMessageId,
  offerTurn,
  type OfferState,
} from "../src/offers.ts";

const BUYER = "dana";
const SELLER = "nando";
const made = new Date("2026-12-24T12:00:00.000Z");
const later = (ms: number) => new Date(made.getTime() + ms);
const row = { $id: "c1", $createdAt: made.toISOString(), $updatedAt: made.toISOString() };

const thread: Conversation = {
  ...row,
  participantIds: [BUYER, SELLER],
  senderId: BUYER,
  recipientId: SELLER,
  listingId: "l1",
  listingGameName: "Temporum",
  pairKey: "dana:nando:l1",
  lastMessageText: null,
  lastMessageAt: null,
  lastSenderId: null,
  senderLastReadAt: made.toISOString(),
  recipientLastReadAt: made.toISOString(),
};
const withOffer = (state: OfferState, by = BUYER, over: Partial<Conversation> = {}) => ({
  ...thread,
  offerAmount: 1200,
  offerListedPrice: 1500,
  offerBy: by,
  offerState: state,
  offerVersion: 1,
  offerExpiresAt: offerExpiresAt(made),
  ...over,
});
const actions = (
  conversation: Conversation,
  userId: string,
  status: ListingStatus = "open",
  now = later(1000),
  price = 1500,
) => offerActions({ conversation, listing: { status, price }, userId, now });

describe("rows", () => {
  test("conversations and messages from before offers still parse", () => {
    expect(conversationOffer(conversationSchema.parse(thread))).toBeNull();
    const old = { ...row, conversationId: "c1", senderId: BUYER, text: "Hi" };
    expect(messageSchema.parse(old).kind).toBe("text");
    // Appwrite returns null for columns added after the row was written.
    const nulls = { kind: null, offerVersion: null, offerAmount: null, note: null };
    expect(messageSchema.parse({ ...old, ...nulls }).kind).toBe("text");
    expect(
      conversationOffer(
        conversationSchema.parse({
          ...thread,
          offerAmount: null,
          offerListedPrice: null,
          offerBy: null,
          offerState: null,
          offerVersion: null,
          offerExpiresAt: null,
        }),
      ),
    ).toBeNull();
  });

  test("a $0 offer is still an offer", () => {
    const free = withOffer("live", BUYER, { offerAmount: 0, offerListedPrice: 0 });
    expect(conversationOffer(free)?.amount).toBe(0);
  });

  test("a deal can be a marker without a buyer", () => {
    const marker = { ...row, kind: "elsewhere", sellerId: SELLER, completedAt: null };
    const empty = { buyerId: null, conversationId: null, offerVersion: null, amount: null };
    expect(listingDealSchema.parse({ ...marker, ...empty }).kind).toBe("elsewhere");
  });

  test("offer message ids fit Appwrite's 36 characters", () => {
    expect(offerMessageId("6ae7a0810019ddca5a94", 9999)).toBe("6ae7a0810019ddca5a94.9999");
    expect(offerMessageId("x".repeat(20), 999_999).length).toBeLessThanOrEqual(36);
  });
});

describe("appwrite.config.json", () => {
  const table = (id: string) => {
    const found = config.tables.find((t) => t.databaseId === "gtc" && t.$id === id);
    if (!found) throw new Error(`No table ${id}`);
    return found;
  };
  const elements = (id: string, key: string) => {
    const column = table(id).columns.find((c) => c.key === key);
    return column && "elements" in column ? column.elements : undefined;
  };

  test("lists the same enum values as the schemas", () => {
    expect(elements("conversations", "offerState")).toEqual([...OFFER_STATE_VALUES]);
    expect(elements("messages", "kind")).toEqual([...MESSAGE_KIND_VALUES]);
    expect(elements("listingDeals", "kind")).toEqual([...DEAL_KIND_VALUES]);
  });

  test("has a column for every offer field", () => {
    const keys = (id: string) => table(id).columns.map((c) => c.key);
    const fields = (shape: object) => Object.keys(shape).filter((key) => !key.startsWith("$"));
    expect(keys("conversations").sort()).toEqual(fields(conversationSchema.shape).sort());
    expect(keys("messages").sort()).toEqual(fields(messageSchema.shape).sort());
    expect(keys("listingDeals").sort()).toEqual(fields(listingDealSchema.shape).sort());
  });

  test("keeps offers and deals private", () => {
    for (const id of [GTC_TABLES.conversations, GTC_TABLES.messages, GTC_TABLES.listingDeals]) {
      expect(table(id).rowSecurity).toBe(true);
      expect(table(id).$permissions).toEqual([]);
    }
  });
});

describe("currentOfferState", () => {
  const state = (stored: OfferState, status: ListingStatus, now = later(1000)) =>
    currentOfferState(conversationOffer(withOffer(stored))!, status, now);

  test("expires a live offer exactly 7 days after it was made", () => {
    expect(state("live", "open", later(OFFER_TTL_MS - 1))).toBe("live");
    expect(state("live", "open", later(OFFER_TTL_MS))).toBe("expired");
  });
  test("follows the listing before stored states catch up", () => {
    expect(state("live", "pending")).toBe("held");
    expect(state("live", "complete")).toBe("closed");
    expect(state("held", "open")).toBe("live");
    expect(state("held", "complete")).toBe("closed");
  });
  test("does not expire an offer while it is on hold", () => {
    expect(state("held", "pending", later(OFFER_TTL_MS * 2))).toBe("held");
    expect(state("held", "open", later(OFFER_TTL_MS * 2))).toBe("live");
  });
  test("leaves finished offers alone", () => {
    for (const done of ["accepted", "rejected", "withdrawn", "cancelled", "traded"] as const)
      expect(state(done, "complete", later(OFFER_TTL_MS * 2))).toBe(done);
  });
});

describe("offerActions", () => {
  test("only the buyer can make the first offer, on an open listing", () => {
    expect(actions(thread, BUYER)).toEqual(["make"]);
    expect(actions(thread, SELLER)).toEqual([]);
    expect(actions(thread, BUYER, "pending")).toEqual([]);
    expect(actions(thread, BUYER, "complete")).toEqual([]);
  });
  test("the seller answers an offer; the buyer can change or withdraw it", () => {
    const live = withOffer("live");
    expect(offerTurn(live, conversationOffer(live)!)).toBe(SELLER);
    expect(actions(live, SELLER)).toEqual(["accept", "counter", "reject"]);
    expect(actions(live, BUYER)).toEqual(["change", "withdraw"]);
  });
  test("the buyer answers a counter; the seller can only withdraw it", () => {
    const counter = withOffer("live", SELLER);
    expect(actions(counter, BUYER)).toEqual(["accept", "reject", "change"]);
    expect(actions(counter, SELLER)).toEqual(["withdraw"]);
  });
  test("the buyer can change an offer after it closes, until one is accepted", () => {
    for (const closed of ["rejected", "withdrawn", "expired", "cancelled", "closed"] as const) {
      expect(actions(withOffer(closed), BUYER)).toEqual(["change"]);
      expect(actions(withOffer(closed), SELLER)).toEqual([]);
      expect(actions(withOffer(closed), BUYER, "pending")).toEqual([]);
    }
  });
  test("a late accept of an expired offer is refused", () => {
    expect(actions(withOffer("live"), SELLER, "open", later(OFFER_TTL_MS))).toEqual([]);
    expect(actions(withOffer("live"), BUYER, "open", later(OFFER_TTL_MS))).toEqual(["change"]);
  });
  test("an offer on hold can only be withdrawn by whoever made it", () => {
    for (const stored of ["live", "held"] as const) {
      expect(actions(withOffer(stored), BUYER, "pending")).toEqual(["withdraw"]);
      expect(actions(withOffer(stored), SELLER, "pending")).toEqual([]);
    }
  });
  test("either side can cancel a deal until the game is traded", () => {
    for (const userId of [BUYER, SELLER]) {
      expect(actions(withOffer("accepted"), userId, "pending")).toEqual(["cancelDeal"]);
      expect(actions(withOffer("accepted"), userId, "complete")).toEqual([]);
      expect(actions(withOffer("traded"), userId, "complete")).toEqual([]);
    }
  });
  test("a free game can't be countered", () => {
    const ask = withOffer("live", BUYER, { offerAmount: 0, offerListedPrice: 0 });
    expect(actions(ask, SELLER, "open", later(1000), 0)).toEqual(["accept", "reject"]);
  });
  test("strangers, deleted listings and conversations without a listing get nothing", () => {
    expect(actions(withOffer("live"), "sam")).toEqual([]);
    const gone = { conversation: withOffer("live"), listing: null, now: made };
    expect(offerActions({ ...gone, userId: SELLER })).toEqual([]);
    expect(actions({ ...thread, listingId: null }, BUYER)).toEqual([]);
  });
});

describe("amounts", () => {
  test("allows whole dollars from $0 to the listed price", () => {
    expect(offerAmountError(0, 1500)).toBeNull();
    expect(offerAmountError(1200, 1500)).toBeNull();
    expect(offerAmountError(1500, 1500)).toBeNull();
    expect(offerAmountError(1600, 1500)).toMatch("listed price");
    expect(offerAmountError(-100, 1500)).not.toBeNull();
    expect(offerAmountError(1250, 1500)).toMatch("whole dollar");
    expect(offerAmountError(Number.NaN, 1500)).not.toBeNull();
  });
  test("allows the full price even when it has cents", () => {
    expect(offerAmountError(1550, 1550)).toBeNull();
    expect(offerAmountError(1525, 1550)).toMatch("whole dollar");
  });
  test("a live offer must change, and a closed one can be sent again", () => {
    const offer = conversationOffer(withOffer("live"))!;
    expect(changeAmountError(1200, 1500, offer, "live")).not.toBeNull();
    expect(changeAmountError(1100, 1500, offer, "live")).toBeNull();
    expect(changeAmountError(1200, 1500, offer, "expired")).toBeNull();
    expect(changeAmountError(1200, 1000, offer, "expired")).toMatch("listed price");
  });
});

test("dealActions: a listing is completed or reopened, never set to pending", () => {
  expect(dealActions("open")).toEqual(["complete"]);
  expect(dealActions("pending")).toEqual(["complete"]);
  expect(dealActions("complete")).toEqual(["reopen"]);
});
