import { beforeEach, describe, expect, test, vi } from "vite-plus/test";
import {
  OFFER_TTL_MS,
  conversationOffer,
  gtcActionSchema,
  isConversationUnread,
  type GtcAction,
  type GtcActionResult,
  type MessageKind,
} from "@omnium/schemas";
import { runAction, type Deps } from "../src/actions.ts";
import type { Write } from "../src/store.ts";
import { FakeStore, makeGame } from "./fakeStore.ts";

const DAY = 24 * 60 * 60 * 1000;
const PRICE = 1500;
const SELLER = "alice";
const BUYER = "bob";
const RIVAL = "carol";

let store: FakeStore;
let deps: Deps;
let clock: number;
let listingId: string;

const run = (action: GtcAction, userId: string) =>
  runAction(deps, gtcActionSchema.parse(action), userId);
async function ok(action: GtcAction, userId: string) {
  const result = await run(action, userId);
  if (!result.ok) throw new Error(`${action.action}: ${result.message}`);
  return result.id;
}

beforeEach(async () => {
  store = new FakeStore();
  clock = Date.UTC(2026, 5, 1);
  store.now = () => new Date(clock);
  let ids = 0;
  deps = {
    store,
    fetchGameInfo: vi.fn(),
    fetchCollection: vi.fn(),
    newId: () => `id${ids++}`,
    now: () => new Date((clock += 1000)),
    logError: vi.fn(),
  };
  for (const user of [SELLER, BUYER, RIVAL, "dave"]) store.addUser(user);
  store.games.set("13", makeGame("13"));
  listingId = await ok(
    {
      action: "createListing",
      listing: { gameId: "13", condition: "good", price: PRICE, status: "open" },
    },
    SELLER,
  );
});

const threadOf = (userId: string) =>
  [...store.conversations.values()].find((c) => c.senderId === userId)!;
const offerOf = (userId: string) => conversationOffer(threadOf(userId))!;
const entriesOf = (userId: string) =>
  [...store.offerMessages.values()]
    .filter((m) => m.conversationId === threadOf(userId).$id && m.offerVersion != null)
    .sort((a, b) => a.offerVersion! - b.offerVersion!);
const kindsOf = (userId: string) => entriesOf(userId).map((m) => m.kind);
const listing = () => store.listings.get(listingId)!;
const deal = () => store.deals.get(listingId);
const snapshot = () =>
  structuredClone({
    listings: store.listings,
    deals: store.deals,
    conversations: store.conversations,
    offerMessages: store.offerMessages,
    messages: store.messages,
  });

const make = (userId = BUYER, amount = 1000) =>
  ({ user: userId, action: { action: "makeOffer", listingId, amount } }) as const;
const makes = (userId = BUYER, amount = 1000) => ok(make(userId, amount).action, userId);
/** An action on `buyer`'s thread, answering the version stored right now. */
const on = (buyer: string) => {
  const conversationId = threadOf(buyer).$id;
  const version = threadOf(buyer).offerVersion ?? 1;
  const answer = { action: "answerOffer", conversationId, version } as const;
  return {
    change: (amount = 1200): GtcAction => ({ action: "changeOffer", conversationId, amount }),
    accept: (): GtcAction => ({ ...answer, answer: "accept" }),
    reject: (): GtcAction => ({ ...answer, answer: "reject" }),
    counter: (amount = 1300): GtcAction => ({ ...answer, answer: "counter", amount }),
    withdraw: (): GtcAction => ({ action: "withdrawOffer", conversationId }),
    cancel: (): GtcAction => ({ action: "cancelDeal", conversationId }),
    complete: (): GtcAction => ({ action: "completeListing", listingId, conversationId }),
  };
};
const elsewhere = (): GtcAction => ({
  action: "completeListing",
  listingId,
  conversationId: null,
});
const reopen = (): GtcAction => ({ action: "reopenListing", listingId });
const ask = () =>
  ok({ action: "startConversation", recipientId: SELLER, listingId, text: "Hi" }, BUYER);

// ---------------------------------------------------------------- every state

