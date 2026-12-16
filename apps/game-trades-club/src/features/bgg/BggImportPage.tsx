import {
  useBggAccount,
  useBggTrades,
  useImportBggTrades,
  useMe,
  type BggImportItem,
} from "@omnium/query";
import {
  CONDITION_OPTIONS,
  MAX_LISTING_DESCRIPTION_LENGTH,
  type BggTradeItem,
  type ListingCondition,
} from "@omnium/schemas";
import type { ComponentChildren } from "preact";
import { useEffect, useState } from "preact/hooks";
import { dollarsToCents, errorMessage } from "../../lib/format";
import { signInHref } from "../../lib/signIn";

const IMPORT_PATH = "/import/bgg";

type Row = {
  selected: boolean;
  condition: ListingCondition;
  price: string;
  description: string;
  imported: boolean;
  error: string;
};

const newRow = (trade: BggTradeItem): Row => ({
  selected: !trade.alreadyListed,
  condition: "good",
  price: "",
  description: (trade.comment ?? "").slice(0, MAX_LISTING_DESCRIPTION_LENGTH),
  imported: false,
  error: "",
});

/** Review screen that turns the games marked For Trade on BoardGameGeek into listings. */
export function BggImportPage() {
  const { data: me, isPending: loadingMe } = useMe();
  const accountQuery = useBggAccount();
  const account = accountQuery.data ?? null;
  const tradesQuery = useBggTrades({ enabled: !!account });

  return (
    <div class="min-h-screen bg-base-100 text-base-content">
      <section class="relative overflow-hidden border-b border-base-300 bg-base-200 bg-paper">
        <div class="absolute inset-0 bg-dotgrid opacity-[0.25] pointer-events-none" />
        <div class="relative z-10 max-w-5xl mx-auto px-4 md:px-8 pt-14 pb-10">
          <p class="text-xs uppercase tracking-[0.22em] text-primary/80 font-semibold">
            BoardGameGeek import
          </p>
          <h1 class="font-display text-4xl md:text-5xl font-medium mt-2 leading-tight">
            Import For Trade games
          </h1>
          <p class="mt-3 text-base-content/70 max-w-2xl">
            Pick the games from your BoardGameGeek collection to list here, then set each one's
            condition and price. Games you already have an open or pending listing for are skipped.
          </p>
        </div>
      </section>

      <section class="max-w-5xl mx-auto px-4 md:px-8 py-10">
        {loadingMe || (me && accountQuery.isPending) ? (
          <Notice>Checking your account...</Notice>
        ) : !me ? (
          <Notice>
            <span>Sign in to import your games.</span>
            <a href={signInHref(IMPORT_PATH)} class="btn btn-primary btn-sm rounded-xl">
              Sign in
            </a>
          </Notice>
        ) : accountQuery.isError ? (
          <Notice error>Unable to load your BoardGameGeek link right now.</Notice>
        ) : !account ? (
          <Notice>
            <span>Link your BoardGameGeek username on your profile first.</span>
            <a href={`/users/${me.id}`} class="btn btn-primary btn-sm rounded-xl">
              Go to profile
            </a>
          </Notice>
        ) : tradesQuery.isPending ? (
          <Notice>Loading your For Trade games from BoardGameGeek...</Notice>
        ) : tradesQuery.isError ? (
          <Notice error>
            <span>{errorMessage(tradesQuery.error, "Unable to load your collection.")}</span>
            <button
              type="button"
              class="btn btn-sm rounded-xl"
              onClick={() => void tradesQuery.refetch()}
            >
              Try again
            </button>
          </Notice>
        ) : tradesQuery.data.length === 0 ? (
          <Notice>
            <span>No games in {account.username}'s collection are marked For Trade.</span>
            <a href={`/users/${me.id}`} class="btn btn-ghost btn-sm rounded-xl">
              Back to profile
            </a>
          </Notice>
        ) : (
          <ImportForm trades={tradesQuery.data} profileHref={`/users/${me.id}`} />
        )}
      </section>
    </div>
  );
}

function Notice({ children, error = false }: { children: ComponentChildren; error?: boolean }) {
  return (
    <div
      class={`rounded-2xl border p-6 flex flex-wrap items-center justify-between gap-4 ${
        error ? "border-error/30 bg-error/10 text-error" : "border-base-300 bg-base-200/60"
      }`}
    >
      {children}
    </div>
  );
}

type ImportFormProps = { trades: BggTradeItem[]; profileHref: string };

