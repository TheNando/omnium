import { useListings, useMe, useProfile } from "@omnium/query";
import type { ComponentChildren } from "preact";
import { Button, CARD } from "../../components/ui";
import { firstName } from "../../lib/format";
import { useDocumentTitle } from "../../lib/useDocumentTitle";
import { NotFoundPage } from "../NotFoundPage";
import { ProfileHeader, ProfileHeaderSkeleton } from "./ProfileHeader";
import { ListingsSkeleton, ProfileListings } from "./ProfileListings";
import { PRIVATE_TABS, ProfileTabs } from "./ProfileTabs";

const BODY =
  "mx-auto flex max-w-[1280px] flex-col gap-12 px-4 pt-6 pb-14 sm:px-6 sm:pt-9 sm:pb-24 lg:px-8";

type Props = {
  id?: string;
  /** Slug of a private tab. Listings has none. */
  tab?: string;
};

/** A member's public profile and listings, plus the tabs only they see on their own. */
export function UsersPage({ id = "", tab }: Props) {
  if (tab && !PRIVATE_TABS.some(({ slug }) => slug === tab)) return <NotFoundPage />;
  // The key gives each member their own message draft and status filter.
  return <MemberPage key={id} id={id} tab={tab} />;
}

function MemberPage({ id, tab }: { id: string; tab: string | undefined }) {
  const { data: me, isError: meFailed } = useMe();
  const profileQuery = useProfile(id);
  const listingsQuery = useListings({ userId: id }, { enabled: !!id });
  const profile = profileQuery.data;
  useDocumentTitle(profile ? (profile.name ?? "A neighbor") : "Member profile");

  if (!id || profile === null) {
    return (
      <Problem
        title="We can't find this member"
        text="The link may be wrong, or the account is gone."
      >
        <Button href="/browse">Browse games</Button>
      </Problem>
    );
  }
  if (profile === undefined) {
    if (profileQuery.isError) {
      return (
        <Problem title="This profile didn't load" text="Check your connection and try again.">
          <Button onClick={() => void profileQuery.refetch()}>Try again</Button>
        </Problem>
      );
    }
    return (
      <>
        <p role="status" class="sr-only">
          Loading profile
        </p>
        <ProfileHeaderSkeleton />
        <div class={BODY}>
          <ListingsSkeleton />
        </div>
      </>
    );
  }

  const isOwner = me?.id === profile.$id;
  const privateTab = PRIVATE_TABS.find(({ slug }) => slug === tab);
  // Everyone else gets the listings, so wait to know who is looking instead of flashing them.
  const checkingViewer = privateTab && me === undefined && !meFailed;
  return (
    <>
      <ProfileHeader profile={profile} listings={listingsQuery.data} me={me}>
        {isOwner ? <ProfileTabs userId={id} current={tab} /> : null}
      </ProfileHeader>
      <div class={BODY}>
        {checkingViewer ? (
          <ListingsSkeleton />
        ) : isOwner && privateTab ? (
          <privateTab.Content />
        ) : (
          <ProfileListings
            name={firstName(profile.name)}
            isOwner={isOwner}
            listings={listingsQuery.data}
            failed={listingsQuery.isError}
            onRetry={() => void listingsQuery.refetch()}
          />
        )}
      </div>
    </>
  );
}

type ProblemProps = { title: string; text: string; children: ComponentChildren };

/** Centered card in place of a profile that is missing or failed to load. */
function Problem({ title, text, children }: ProblemProps) {
  return (
    <div class="px-4 pt-16 pb-24">
      <div role="alert" class={`${CARD} mx-auto max-w-lg text-center`}>
        <h1 class="font-display m-0 text-3xl font-extrabold">{title}</h1>
        <p class="mt-3 mb-6 text-ink-muted">{text}</p>
        {children}
      </div>
    </div>
  );
}