/** How to get bob's thread into each state, and everything that is allowed there. */
const STATES: Record<string, { reach: () => Promise<unknown>; allowed: string[] }> = {
  "no offer": { reach: ask, allowed: ["bob make", "alice elsewhere"] },
  live: {
    reach: () => makes(),
    allowed: [
      "bob change",
      "bob withdraw",
      "alice accept",
      "alice counter",
      "alice reject",
      "alice elsewhere",
    ],
  },
  countered: {
    reach: async () => {
      await makes();
      await ok(on(BUYER).counter(), SELLER);
    },
    allowed: ["bob change", "bob accept", "bob reject", "alice withdraw", "alice elsewhere"],
  },
  rejected: {
    reach: async () => {
      await makes();
      await ok(on(BUYER).reject(), SELLER);
    },
    allowed: ["bob change", "alice elsewhere"],
  },
  withdrawn: {
    reach: async () => {
      await makes();
      await ok(on(BUYER).withdraw(), BUYER);
    },
    allowed: ["bob change", "alice elsewhere"],
  },
  expired: {
    reach: async () => {
      await makes();
      clock += OFFER_TTL_MS;
    },
    allowed: ["bob change", "alice elsewhere"],
  },
  "on hold": {
    reach: async () => {
      await makes();
      await makes(RIVAL);
      await ok(on(RIVAL).accept(), SELLER);
    },
    allowed: ["bob withdraw", "alice complete rival"],
  },
  "no offer, listing pending": {
    reach: async () => {
      await ask();
      await makes(RIVAL);
      await ok(on(RIVAL).accept(), SELLER);
    },
    allowed: ["alice complete rival"],
  },
  "rejected, listing pending": {
    reach: async () => {
      await makes();
      await ok(on(BUYER).reject(), SELLER);
      await makes(RIVAL);
      await ok(on(RIVAL).accept(), SELLER);
    },
    allowed: ["alice complete rival"],
  },
  accepted: {
    reach: async () => {
      await makes();
      await ok(on(BUYER).accept(), SELLER);
    },
    allowed: ["bob cancel", "alice cancel", "alice complete"],
  },
  cancelled: {
    reach: async () => {
      await makes();
      await ok(on(BUYER).accept(), SELLER);
      await ok(on(BUYER).cancel(), BUYER);
    },
    allowed: ["bob change", "alice elsewhere"],
  },
  closed: {
    reach: async () => {
      await makes();
      await ok(elsewhere(), SELLER);
    },
    allowed: ["alice reopen"],
  },
  traded: {
    reach: async () => {
      await makes();
      await ok(on(BUYER).accept(), SELLER);
      await ok(on(BUYER).complete(), SELLER);
    },
    allowed: ["alice reopen"],
  },
  "no offer, listing complete": {
    reach: async () => {
      await ask();
      await ok(elsewhere(), SELLER);
    },
    allowed: ["alice reopen"],
  },
  "traded, then reopened": {
    reach: async () => {
      await makes();
      await ok(on(BUYER).accept(), SELLER);
      await ok(on(BUYER).complete(), SELLER);
      await ok(reopen(), SELLER);
    },
    allowed: ["bob change", "alice elsewhere"],
  },
};
const ACTIONS: Record<string, () => GtcAction> = {
  make: () => make().action,
  change: () => on(BUYER).change(),
  accept: () => on(BUYER).accept(),
  counter: () => on(BUYER).counter(1100),
  reject: () => on(BUYER).reject(),
  withdraw: () => on(BUYER).withdraw(),
  cancel: () => on(BUYER).cancel(),
  complete: () => on(BUYER).complete(),
  "complete rival": () => on(RIVAL).complete(),
  elsewhere,
  reopen,
};

describe.each(Object.entries(STATES))("when bob's thread is: %s", (_, { reach, allowed }) => {
  const names = Object.keys(ACTIONS).flatMap((action) =>
    [SELLER, BUYER, "dave"].map((user) => `${user} ${action}`),
  );
  // Dave is a stranger; making his own offer is covered below.
  test.each(names.filter((name) => name !== "dave make"))("%s", async (name) => {
    await reach();
    const [user, ...rest] = name.split(" ") as [string, ...string[]];
    const action = rest.join(" ");
    if (action === "complete rival" && !threadOf(RIVAL)) return;
    const before = snapshot();
    const result = await run(ACTIONS[action]!(), user);
    expect(result.ok, result.ok ? "" : result.message).toBe(allowed.includes(name));
    if (!result.ok) {
      expect(result.message).not.toBe("");
      expect(result.error).not.toBe("internal");
      expect(snapshot()).toEqual(before);
    }
  });
});

// ---------------------------------------------------------------- what each action saves

