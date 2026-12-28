import { useBggAccount, useRefreshBggCollection, useSetBggUsername } from "@omnium/query";
import type { BggAccount } from "@omnium/schemas";
import type { RefObject } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import { Button, CARD, cx, errorClass, hintClass, LinkButton } from "../../components/ui";
import { formatDay, formatTime } from "../../lib/format";
import { LinkAccountForm } from "../bgg/LinkAccountForm";
import { PrivateSection } from "./PrivateSection";
import { LoadFailed } from "./ProfileStates";

/** The signed-in member's BoardGameGeek account. Opening the tab updates its counts once. */
export function BggTab() {
  const accountQuery = useBggAccount();
  const account = accountQuery.data;
  const refresh = useRefreshBggCollection();
  const [changing, setChanging] = useState(false);
  /** Whether they pressed something here, so focus has to follow what replaces it. */
  const acted = useRef(false);
  const cancelled = useRef(false);
  const opened = useRef(false);

  useEffect(() => {
    if (!account || opened.current) return;
    opened.current = true;
    // An account that was just linked here has new counts already.
    if (!acted.current) refresh.mutate();
  }, [account]);

  return (
    <PrivateSection title="BoardGameGeek" class="max-w-[760px]">
      {account && !changing ? (
        <LinkedAccount
          account={account}
          updating={refresh.isPending}
          updateFailed={refresh.isError}
          acted={acted}
          cancelled={cancelled}
          onChange={() => {
            acted.current = true;
            cancelled.current = false;
            setChanging(true);
          }}
        />
      ) : accountQuery.isError && !account ? (
        <LoadFailed
          text="Your BoardGameGeek account didn't load."
          onRetry={() => void accountQuery.refetch()}
        />
      ) : account === undefined ? (
        <div role="status">
          <span class="sr-only">Loading your BoardGameGeek account</span>
          <div aria-hidden="true" class="h-[280px] rounded-2xl bg-line motion-safe:animate-pulse" />
        </div>
      ) : (
        <LinkAccountForm
          linked={account?.username ?? null}
          acted={acted}
          intro="See your collection size and import the games you marked For Trade."
          heading="h3"
          onLinked={() => {
            // A failed update was about the account before this one.
            refresh.reset();
            setChanging(false);
          }}
          onCancel={() => {
            cancelled.current = true;
            setChanging(false);
          }}
        />
      )}
    </PrivateSection>
  );
}

type LinkedAccountProps = {
  account: BggAccount;
  updating: boolean;
  updateFailed: boolean;
  acted: RefObject<boolean>;
  /** Whether this is back because they cancelled changing the account. */
  cancelled: RefObject<boolean>;
  onChange: () => void;
};

function LinkedAccount({
  account,
  updating,
  updateFailed,
  acted,
  cancelled,
  onChange,
}: LinkedAccountProps) {
  const unlink = useSetBggUsername();
  const linkedRef = useRef<HTMLParagraphElement>(null);
  const changeRef = useRef<HTMLButtonElement>(null);
  const unlinkRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (acted.current) (cancelled.current ? changeRef : linkedRef).current?.focus();
  }, []);
  // The button loses focus while it's disabled.
  useEffect(() => {
    if (unlink.isError) unlinkRef.current?.focus();
  }, [unlink.isError]);

  const failed = updateFailed && !updating;
  return (
    <div class={CARD}>
      <div class="flex flex-wrap items-center justify-between gap-x-5 gap-y-1">
        <p
          ref={linkedRef}
          tabIndex={-1}
          class="m-0 min-w-0 text-[17px] leading-[1.4] wrap-anywhere outline-none"
        >
          Linked to{" "}
          <a
            href={`https://boardgamegeek.com/collection/user/${encodeURIComponent(account.username)}`}
            target="_blank"
            rel="noopener noreferrer"
            class="font-bold underline decoration-2 underline-offset-[3px]"
          >
            {account.username}
          </a>
        </p>
        <div class="flex gap-[18px]">
          <LinkButton buttonRef={changeRef} disabled={unlink.isPending} onClick={onChange}>
            Change
          </LinkButton>
          <LinkButton
            buttonRef={unlinkRef}
            disabled={unlink.isPending}
            onClick={() => {
              acted.current = true;
              unlink.mutate(null);
            }}
          >
            {unlink.isPending ? "Unlinking…" : "Unlink"}
          </LinkButton>
        </div>
      </div>
      {unlink.isError ? (
        <p role="alert" class={cx(errorClass, "mt-2 mb-0")}>
          Your account wasn't unlinked. Try again.
        </p>
      ) : null}

      <dl class="mt-5 mb-0 flex flex-wrap gap-3">
        <Count label="In your collection" value={account.ownedCount} />
        <Count label="For Trade" value={account.forTradeCount} />
      </dl>
      <p role="status" class={cx(failed ? errorClass : hintClass, "mt-3.5 mb-0")}>
        {updating ? "Updating from BoardGameGeek…" : countsNote(account.syncedAt, failed)}
      </p>

      {account.forTradeCount === 0 ? (
        <p class="mt-2.5 mb-0 text-[15px] leading-[1.55]">
          To import games, mark them For Trade in your BGG collection first.
        </p>
      ) : (
        <Button href="/import/bgg" size="lg" shadow="flame" class="mt-[18px]">
          Import For Trade games
        </Button>
      )}
    </div>
  );
}

function Count({ label, value }: { label: string; value: number | null }) {
  return (
    <div class="flex flex-[1_1_140px] flex-col justify-between rounded-xl border-2 border-ink bg-paper px-4 py-3.5">
      <dt class="text-[15px] font-semibold text-ink-muted">{label}</dt>
      <dd class="font-display m-0 mt-0.5 text-[40px] leading-[1.1] font-extrabold">
        {value?.toLocaleString("en-US") ?? "—"}
      </dd>
    </div>
  );
}

/** How old the counts are. */
function countsNote(syncedAt: string | null, failed: boolean): string {
  const isToday =
    syncedAt !== null && new Date(syncedAt).toDateString() === new Date().toDateString();
  const when = syncedAt && (isToday ? `today at ${formatTime(syncedAt)}` : formatDay(syncedAt));
  if (!failed) return when ? `Updated ${when}` : "";
  return `Couldn't update from BoardGameGeek.${when ? ` These counts are from ${when}.` : ""}`;
}