function ImportForm({ trades, profileHref }: ImportFormProps) {
  const importTrades = useImportBggTrades();
  const [rows, setRows] = useState<Record<string, Row>>({});
  const [bulkCondition, setBulkCondition] = useState<ListingCondition>("good");
  const [bulkPrice, setBulkPrice] = useState("");
  const [summary, setSummary] = useState("");

  // Keep what the member typed when the list refetches (for example after an import).
  useEffect(() => {
    setRows((current) =>
      Object.fromEntries(
        trades.map((trade) => [trade.gameId, current[trade.gameId] ?? newRow(trade)]),
      ),
    );
  }, [trades]);

  const rowFor = (trade: BggTradeItem) => rows[trade.gameId] ?? newRow(trade);
  const update = (gameId: string, patch: Partial<Row>) =>
    setRows((current) => ({ ...current, [gameId]: { ...current[gameId]!, ...patch } }));

  const selectable = trades.filter((trade) => !trade.alreadyListed && !rowFor(trade).imported);
  const selected = selectable.filter((trade) => rowFor(trade).selected);
  const missingPrice = selected.filter((trade) => dollarsToCents(rowFor(trade).price) === null);
  const running = importTrades.isPending;

  const applyToSelected = () => {
    setRows((current) => {
      const next = { ...current };
      for (const trade of selected) {
        next[trade.gameId] = {
          ...next[trade.gameId]!,
          condition: bulkCondition,
          ...(bulkPrice.trim() ? { price: bulkPrice.trim() } : {}),
        };
      }
      return next;
    });
  };

  const setAllSelected = (value: boolean) => {
    setRows((current) => {
      const next = { ...current };
      for (const trade of selectable)
        next[trade.gameId] = { ...next[trade.gameId]!, selected: value };
      return next;
    });
  };

  const submit = async (event: Event) => {
    event.preventDefault();
    if (selected.length === 0 || missingPrice.length > 0) return;
    setSummary("");
    const items: BggImportItem[] = selected.map((trade) => {
      const row = rowFor(trade);
      return {
        gameId: trade.gameId,
        condition: row.condition,
        price: dollarsToCents(row.price)!,
        status: "open",
        description: row.description.trim(),
        preferredShopId: null,
      };
    });
    const outcomes = await importTrades.mutateAsync(items);
    setRows((current) => {
      const next = { ...current };
      for (const outcome of outcomes) {
        next[outcome.gameId] = outcome.ok
          ? { ...next[outcome.gameId]!, imported: true, selected: false, error: "" }
          : { ...next[outcome.gameId]!, error: outcome.message };
      }
      return next;
    });
    const imported = outcomes.filter((outcome) => outcome.ok).length;
    const failed = outcomes.length - imported;
    setSummary(
      `Imported ${imported} ${imported === 1 ? "game" : "games"}.` +
        (failed ? ` ${failed} failed; fix or retry them below.` : ""),
    );
  };

  return (
    <form class="flex flex-col gap-6" onSubmit={submit}>
      <div class="rounded-2xl border border-base-300 bg-base-200/60 p-4 flex flex-wrap items-end gap-3">
        <div class="flex flex-col gap-1.5">
          <label class="text-xs font-medium" for="bulk-condition">
            Condition for selected
          </label>
          <select
            id="bulk-condition"
            class="select select-bordered select-sm rounded-xl"
            value={bulkCondition}
            onInput={(event) =>
              setBulkCondition((event.currentTarget as HTMLSelectElement).value as ListingCondition)
            }
          >
            {CONDITION_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </div>
        <div class="flex flex-col gap-1.5">
          <label class="text-xs font-medium" for="bulk-price">
            Price for selected ($)
          </label>
          <input
            id="bulk-price"
            class="input input-bordered input-sm rounded-xl w-28"
            type="number"
            inputMode="numeric"
            min="0"
            step="1"
            placeholder="25"
            value={bulkPrice}
            onInput={(event) => setBulkPrice((event.currentTarget as HTMLInputElement).value)}
          />
        </div>
        <button
          type="button"
          class="btn btn-sm rounded-xl"
          disabled={selected.length === 0 || running}
          onClick={applyToSelected}
        >
          Apply to selected
        </button>
        <div class="ml-auto flex gap-2">
          <button
            type="button"
            class="btn btn-ghost btn-sm rounded-xl"
            disabled={running}
            onClick={() => setAllSelected(true)}
          >
            Select all
          </button>
          <button
            type="button"
            class="btn btn-ghost btn-sm rounded-xl"
            disabled={running}
            onClick={() => setAllSelected(false)}
          >
            Select none
          </button>
        </div>
      </div>

      <ul class="flex flex-col gap-3">
        {trades.map((trade) => (
          <TradeRow
            key={trade.gameId}
            trade={trade}
            row={rowFor(trade)}
            disabled={running}
            onChange={(patch) => update(trade.gameId, patch)}
          />
        ))}
      </ul>

      <div class="sticky bottom-0 rounded-2xl border border-base-300 bg-base-100/95 backdrop-blur p-4 flex flex-wrap items-center justify-between gap-3 shadow-sm">
        <p class="text-sm text-base-content/70" aria-live="polite">
          {running
            ? `Importing ${Math.min(importTrades.progress.done + 1, importTrades.progress.total)} of ${importTrades.progress.total}...`
            : summary ||
              (missingPrice.length > 0
                ? `Enter a price for ${missingPrice.length} selected ${missingPrice.length === 1 ? "game" : "games"}.`
                : `${selected.length} of ${selectable.length} selected.`)}
        </p>
        <div class="flex gap-2">
          <a href={profileHref} class="btn btn-ghost rounded-xl">
            Back to profile
          </a>
          <button
            type="submit"
            class="btn btn-primary rounded-xl"
            disabled={running || selected.length === 0 || missingPrice.length > 0}
          >
            {running
              ? "Importing..."
              : `Import ${selected.length || ""} ${selected.length === 1 ? "game" : "games"}`}
          </button>
        </div>
      </div>
    </form>
  );
}

type TradeRowProps = {
  trade: BggTradeItem;
  row: Row;
  disabled: boolean;
  onChange: (patch: Partial<Row>) => void;
};

function TradeRow({ trade, row, disabled, onChange }: TradeRowProps) {
  const locked = trade.alreadyListed || row.imported;
  const inputsDisabled = disabled || locked || !row.selected;
  const id = `trade-${trade.gameId}`;
  const label = `${trade.name}${trade.year ? ` (${trade.year})` : ""}`;
  return (
    <li
      class={`rounded-2xl border p-4 flex flex-col md:flex-row gap-4 ${
        locked ? "border-base-300 bg-base-200/40 opacity-70" : "border-base-300 bg-base-100"
      }`}
    >
      <div class="flex items-start gap-3 md:w-72 shrink-0">
        <input
          id={id}
          type="checkbox"
          class="checkbox checkbox-primary mt-1"
          aria-label={`Import ${label}`}
          checked={row.selected && !locked}
          disabled={disabled || locked}
          onChange={(event) =>
            onChange({ selected: (event.currentTarget as HTMLInputElement).checked })
          }
        />
        <div class="w-14 h-14 rounded-lg overflow-hidden border border-base-300 bg-base-200 shrink-0">
          {trade.imageUrl && (
            <img
              src={trade.imageUrl}
              alt=""
              referrerpolicy="no-referrer"
              loading="lazy"
              class="w-full h-full object-cover"
            />
          )}
        </div>
        <label for={id} class="flex flex-col">
          <span class="font-medium leading-tight">{trade.name}</span>
          <span class="text-xs text-base-content/60">{trade.year ?? "Year unknown"}</span>
          {trade.alreadyListed && (
            <span class="badge badge-ghost badge-sm mt-1">Already listed</span>
          )}
          {row.imported && <span class="badge badge-success badge-sm mt-1">Imported</span>}
        </label>
      </div>

      <div class="flex-1 grid sm:grid-cols-[10rem_8rem_1fr] gap-3">
        <select
          class="select select-bordered select-sm rounded-xl"
          aria-label={`Condition for ${label}`}
          disabled={inputsDisabled}
          value={row.condition}
          onInput={(event) =>
            onChange({
              condition: (event.currentTarget as HTMLSelectElement).value as ListingCondition,
            })
          }
        >
          {CONDITION_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
        <input
          class="input input-bordered input-sm rounded-xl"
          aria-label={`Price ($) for ${label}`}
          type="number"
          inputMode="numeric"
          min="0"
          step="1"
          placeholder="Price ($)"
          disabled={inputsDisabled}
          value={row.price}
          onInput={(event) => onChange({ price: (event.currentTarget as HTMLInputElement).value })}
        />
        <textarea
          class="textarea textarea-bordered textarea-sm rounded-xl min-h-9"
          aria-label={`Description for ${label}`}
          rows={1}
          maxLength={MAX_LISTING_DESCRIPTION_LENGTH}
          placeholder="Description (optional)"
          disabled={inputsDisabled}
          value={row.description}
          onInput={(event) =>
            onChange({ description: (event.currentTarget as HTMLTextAreaElement).value })
          }
        />
        {row.error && <p class="text-sm text-error sm:col-span-3">{row.error}</p>}
      </div>
    </li>
  );
}