describe("makeOffer", () => {
  test("a new thread is unread for the seller even within one millisecond", async () => {
    deps.now = () => new Date(clock);
    await makes();
    expect(isConversationUnread(threadOf(BUYER), SELLER)).toBe(true);
    expect(isConversationUnread(threadOf(BUYER), BUYER)).toBe(false);

    await ok({ action: "markRead", conversationId: threadOf(BUYER).$id }, SELLER);
    expect(isConversationUnread(threadOf(BUYER), SELLER)).toBe(false);
  });

  test("starts a thread with the offer in it, readable only by the two people", async () => {
    const result = await run(
      { action: "makeOffer", listingId, amount: 1200, note: " Can pick up today " },
      BUYER,
    );
    const thread = threadOf(BUYER);
    expect(result).toEqual({ ok: true, id: thread.$id, created: true });
    expect(thread).toMatchObject({
      senderId: BUYER,
      recipientId: SELLER,
      listingId,
      listingGameName: "Game 13",
      lastMessageText: "Offered $12",
      lastSenderId: BUYER,
    });
    expect(offerOf(BUYER)).toMatchObject({
      amount: 1200,
      listedPrice: PRICE,
      by: BUYER,
      state: "live",
      version: 1,
    });
    expect(entriesOf(BUYER)).toMatchObject([
      {
        $id: `${thread.$id}.1`,
        kind: "offer",
        text: "Offered $12",
        note: "Can pick up today",
        offerAmount: 1200,
        offerPreviousAmount: null,
      },
    ]);
    expect(store.readers.get(`conversations/${thread.$id}`)).toEqual([BUYER, SELLER]);
    expect(store.readers.get(`messages/${thread.$id}.1`)).toEqual([BUYER, SELLER]);
    expect(store.commits).toHaveLength(1);
    expect(listing()).toMatchObject({ status: "open" });
    expect(isConversationUnread(thread, SELLER)).toBe(true);
  });

  test("uses the thread a question already started", async () => {
    const id = await ask();
    expect(await run(make().action, BUYER)).toEqual({ ok: true, id, created: false });
    expect(store.conversations.size).toBe(1);
    expect(offerOf(BUYER).version).toBe(1);
  });

  test("a first question that lands at the same moment shares its thread", async () => {
    store.beforeCommit = ask;
    const result = await run(make().action, BUYER);
    expect(result).toMatchObject({ ok: true, created: false });
    expect(store.conversations.size).toBe(1);
    expect(store.messages).toHaveLength(1);
    expect(offerOf(BUYER)).toMatchObject({ amount: 1000, state: "live" });
  });

  test("a double tap makes one offer", async () => {
    const results = await Promise.all([run(make().action, BUYER), run(make().action, BUYER)]);
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(results.find((r) => !r.ok)).toMatchObject({ error: "conflict" });
    expect(store.conversations.size).toBe(1);
    expect(kindsOf(BUYER)).toEqual(["offer"]);
  });

  test("checks the amount", async () => {
    for (const amount of [1600, 1250]) {
      expect(await run(make(BUYER, amount).action, BUYER)).toMatchObject({
        ok: false,
        error: "invalid_request",
      });
    }
    expect(store.conversations.size).toBe(0);
    for (const amount of [null, "", "5", -100, 1.5, undefined]) {
      expect(gtcActionSchema.safeParse({ action: "makeOffer", listingId, amount }).success).toBe(
        false,
      );
    }
    expect((await run(make(BUYER, 0).action, BUYER)).ok).toBe(true);
    expect((await run(make(RIVAL, PRICE).action, RIVAL)).ok).toBe(true);
    // A full-price offer still waits for the seller.
    expect(listing().status).toBe("open");
  });

  test("not on a missing listing or your own", async () => {
    expect(
      await run({ action: "makeOffer", listingId: "nope", amount: 1000 }, BUYER),
    ).toMatchObject({ error: "not_found" });
    expect(await run(make().action, SELLER)).toMatchObject({ error: "invalid_request" });
  });

  test("a listing that is accepted at that moment leaves the new offer on hold", async () => {
    await makes(RIVAL);
    store.beforeCommit = () => ok(on(RIVAL).accept(), SELLER);
    expect((await run(make().action, BUYER)).ok).toBe(true);
    expect(kindsOf(BUYER)).toEqual(["offer", "hold"]);
  });
});

