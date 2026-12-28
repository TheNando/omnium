import { useImportBggTrades, useShops } from "@omnium/query";
import type { BggTradeItem } from "@omnium/schemas";
import type { RefObject } from "preact";
import { useEffect, useId, useLayoutEffect, useRef, useState } from "preact/hooks";
import { Button, Dialog, LinkButton, cx, hintClass } from "../../components/ui";
import { ShopField } from "../listings/ListingFields";
import { FillIn } from "./FillIn";
import { ImportProgress, ImportResults, type Failed, type Listed } from "./ImportResults";
import { CHECKBOX, ListedRow, TradeRow } from "./TradeRow";
import {
  countGames,
  isReady,
  missingText,
  needsCondition,
  newRow,
  toEntry,
  type Entry,
  type Row,
} from "./rows";

/** Pixels to leave for the space under the sticky bar, and a little above it. */
const BAR_GAP = 32;

type Props = {
  trades: BggTradeItem[];
  profileHref: string;
  /** Whether they pressed something to get here, so focus has to follow. */
  acted: RefObject<boolean>;
};

/** Checklist that turns the chosen games into listings, then shows how that went. */
export function ImportForm({ trades, profileHref, acted }: Props) {
  const id = useId();
  const { data: shops = [] } = useShops();
  const importTrades = useImportBggTrades();

  /** Only what was changed, so it survives the list loading again. */
  const [rows, setRows] = useState<Record<string, Row>>({});
  const [shopId, setShopId] = useState("");
  /** They pressed the button, so what's missing is now an error. */
  const [tried, setTried] = useState(false);
  const [filling, setFilling] = useState(false);
  const [announced, setAnnounced] = useState("");

  /** The games being listed right now. */
  const [running, setRunning] = useState<Entry[] | null>(null);
  /** Everything listed since the page opened. Known before the list loads again. */
  const [listed, setListed] = useState<Listed[]>([]);
  /** Null while the checklist is up. `since` leaves out what earlier results already showed. */
  const [results, setResults] = useState<{ failed: Failed[]; since: number } | null>(null);

  /** The field they were sent to. A new object each time, so pressing the button again counts. */
  const [gap, setGap] = useState<{ field: HTMLElement; rowId: string } | null>(null);
  const barRef = useRef<HTMLDivElement>(null);
  // After the errors are there. The bar would cover them near the bottom of the window.
  useLayoutEffect(() => {
    if (!gap || !barRef.current) return;
    const errors = document.getElementById(`${gap.rowId}-errors`);
    if (errors) {
      errors.style.scrollMarginBottom = `${barRef.current.offsetHeight + BAR_GAP}px`;
      errors.scrollIntoView({ block: "nearest" });
    }
    gap.field.scrollIntoView({ block: "nearest" });
  }, [gap]);

  const groupRef = useRef<HTMLDivElement>(null);
  const fillRef = useRef<HTMLButtonElement>(null);
  const showsList = !running && !results;
  useEffect(() => {
    // Scrolling to a list this tall would hide the start of it.
    if (showsList && acted.current) groupRef.current?.focus({ preventScroll: true });
  }, [showsList, acted]);

  const rowFor = (trade: BggTradeItem) => rows[trade.gameId] ?? newRow(trade);
  const listingIdOf = (trade: BggTradeItem) =>
    listed.find(({ entry }) => entry.trade.gameId === trade.gameId)?.listingId ??
    trade.listingId ??
    null;
  const isListed = (trade: BggTradeItem) => trade.alreadyListed || listingIdOf(trade) !== null;
  const change = (targets: BggTradeItem[], patch: Partial<Row>) =>
    setRows((current) => ({
      ...current,
      ...Object.fromEntries(
        targets.map((trade) => [
          trade.gameId,
          { ...(current[trade.gameId] ?? newRow(trade)), ...patch },
        ]),
      ),
    }));

  const open = trades.filter((trade) => !isListed(trade));
  const selected = open.filter((trade) => rowFor(trade).selected);
  const notReady = selected.filter((trade) => !isReady(rowFor(trade)));

  const list = async (entries: Entry[], since: number) => {
    acted.current = true;
    setResults(null);
    setRunning(entries);
    const outcomes = await importTrades.mutateAsync(entries.map((entry) => entry.item));
    const made: Listed[] = [];
    const failed: Failed[] = [];
    outcomes.forEach((outcome, index) => {
      const entry = entries[index]!;
      if (outcome.ok) made.push({ entry, listingId: outcome.listingId });
      else failed.push({ entry, message: outcome.message });
    });
    setListed((current) => [...current, ...made]);
    // Trying one game again leaves the others that failed as they were.
    const untouched = (results?.failed ?? []).filter(({ entry }) => !entries.includes(entry));
    setResults({ failed: [...untouched, ...failed], since });
    setRunning(null);
  };

  const submit = (event: Event) => {
    event.preventDefault();
    if (selected.length === 0) return;
    setTried(true);
    const first = notReady[0];
    if (first) {
      const rowId = `${id}-${first.gameId}`;
      const field = document.getElementById(
        `${rowId}-${needsCondition(rowFor(first)) ? "condition" : "price"}`,
      );
      if (!field) return;
      field.focus({ preventScroll: true });
      setGap({ field, rowId });
      return;
    }
    setTried(false);
    void list(
      selected.map((trade) => toEntry(trade, rowFor(trade), shopId)),
      listed.length,
    );
  };

  const fill = (patch: Partial<Row>) => {
    if (Object.keys(patch).length > 0) {
      change(selected, patch);
      setAnnounced(`Filled in ${countGames(selected.length)}.`);
    }
    setFilling(false);
  };
  // The dialog has to be gone before anything behind it can take focus.
  const wasFilling = useRef(false);
  useEffect(() => {
    if (wasFilling.current && !filling) fillRef.current?.focus();
    wasFilling.current = filling;
  }, [filling]);

  if (running) return <ImportProgress entries={running} outcomes={importTrades.outcomes} />;
  if (results) {
    // The answer can get lost after a game was listed. The list, loaded again since, knows.
    const found = results.failed.flatMap(({ entry }) => {
      const now = trades.find((trade) => trade.gameId === entry.trade.gameId);
      const listingId = now ? listingIdOf(now) : null;
      return listingId ? [{ entry, listingId }] : [];
    });
    const failed = results.failed.filter(
      ({ entry }) => !found.some((other) => other.entry === entry),
    );
    return (
      <ImportResults
        listed={[...listed.slice(results.since), ...found]}
        failed={failed}
        profileHref={profileHref}
        onRetry={(entries) => void list(entries, results.since)}
        onBack={open.length > 0 ? () => setResults(null) : null}
      />
    );
  }

  let status = "Ready to go.";
  let advice = "They go on Browse right away.";
  if (selected.length === 0) {
    status = "Select the games you want to list.";
    advice = "";
  } else if (notReady.length > 0) {
    status =
      notReady.length === 1
        ? `${notReady[0]!.name} needs ${missingText(rowFor(notReady[0]!))}.`
        : `${countGames(notReady.length)} still need a condition or price.`;
    advice = "Fill it in, or clear its checkbox to leave it out.";
  }

  return (
    <div
      ref={groupRef}
      role="group"
      aria-label="Your For Trade games"
      tabIndex={-1}
      class="outline-none"
    >
      <p class="mt-0 mb-5 leading-normal">
        Give each game a condition and price, then list them together.
      </p>
      <form class="flex flex-col gap-4 lg:gap-6" noValidate onSubmit={submit}>
        <section class="flex flex-wrap gap-4 lg:rounded-2xl lg:border-2 lg:border-ink lg:bg-surface lg:p-5 lg:shadow-hard">
          <div class="flex-[1_1_440px] max-lg:hidden">
            <h2 class="font-display mt-0 mb-3.5 text-xl font-extrabold">
              Fill in the selected games together
            </h2>
            <FillIn onFill={fill} disabled={selected.length === 0} />
          </div>
          <div class="min-w-0 flex-[1_1_280px] lg:pt-[42px]">
            <ShopField
              label="Pickup shop for all of them"
              shops={shops}
              value={shopId}
              onValue={setShopId}
            />
          </div>
        </section>
        <p role="status" class="sr-only">
          {announced}
        </p>

        <section
          aria-label="Games"
          class="overflow-hidden rounded-2xl border-2 border-ink bg-surface shadow-hard"
        >
          <div class="flex flex-wrap items-center gap-x-4 border-b-2 border-ink bg-paper px-4 py-2.5 lg:px-5">
            <label class="inline-flex min-h-11 cursor-pointer items-center gap-3 text-[15px] font-bold lg:gap-4">
              <input
                type="checkbox"
                class={CHECKBOX}
                checked={open.length > 0 && selected.length === open.length}
                disabled={open.length === 0}
                onChange={(event) => change(open, { selected: event.currentTarget.checked })}
              />
              Select all
            </label>
            <span class="ml-auto text-[15px] font-semibold text-ink-muted">
              {selected.length} of {open.length} selected
            </span>
            <LinkButton
              buttonRef={fillRef}
              class="lg:hidden"
              disabled={selected.length === 0}
              onClick={() => setFilling(true)}
            >
              Fill in together
            </LinkButton>
          </div>
          <ul class="m-0 list-none divide-y-2 divide-line p-0">
            {trades.map((trade) =>
              isListed(trade) ? (
                <ListedRow key={trade.gameId} trade={trade} listingId={listingIdOf(trade)} />
              ) : (
                <TradeRow
                  key={trade.gameId}
                  id={`${id}-${trade.gameId}`}
                  trade={trade}
                  row={rowFor(trade)}
                  tried={tried}
                  onChange={(patch) => change([trade], patch)}
                />
              ),
            )}
          </ul>
        </section>
        <p class={cx(hintClass, "m-0")}>
          Descriptions start as your BoardGameGeek trade comments. You can add photos to each
          listing afterwards.
        </p>

        <div
          ref={barRef}
          class="sticky bottom-3 z-10 flex flex-wrap items-center justify-between gap-x-5 gap-y-3 rounded-2xl border-2 border-ink bg-sun px-4 py-3.5 shadow-hard sm:bottom-4 sm:px-5"
        >
          <p aria-live="polite" class="m-0 min-w-0 leading-snug font-bold break-words">
            {status}
            {advice ? <span class="block text-sm font-medium">{advice}</span> : null}
          </p>
          <Button
            type="submit"
            size="lg"
            shadow="flame"
            class="max-sm:w-full"
            disabled={selected.length === 0}
          >
            {selected.length > 0 ? `List ${countGames(selected.length)}` : "List games"}
          </Button>
        </div>
      </form>

      {filling ? (
        <Dialog title={`Fill in ${countGames(selected.length)}`} onClose={() => setFilling(false)}>
          <FillIn onFill={fill} disabled={false} onCancel={() => setFilling(false)} />
        </Dialog>
      ) : null}
    </div>
  );
}
