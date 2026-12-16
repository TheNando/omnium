import { useBggAccount, useRefreshBggCollection, useSetBggUsername } from "@omnium/query";
import { bggUsernameSchema, type BggAccount } from "@omnium/schemas";
import { useEffect, useRef, useState } from "preact/hooks";
import { errorMessage } from "../../lib/format";

export const bggCollectionUrl = (username: string) =>
  `https://boardgamegeek.com/collection/user/${encodeURIComponent(username)}`;

/**
 * The signed-in member's BoardGameGeek link, shown only on their own profile. Opening the
 * profile refreshes the collection counts from BGG once.
 */
export function BggSection() {
  const accountQuery = useBggAccount();
  const account = accountQuery.data ?? null;
  const refresh = useRefreshBggCollection();
  const [editing, setEditing] = useState(false);
  const refreshed = useRef(false);

  useEffect(() => {
    if (!account || refreshed.current) return;
    refreshed.current = true;
    refresh.mutate();
  }, [account]);

  return (
    <div class="flex flex-col gap-4">
      <div class="flex items-baseline justify-between gap-3">
        <h2 class="font-display text-2xl">BoardGameGeek</h2>
        <span class="text-xs text-base-content/55">Only you can see this</span>
      </div>
      <div class="rounded-2xl border border-base-300 bg-base-200/60 p-6">
        {accountQuery.isPending ? (
          <span class="text-base-content/75">Loading your BoardGameGeek link...</span>
        ) : accountQuery.isError ? (
          <span class="text-error">Unable to load your BoardGameGeek link right now.</span>
        ) : !account || editing ? (
          <UsernameForm
            initial={account?.username ?? ""}
            onDone={() => setEditing(false)}
            onCancel={account ? () => setEditing(false) : undefined}
          />
        ) : (
          <LinkedAccount
            account={account}
            updating={refresh.isPending}
            refreshError={refresh.isError ? errorMessage(refresh.error, "") : ""}
            onEdit={() => setEditing(true)}
          />
        )}
      </div>
    </div>
  );
}

type LinkedAccountProps = {
  account: BggAccount;
  updating: boolean;
  refreshError: string;
  onEdit: () => void;
};

function LinkedAccount({ account, updating, refreshError, onEdit }: LinkedAccountProps) {
  const unlink = useSetBggUsername();
  return (
    <div class="flex flex-col gap-5">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <p class="text-sm text-base-content/75">
          Linked to{" "}
          <a
            href={bggCollectionUrl(account.username)}
            target="_blank"
            rel="noopener noreferrer"
            class="link link-primary font-medium"
          >
            {account.username}
          </a>
        </p>
        <div class="flex gap-2">
          <button type="button" class="btn btn-ghost btn-sm rounded-xl" onClick={onEdit}>
            Change
          </button>
          <button
            type="button"
            class="btn btn-ghost btn-sm rounded-xl"
            disabled={unlink.isPending}
            onClick={() => unlink.mutate(null)}
          >
            Unlink
          </button>
        </div>
      </div>

      <dl class="grid grid-cols-2 gap-4">
        <StatTile label="In collection" value={account.ownedCount} />
        <StatTile label="For trade" value={account.forTradeCount} />
      </dl>

      <div class="flex flex-wrap items-center justify-between gap-3">
        <p class="text-xs text-base-content/60" aria-live="polite">
          {updating
            ? "Updating from BoardGameGeek..."
            : refreshError
              ? `Couldn't update: ${refreshError}`
              : account.syncedAt
                ? `Updated ${formatSyncedAt(account.syncedAt)}`
                : ""}
        </p>
        <a
          href="/import/bgg"
          class={`btn btn-primary btn-sm rounded-xl ${account.forTradeCount ? "" : "btn-disabled"}`}
          aria-disabled={!account.forTradeCount}
        >
          Import For Trade games
        </a>
      </div>
      {unlink.isError && (
        <p class="text-sm text-error">{errorMessage(unlink.error, "Unable to unlink.")}</p>
      )}
    </div>
  );
}

function StatTile({ label, value }: { label: string; value: number | null }) {
  return (
    <div class="rounded-xl border border-base-300 bg-base-100 p-4">
      <dt class="text-xs uppercase tracking-[0.18em] text-base-content/60">{label}</dt>
      <dd class="font-display text-3xl mt-1 tabular-nums">{value ?? "—"}</dd>
    </div>
  );
}

type UsernameFormProps = { initial: string; onDone: () => void; onCancel?: () => void };

function UsernameForm({ initial, onDone, onCancel }: UsernameFormProps) {
  const save = useSetBggUsername();
  const [username, setUsername] = useState(initial);
  const [error, setError] = useState("");

  const submit = async (event: Event) => {
    event.preventDefault();
    const parsed = bggUsernameSchema.safeParse(username);
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Enter a valid username.");
      return;
    }
    setError("");
    try {
      await save.mutateAsync(parsed.data);
      onDone();
    } catch (cause) {
      setError(errorMessage(cause, "Unable to link your BoardGameGeek account."));
    }
  };

  return (
    <form class="flex flex-col gap-3" onSubmit={submit}>
      <label class="text-sm font-medium" for="bgg-username">
        BoardGameGeek username
      </label>
      <p class="text-xs text-base-content/60">
        Link your collection to see how many games you own and import the ones marked For Trade.
      </p>
      <div class="flex flex-col sm:flex-row gap-3">
        <input
          id="bgg-username"
          class="input input-bordered rounded-xl flex-1"
          type="text"
          autoComplete="off"
          maxLength={50}
          placeholder="Your BGG username"
          value={username}
          onInput={(event) => setUsername((event.currentTarget as HTMLInputElement).value)}
        />
        <button type="submit" class="btn btn-primary rounded-xl" disabled={save.isPending}>
          {save.isPending ? "Checking BGG..." : "Save"}
        </button>
        {onCancel && (
          <button type="button" class="btn btn-ghost rounded-xl" onClick={onCancel}>
            Cancel
          </button>
        )}
      </div>
      {error && <p class="text-sm text-error">{error}</p>}
    </form>
  );
}

function formatSyncedAt(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}