describe("changeOffer and answers", () => {
  test("a change shows both amounts and restarts the 7 days", async () => {
    await makes();
    clock += 6 * DAY;
    await ok(on(BUYER).change(1200), BUYER);
    expect(entriesOf(BUYER)[1]).toMatchObject({
      kind: "change",
      text: "Changed the offer from $10 to $12",
      offerAmount: 1200,
      offerPreviousAmount: 1000,
      offerVersion: 2,
    });
    clock += 6 * DAY;
    expect((await run(on(BUYER).accept(), SELLER)).ok).toBe(true);
    expect(deal()).toMatchObject({ amount: 1200, offerVersion: 2 });
  });

  test("the same amount is refused while live, and allowed once the offer closed", async () => {
    await makes();
    expect(await run(on(BUYER).change(1000), BUYER)).toMatchObject({ error: "invalid_request" });
    await ok(on(BUYER).reject(), SELLER);
    await ok(on(BUYER).change(1000), BUYER);
    expect(offerOf(BUYER)).toMatchObject({ state: "live", version: 3 });
    expect(entriesOf(BUYER)[2]!.text).toBe("Offered $10 again");
    expect(await run(on(BUYER).change(1600), BUYER)).toMatchObject({ error: "invalid_request" });
  });

  test("a counter is the seller's offer, and the buyer accepts that amount", async () => {
    await makes();
    expect(await run(on(BUYER).counter(1000), SELLER)).toMatchObject({ error: "invalid_request" });
    expect(await run(on(BUYER).counter(1600), SELLER)).toMatchObject({ error: "invalid_request" });
    await ok(on(BUYER).counter(1300), SELLER);
    expect(entriesOf(BUYER)[1]).toMatchObject({ offerAmount: 1300, offerPreviousAmount: 1000 });
    expect(offerOf(BUYER).by).toBe(SELLER);
    await ok(on(BUYER).accept(), BUYER);
    expect(deal()).toMatchObject({ buyerId: BUYER, amount: 1300 });
  });

  test("an accept saves the deal, readable only by the two people", async () => {
    await makes();
    await ok(on(BUYER).accept(), SELLER);
    expect(deal()).toMatchObject({
      $id: listingId,
      kind: "offer",
      sellerId: SELLER,
      buyerId: BUYER,
      conversationId: threadOf(BUYER).$id,
      offerVersion: 1,
      amount: 1000,
      completedAt: null,
    });
    expect(store.readers.get(`listingDeals/${listingId}`)).toEqual([BUYER, SELLER]);
    expect(listing().status).toBe("pending");
    expect(offerOf(BUYER)).toMatchObject({ state: "accepted", version: 2 });
    expect(entriesOf(BUYER)[1]!.text).toBe("Accepted $10");
  });

  test("an answer to an older version is refused", async () => {
    await makes();
    const stale = on(BUYER);
    await ok(on(BUYER).change(800), BUYER);
    const before = snapshot();
    for (const answer of [stale.accept(), stale.reject(), stale.counter()]) {
      expect(await run(answer, SELLER)).toMatchObject({
        error: "conflict",
        message: expect.stringContaining("This offer changed"),
      });
    }
    expect(snapshot()).toEqual(before);
    const conversationId = threadOf(BUYER).$id;
    const noVersion = { action: "answerOffer", conversationId, answer: "accept" };
    expect(gtcActionSchema.safeParse(noVersion).success).toBe(false);
  });

  test("the other actions check a version only when they get one", async () => {
    await makes();
    await ok(on(BUYER).change(), BUYER);
    const conversationId = threadOf(BUYER).$id;
    const withdraw = { action: "withdrawOffer", conversationId } as const;
    expect(await run({ ...withdraw, version: 1 }, BUYER)).toMatchObject({ error: "conflict" });
    expect((await run({ ...withdraw, version: 2 }, BUYER)).ok).toBe(true);
  });

  test("a conversation without a listing has no offers", async () => {
    await ok({ action: "startConversation", recipientId: SELLER, text: "Hi" }, BUYER);
    expect(await run(on(BUYER).change(), BUYER)).toMatchObject({ error: "not_found" });
  });

  test("decides from the messages when the copy went back to an older version", async () => {
    await makes();
    const old = { ...threadOf(BUYER) };
    await ok(on(BUYER).change(1200), BUYER);
    store.conversations.set(old.$id, old);
    expect(await run(on(BUYER).accept(), SELLER)).toMatchObject({ error: "conflict" });
    expect(deal()).toBeUndefined();
    // The refusal also repaired the copy, so the seller now sees what they are accepting.
    expect(offerOf(BUYER)).toMatchObject({ amount: 1200, version: 2 });
    await ok(on(BUYER).accept(), SELLER);
    expect(deal()!.amount).toBe(1200);
  });
});

// ---------------------------------------------------------------- other buyers

