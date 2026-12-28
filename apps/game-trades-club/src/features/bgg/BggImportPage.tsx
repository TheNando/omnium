import { useBggAccount, useMe } from "@omnium/query";
import { useRef, useState } from "preact/hooks";
import { Button, LinkButton } from "../../components/ui";
import { useDocumentTitle } from "../../lib/useDocumentTitle";
import { SignInCard } from "../auth/SignInCard";
import { LinkAccountForm } from "./LinkAccountForm";
import { LoadingCard, StateCard } from "./StateCard";
import { TradeList } from "./TradeList";

/** Turns the games marked For Trade on BoardGameGeek into listings. */
export function BggImportPage() {
  useDocumentTitle("Import from BoardGameGeek");
  const { data: me, isPending: loadingMe } = useMe();
  const accountQuery = useBggAccount();
  const account = accountQuery.data ?? null;
  const [changing, setChanging] = useState(false);
  /** Goes up with every link, so the new account's games start from scratch. */
  const [links, setLinks] = useState(0);
  /** Whether they pressed something here, so focus has to follow what replaces it. */
  const acted = useRef(false);
  const changeRef = useRef<HTMLButtonElement>(null);

  return (
    <div class="mx-auto max-w-[1280px] px-4 pt-5 pb-12 sm:px-6 sm:pt-10 sm:pb-24 lg:px-8">
      <h1 class="font-display m-0 text-[34px] leading-[1.05] font-extrabold sm:text-5xl">
        Import from BoardGameGeek
      </h1>
      <p class="mt-2.5 mb-[18px] text-base leading-normal text-ink-muted sm:mb-6 sm:text-[17px]">
        {account ? (
          <>
            We read the games{" "}
            <strong class="font-bold break-words text-ink">{account.username}</strong> marked For
            Trade.{" "}
            <LinkButton
              buttonRef={changeRef}
              onClick={() => {
                acted.current = true;
                setChanging(true);
              }}
            >
              Change account
            </LinkButton>
          </>
        ) : (
          "List every game you marked For Trade, all at once."
        )}
      </p>
      {loadingMe || (me && accountQuery.isPending) ? (
        <LoadingCard title="Checking your account" acted={acted} />
      ) : !me ? (
        <SignInCard title="Sign in to import your games" returnTo="/import/bgg" />
      ) : accountQuery.isError && !account ? (
        <StateCard
          title="Your account didn't load"
          text="We couldn't check which BoardGameGeek account is yours."
          acted={acted}
        >
          <Button
            size="lg"
            shadow="flame"
            disabled={accountQuery.isFetching}
            onClick={() => void accountQuery.refetch()}
          >
            Try again
          </Button>
        </StateCard>
      ) : (
        <>
          {!account || changing ? (
            <LinkAccountForm
              linked={account?.username ?? null}
              acted={acted}
              onLinked={() => {
                setChanging(false);
                setLinks((count) => count + 1);
              }}
              onCancel={() => {
                setChanging(false);
                changeRef.current?.focus();
              }}
            />
          ) : null}
          {account ? (
            // Kept while the account is being changed, so cancelling loses nothing.
            <div hidden={changing}>
              <TradeList key={links} userId={me.id} acted={acted} />
            </div>
          ) : null}
        </>
      )}
    </div>
  );
}
