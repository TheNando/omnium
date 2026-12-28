import { GtcActionError, useBggTrades } from "@omnium/query";
import type { RefObject } from "preact";
import { useRef } from "preact/hooks";
import { Button } from "../../components/ui";
import { ImportForm } from "./ImportForm";
import { LoadingCard, StateCard } from "./StateCard";

type Props = { userId: string; acted: RefObject<boolean> };

/** The linked account's For Trade games, or why there are none to list. */
export function TradeList({ userId, acted }: Props) {
  const { data: trades, error, isFetching, refetch } = useBggTrades();
  const profileHref = `/users/${userId}`;
  /** Stays up once shown: listing every game must not swap the results for "all listed". */
  const formShown = useRef(false);
  if (trades?.some((trade) => !trade.alreadyListed)) formShown.current = true;

  if (trades && formShown.current) {
    return <ImportForm trades={trades} profileHref={profileHref} acted={acted} />;
  }

  if (isFetching) {
    return (
      <LoadingCard
        key="loading"
        title="Getting your For Trade games"
        text="BoardGameGeek can take up to a minute to answer."
        acted={acted}
      />
    );
  }

  const load = () => {
    acted.current = true;
    void refetch();
  };
  const byHand = (
    <Button href="/add-listing" size="lg" variant="secondary" shadow="none">
      Sell a game by hand
    </Button>
  );

  if (error) {
    return (
      <StateCard key="error" {...listProblem(error)} acted={acted}>
        <Button size="lg" shadow="flame" onClick={load}>
          Try again
        </Button>
        {byHand}
      </StateCard>
    );
  }
  if (trades?.length) {
    return (
      <StateCard
        key="listed"
        title="They're all listed already"
        text="Every game you marked For Trade has a listing here."
        acted={acted}
      >
        <Button href={profileHref} size="lg" shadow="flame">
          See your listings
        </Button>
        <Button size="lg" variant="secondary" shadow="none" onClick={load}>
          Check again
        </Button>
      </StateCard>
    );
  }
  return (
    <StateCard
      key="empty"
      title="No games marked For Trade"
      text="Mark games For Trade in your BoardGameGeek collection, then check again."
      acted={acted}
    >
      <Button size="lg" shadow="flame" onClick={load}>
        Check again
      </Button>
      {byHand}
    </StateCard>
  );
}

function listProblem(error: Error): { title: string; text: string } {
  if (!(error instanceof GtcActionError)) {
    return { title: "Your games didn't load", text: "Your account is still linked. Try again." };
  }
  // The account was renamed or closed on BGG, or unlinked in another tab.
  if (error.kind === "not_found") {
    return {
      title: "We couldn't find that account",
      text: `${error.message} You can change it above.`,
    };
  }
  // BGG is still preparing the collection, or another account was linked meanwhile.
  if (error.kind === "conflict") return { title: "Your games aren't ready", text: error.message };
  return {
    title: "BoardGameGeek didn't answer",
    text: "Your account is still linked. Wait a minute, then try again.",
  };
}