describe("other buyers' offers", () => {
  beforeEach(async () => {
    await makes(BUYER, 1100);
    await makes(RIVAL, 700);
  });

  test("go on hold, and never name the other buyer or price", async () => {
    await ok(on(BUYER).accept(), SELLER);
    expect(kindsOf(RIVAL)).toEqual(["offer", "hold"]);
    expect(offerOf(RIVAL).state).toBe("held");
    await ok(on(BUYER).cancel(), BUYER);
    await ok(elsewhere(), SELLER);
    expect(kindsOf(RIVAL)).toEqual(["offer", "hold", "release", "close"]);
    const automatic = entriesOf(RIVAL).slice(1);
    for (const entry of automatic) {
      expect(entry.senderId).toBe(SELLER);
      expect(entry.offerAmount).toBe(700);
      expect(JSON.stringify(entry)).not.toMatch(/bob|1100|\$11/);
    }
    // The seller never read this offer, so the notices name no sender and it stays unread.
    expect(threadOf(RIVAL).lastSenderId).toBeNull();
  });

  test("get a full 7 days back when the deal is cancelled", async () => {
    clock += 6 * DAY;
    await ok(on(BUYER).accept(), SELLER);
    clock += 30 * DAY;
    await ok(on(BUYER).cancel(), SELLER);
    expect(deal()).toBeUndefined();
    expect(listing().status).toBe("open");
    const left = new Date(offerOf(RIVAL).expiresAt).getTime() - clock;
    expect(left).toBeGreaterThan(OFFER_TTL_MS - 60_000);
    clock += 6 * DAY;
    expect((await run(on(RIVAL).accept(), SELLER)).ok).toBe(true);
  });

  test("that had already expired are not revived", async () => {
    clock += 6 * DAY;
    await ok(on(BUYER).change(1200), BUYER);
    clock += 2 * DAY;
    await ok(on(BUYER).accept(), SELLER);
    await ok(on(BUYER).cancel(), SELLER);
    expect(kindsOf(RIVAL)).toEqual(["offer"]);
    expect(await run(on(RIVAL).accept(), SELLER)).toMatchObject({ message: "This offer expired." });
  });

  test("close when the game is traded, and stay closed when it is reopened", async () => {
    await ok(on(BUYER).accept(), SELLER);
    await ok(on(BUYER).complete(), SELLER);
    expect(offerOf(BUYER).state).toBe("traded");
    expect(deal()!.completedAt).not.toBeNull();
    expect(kindsOf(RIVAL)).toEqual(["offer", "hold", "close"]);
    await ok(reopen(), SELLER);
    expect(deal()).toBeUndefined();
    expect(offerOf(BUYER).state).toBe("cancelled");
    expect(offerOf(RIVAL).state).toBe("closed");
    // Both can try again.
    await ok(on(BUYER).change(1000), BUYER);
    await ok(on(RIVAL).change(700), RIVAL);
  });

  test("traded elsewhere leaves a marker only the seller can read", async () => {
    await ok(elsewhere(), SELLER);
    expect(deal()).toMatchObject({ kind: "elsewhere", buyerId: null, amount: null });
    expect(store.readers.get(`listingDeals/${listingId}`)).toEqual([SELLER]);
  });

  test("are held in batches under the limit", async () => {
    for (let i = 0; i < 120; i++) await makes(`buyer${i}`, 500);
    store.commits = [];
    await ok(on(BUYER).accept(), SELLER);
    expect(Math.max(...store.commits.map((writes) => writes.length))).toBeLessThanOrEqual(100);
    expect(store.commits).toHaveLength(4);
    expect(offerOf("buyer119").state).toBe("held");
  });

  test("one busy thread doesn't stop the rest", async () => {
    await makes("dave", 500);
    let accepted = false;
    store.refuseCommit = (writes) => {
      const holds = writes.some((w) => "create" in w && w.id === `${threadOf(RIVAL).$id}.2`);
      if (!accepted) accepted = !holds;
      return holds;
    };
    expect((await run(on(BUYER).accept(), SELLER)).ok).toBe(true);
    expect(offerOf("dave").state).toBe("held");
    expect(kindsOf(RIVAL)).toEqual(["offer"]);
    // The next action on the listing finishes the job.
    store.refuseCommit = () => false;
    await run(on("dave").withdraw(), "dave");
    expect(offerOf(RIVAL).state).toBe("held");
  });
});

// ---------------------------------------------------------------- races

const creates = (writes: Write[], kind: MessageKind) =>
  writes.some((w) => "create" in w && w.create === "messages" && w.data.kind === kind);
const refused = (result: GtcActionResult, message: string) =>
  expect(result).toMatchObject({
    ok: false,
    error: "conflict",
    message: expect.stringContaining(message),
  });

describe("races", () => {
  beforeEach(() => makes());

  /** Runs `first` while `second` is between reading and saving; `second` must change nothing. */
  async function lose(second: [GtcAction, string], first: () => Promise<unknown>, message: string) {
    let after: unknown;
    store.beforeCommit = async () => {
      await first();
      after = snapshot();
    };
    refused(await run(...second), message);
    expect(after).toBeDefined();
    expect(snapshot()).toEqual(after);
  }

  test("two accepts: the first one wins", async () => {
    await makes(RIVAL, 700);
    const second = on(BUYER).accept();
    await lose([second, SELLER], () => ok(on(RIVAL).accept(), SELLER), "another offer");
    expect(deal()!.buyerId).toBe(RIVAL);
    expect(offerOf(BUYER).state).toBe("held");
  });

  test("two accepts sent together", async () => {
    await makes(RIVAL, 700);
    const results = await Promise.all([
      run(on(BUYER).accept(), SELLER),
      run(on(RIVAL).accept(), SELLER),
    ]);
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect([offerOf(BUYER).state, offerOf(RIVAL).state].sort()).toEqual(["accepted", "held"]);
  });

  test("accept against change, both ways", async () => {
    const accept = on(BUYER).accept();
    await lose([accept, SELLER], () => ok(on(BUYER).change(500), BUYER), "This offer changed");
    expect(deal()).toBeUndefined();
    expect(listing().status).toBe("open");
    await lose(
      [on(BUYER).change(600), BUYER],
      () => ok(on(BUYER).accept(), SELLER),
      "already accepted",
    );
    expect(deal()!.amount).toBe(500);
  });

  test("accept against withdraw, both ways", async () => {
    const accept = on(BUYER).accept();
    await lose([accept, SELLER], () => ok(on(BUYER).withdraw(), BUYER), "This offer changed");
    expect(deal()).toBeUndefined();
    await ok(on(BUYER).change(1000), BUYER);
    await lose(
      [on(BUYER).withdraw(), BUYER],
      () => ok(on(BUYER).accept(), SELLER),
      "already accepted",
    );
  });

  test("accept against traded elsewhere, both ways", async () => {
    const accept = on(BUYER).accept();
    await lose([accept, SELLER], () => ok(elsewhere(), SELLER), "already traded");
    expect(deal()!.kind).toBe("elsewhere");
    await ok(reopen(), SELLER);
    await ok(on(BUYER).change(1000), BUYER);
    await lose([elsewhere(), SELLER], () => ok(on(BUYER).accept(), SELLER), "just accepted");
    expect(deal()!.kind).toBe("offer");
    expect(listing().status).toBe("pending");
  });

  test("delete wins over accept", async () => {
    store.beforeCommit = () => ok({ action: "deleteListing", listingId }, SELLER);
    expect(await run(on(BUYER).accept(), SELLER)).toMatchObject({ error: "not_found" });
    expect(store.listings.has(listingId)).toBe(false);
    expect(deal()!.kind).toBe("deleted");
    expect(kindsOf(BUYER)).toEqual(["offer", "close"]);
  });

  test("accept wins over delete", async () => {
    await lose(
      [{ action: "deleteListing", listingId }, SELLER],
      () => ok(on(BUYER).accept(), SELLER),
      "just accepted",
    );
    expect(deal()!.kind).toBe("offer");
  });

  test("a delete that stopped halfway blocks accepts and can be run again", async () => {
    const remove = store.deleteListing.bind(store);
    store.deleteListing = () => Promise.reject(new Error("down"));
    store.refuseCommit = (writes) => creates(writes, "close");
    refused(await run({ action: "deleteListing", listingId }, SELLER), "Try again");
    refused(await run(on(BUYER).accept(), SELLER), "deleting this listing");
    store.refuseCommit = () => false;
    await expect(run({ action: "deleteListing", listingId }, SELLER)).rejects.toThrow("down");
    store.deleteListing = remove;
    expect((await run({ action: "deleteListing", listingId }, SELLER)).ok).toBe(true);
  });

  test("cancel against complete, both ways", async () => {
    await ok(on(BUYER).accept(), SELLER);
    await lose(
      [on(BUYER).complete(), SELLER],
      () => ok(on(BUYER).cancel(), BUYER),
      "deal was cancelled",
    );
    expect(listing().status).toBe("open");
    await ok(on(BUYER).change(1000), BUYER);
    await ok(on(BUYER).accept(), SELLER);
    await lose(
      [on(BUYER).cancel(), BUYER],
      () => ok(on(BUYER).complete(), SELLER),
      "already traded",
    );
    expect(offerOf(BUYER).state).toBe("traded");
    expect(listing().status).toBe("complete");
  });

  test.each(["accept", "reject", "counter"] as const)("a double tap on %s", async (name) => {
    const action = on(BUYER)[name]();
    const results = await Promise.all([run(action, SELLER), run(action, SELLER)]);
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(results.find((r) => !r.ok)).toMatchObject({ error: "conflict" });
    expect(entriesOf(BUYER)).toHaveLength(2);
  });

  test("a double tap on cancel, complete and reopen", async () => {
    await ok(on(BUYER).accept(), SELLER);
    const twice = async (action: GtcAction) => {
      const results = await Promise.all([run(action, SELLER), run(action, SELLER)]);
      expect(results.filter((r) => r.ok)).toHaveLength(1);
    };
    await twice(on(BUYER).cancel());
    await twice(elsewhere());
    await twice(reopen());
    expect(listing().status).toBe("open");
    expect(deal()).toBeUndefined();
  });
});

// ---------------------------------------------------------------- failed commits and crashes

describe("failed commits", () => {
  test("a commit refused with a 500 is retried when the offer is unchanged", async () => {
    await makes();
    let failures = 1;
    store.refuseCommit = () => failures-- > 0;
    expect((await run(on(BUYER).accept(), SELLER)).ok).toBe(true);
    expect(kindsOf(BUYER)).toEqual(["offer", "accept"]);
    expect(deal()!.kind).toBe("offer");
  });

  test("a 500 because someone else won is explained", async () => {
    await makes();
    const change = on(BUYER).change(500);
    let failed = false;
    store.refuseCommit = (writes) => creates(writes, "accept") && !failed && (failed = true);
    store.beforeCommit = () => ok(change, BUYER);
    refused(await run(on(BUYER).accept(), SELLER), "This offer changed");
    expect(failed).toBe(true);
    expect(deal()).toBeUndefined();
  });

  test("gives up when nothing can be saved, and leaves nothing behind", async () => {
    await makes();
    const before = snapshot();
    store.refuseCommit = () => true;
    refused(await run(on(BUYER).accept(), SELLER), "Try again");
    expect(snapshot()).toEqual(before);
    expect(deps.logError).toHaveBeenCalled();
  });

  test("an unexpected error is not hidden as a conflict", async () => {
    await makes();
    store.commit = () => Promise.reject(new Error("bad request"));
    await expect(run(on(BUYER).accept(), SELLER)).rejects.toThrow("bad request");
  });

  test("a crash before the holds: they read as held, and still get their 7 days back", async () => {
    await makes(BUYER, 1100);
    await makes(RIVAL, 700);
    store.refuseCommit = (writes) => creates(writes, "hold");
    clock += 6 * DAY;
    expect((await run(on(BUYER).accept(), SELLER)).ok).toBe(true);
    expect(kindsOf(RIVAL)).toEqual(["offer"]);
    refused(await run(on(RIVAL).accept(), SELLER), "on hold");
    store.refuseCommit = () => false;
    clock += 5 * DAY;
    await ok(on(BUYER).cancel(), BUYER);
    expect(kindsOf(RIVAL)).toEqual(["offer", "hold", "release"]);
    expect((await run(on(RIVAL).accept(), SELLER)).ok).toBe(true);
  });

  test("a crash before the releases: the offer is live, and the next action records it", async () => {
    await makes(BUYER, 1100);
    await makes(RIVAL, 700);
    await ok(on(BUYER).accept(), SELLER);
    store.refuseCommit = (writes) => creates(writes, "release");
    await ok(on(BUYER).cancel(), BUYER);
    expect(offerOf(RIVAL).state).toBe("held");
    store.refuseCommit = () => false;
    await ok(on(BUYER).change(1000), BUYER);
    expect(kindsOf(RIVAL)).toEqual(["offer", "hold", "release"]);
  });

  test("a crash before the closes: reopening doesn't bring those offers back", async () => {
    await makes(BUYER, 1100);
    store.refuseCommit = (writes) => creates(writes, "close");
    await ok(elsewhere(), SELLER);
    expect(kindsOf(BUYER)).toEqual(["offer"]);
    refused(await run(reopen(), SELLER), "Try again");
    expect(listing().status).toBe("complete");
    store.refuseCommit = () => false;
    await ok(reopen(), SELLER);
    expect(offerOf(BUYER).state).toBe("closed");
  });

  test("a failure while settling doesn't undo the action", async () => {
    await makes();
    store.listListingConversations = () => Promise.reject(new Error("down"));
    expect((await run(on(BUYER).accept(), SELLER)).ok).toBe(true);
    expect(deal()!.kind).toBe("offer");
  });
});

test("a listing set to Pending by hand has no deal, and the seller can still complete it", async () => {
  await makes();
  await store.updateListing(listingId, { status: "pending" });
  refused(await run(on(BUYER).accept(), SELLER), "on hold");
  expect(kindsOf(BUYER)).toEqual(["offer"]);
  await ok(elsewhere(), SELLER);
  await ok(reopen(), SELLER);
  expect(listing().status).toBe("open");
});

describe("existing actions can't get around offers", () => {
  const edit = (changes: Record<string, unknown>) =>
    run({ action: "updateListing", listingId, listing: changes } as GtcAction, SELLER);
  const remove = () => run({ action: "deleteListing", listingId }, SELLER);
  const say = (userId: string) =>
    run({ action: "startConversation", recipientId: SELLER, listingId, text: "Hi" }, userId);
  const priceEntries = () =>
    [...store.offerMessages.values()].filter((message) => message.kind === "price");

  test("updateListing refuses a status", () => {
    expect(() => edit({ status: "pending" })).toThrow("Status is changed");
  });

  test("the game can't change once there has been an offer, even a withdrawn one", async () => {
    store.games.set("14", makeGame("14"));
    await ask();
    expect((await edit({ gameId: "14" })).ok).toBe(true);
    await makes();
    await ok(on(BUYER).withdraw(), BUYER);
    refused(await edit({ gameId: "13" }), "had an offer");
    expect(listing().gameId).toBe("14");
  });

  test("price and condition are frozen while Pending; other fields aren't", async () => {
    await makes();
    await ok(on(BUYER).accept(), SELLER);
    refused(await edit({ price: 900 }), "pending");
    refused(await edit({ condition: "fair" }), "pending");
    expect((await edit({ price: PRICE, condition: "good", description: "Sleeved" })).ok).toBe(true);
    expect(listing()).toMatchObject({ price: PRICE, condition: "good", description: "Sleeved" });
  });

  test("a price change records both prices on running offers only", async () => {
    await makes(BUYER, 1100);
    await makes(RIVAL, 700);
    await ok(on(RIVAL).withdraw(), RIVAL);
    expect((await edit({ price: 1200 })).ok).toBe(true);
    expect(priceEntries()).toMatchObject([
      { conversationId: threadOf(BUYER).$id, offerPreviousAmount: PRICE, offerAmount: 1200 },
    ]);
    expect(offerOf(BUYER)).toMatchObject({ amount: 1100, state: "live", version: 1 });
    expect(threadOf(BUYER).lastMessageText).toBe("Changed the price from $15 to $12");
    expect((await run(on(BUYER).accept(), SELLER)).ok).toBe(true);
  });

  test("a traded listing takes no new threads, and old ones stay open", async () => {
    await ask();
    await ok(elsewhere(), SELLER);
    refused(await say(RIVAL), "already traded");
    expect((await say(BUYER)).ok).toBe(true);
  });

  test("delete is refused while Pending", async () => {
    await makes();
    await ok(on(BUYER).accept(), SELLER);
    refused(await remove(), "Cancel the accepted deal");
    expect(listing().status).toBe("pending");
    expect(deal()!.kind).toBe("offer");
  });

  test("delete closes running offers and keeps the threads", async () => {
    await makes(BUYER, 1100);
    await makes(RIVAL, 700);
    await ok(on(RIVAL).reject(), SELLER);
    expect((await remove()).ok).toBe(true);
    expect(offerOf(BUYER).state).toBe("closed");
    expect(offerOf(RIVAL).state).toBe("rejected");
    expect([...store.conversations.values()].map((c) => c.listingId)).toEqual([null, null]);
  });

  test("delete that can't close a thread keeps the listing, and can be run again", async () => {
    await makes();
    store.refuseCommit = (writes) => creates(writes, "close");
    refused(await remove(), "Try again");
    expect(listing()).toBeTruthy();
    refused(await run(on(BUYER).change(1200), BUYER), "deleting");
    refused(await say(RIVAL), "deleting");
    store.refuseCommit = () => false;
    expect((await remove()).ok).toBe(true);
    expect(offerOf(BUYER).state).toBe("closed");
  });

  test("a message and its preview are saved together or not at all", async () => {
    store.refuseCommit = () => true;
    refused(await say(BUYER), "Try again");
    expect(store.conversations.size).toBe(0);
    expect(store.messages).toHaveLength(0);
    store.refuseCommit = () => false;
    await say(BUYER);
    const conversationId = threadOf(BUYER).$id;
    store.refuseCommit = () => true;
    refused(await run({ action: "sendMessage", conversationId, text: "Lost" }, BUYER), "Try again");
    expect(threadOf(BUYER).lastMessageText).toBe("Hi");
    expect(store.messages).toHaveLength(1);
  });
});

describe("notices written for the seller", () => {
  const unread = (userId: string) => isConversationUnread(threadOf(RIVAL), userId);

  test("don't hide what the seller hasn't read", async () => {
    await makes(BUYER, 1100);
    await makes(RIVAL, 700);
    await ok(on(BUYER).accept(), SELLER);
    expect(kindsOf(RIVAL)).toEqual(["offer", "hold"]);
    expect(unread(SELLER)).toBe(true);
    expect(unread(RIVAL)).toBe(true);
  });

  test("don't count as news to a seller who was up to date", async () => {
    await makes(BUYER, 1100);
    await makes(RIVAL, 700);
    await ok({ action: "markRead", conversationId: threadOf(RIVAL).$id }, SELLER);
    await ok(on(BUYER).accept(), SELLER);
    expect(unread(SELLER)).toBe(false);
    expect(unread(RIVAL)).toBe(true);
  });
});
