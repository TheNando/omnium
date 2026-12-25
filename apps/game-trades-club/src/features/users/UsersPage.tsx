import { type GtcUser } from "@omnium/appwrite";
import { useMe, useProfile, useUnreadListingIds } from "@omnium/query";
import type { Listing, Profile } from "@omnium/schemas";
import { useState } from "preact/hooks";
import { MessageForm, MessageSent } from "../../components/MessageForm";
import { ListingCard } from "../../components/ListingCard";
import { BggSection } from "./BggSection";
import { formatMemberSince } from "../../lib/format";
import { signInHref } from "../../lib/signIn";

/** Renders a user's profile and marketplace listings. */
export function UsersPage({ id }: { id?: string }) {
  const { data: me = null } = useMe();
  const [showForm, setShowForm] = useState(false);
  const [sentId, setSentId] = useState<string | null>(null);
  const profileQuery = useProfile(id ?? "");
  const profile = profileQuery.data ?? null;
  const loading = !!id && profileQuery.isPending;
  const error =
    !id || profileQuery.data === null
      ? "User not found."
      : profileQuery.isError
        ? "Unable to load this profile right now."
        : "";

  if (loading) {
    return (
      <div class="max-w-5xl mx-auto px-4 md:px-8 py-10">
        <div class="rounded-2xl border border-base-300 bg-base-200/60 p-4 text-base-content/75">
          <span>Loading profile...</span>
        </div>
      </div>
    );
  }

  if (error || !profile) {
    return (
      <div class="max-w-5xl mx-auto px-4 md:px-8 py-10">
        <div class="alert alert-error rounded-xl">
          <span>{error || "User not found."}</span>
        </div>
        <div class="mt-6">
          <a href="/browse" class="btn btn-ghost rounded-xl border border-base-300">
            Back to listings
          </a>
        </div>
      </div>
    );
  }

  const { user, currentListings, pastListings } = profile;
  const displayName = user.name ?? "A neighbor";
  const initial = (user.name ?? "N").slice(0, 1).toUpperCase();

  return (
    <div class="min-h-screen bg-base-100 text-base-content">
      <ProfileHeader
        user={user}
        displayName={displayName}
        initial={initial}
        me={me}
        showForm={showForm}
        setShowForm={setShowForm}
        sentId={sentId}
        setSentId={setSentId}
      />
      <section class="max-w-5xl mx-auto px-4 md:px-8 pt-6 md:pt-8 pb-16 flex flex-col gap-10">
        {me?.id === user.$id && <BggSection />}
        <ListingsSection
          title="Current listings"
          emptyLabel={`${displayName} isn't listing anything right now.`}
          listings={currentListings}
        />
        <ListingsSection
          title="Trade history"
          emptyLabel="No completed trades yet."
          listings={pastListings}
        />
      </section>
    </div>
  );
}

const MESSAGE_CARD = "rounded-2xl border-2 border-ink bg-surface p-6 shadow-hard";

type HeaderProps = {
  user: Profile;
  displayName: string;
  initial: string;
  me: GtcUser | null;
  showForm: boolean;
  setShowForm: (show: boolean) => void;
  sentId: string | null;
  setSentId: (conversationId: string) => void;
};

function ProfileHeader({
  user,
  displayName,
  initial,
  me,
  showForm,
  setShowForm,
  sentId,
  setSentId,
}: HeaderProps) {
  return (
    <section class="relative overflow-hidden border-b border-base-300 bg-base-200">
      <div class="relative z-10 max-w-5xl mx-auto px-4 md:px-8 pt-12 pb-10 flex flex-col md:flex-row md:items-center justify-between gap-6">
        <div class="flex items-center gap-5">
          <div class="w-20 h-20 rounded-2xl overflow-hidden border border-base-300 bg-base-100 grid place-items-center shadow-sm">
            {user.avatarUrl ? (
              <img
                alt={displayName}
                src={user.avatarUrl}
                referrerpolicy="no-referrer"
                class="w-full h-full object-cover"
              />
            ) : (
              <span class="font-display text-3xl text-base-content/70">{initial}</span>
            )}
          </div>
          <div class="flex flex-col">
            <p class="text-xs uppercase tracking-[0.22em] text-primary/80 font-semibold">Member</p>
            <h1 class="font-display text-3xl md:text-4xl font-medium mt-1 leading-tight">
              {displayName}
            </h1>
            <p class="mt-2 text-sm text-base-content/65">
              Member since {formatMemberSince(user.$createdAt)}
            </p>
          </div>
        </div>

        <div class="w-full md:w-auto md:min-w-[320px]">
          {sentId ? (
            <div class={MESSAGE_CARD}>
              <MessageSent conversationId={sentId} />
            </div>
          ) : me?.id === user.$id ? (
            <div class="text-right">
              <a href="/add-listing" class="btn btn-primary btn-sm">
                Add a Listing
              </a>
            </div>
          ) : me ? (
            showForm ? (
              <div class={MESSAGE_CARD}>
                <MessageForm
                  recipientId={user.$id}
                  recipientName={displayName}
                  onSuccess={setSentId}
                  onCancel={() => setShowForm(false)}
                />
              </div>
            ) : (
              <button class="btn btn-primary w-full md:w-auto" onClick={() => setShowForm(true)}>
                Message {displayName}
              </button>
            )
          ) : (
            <div class="bg-base-100 p-4 rounded-xl border border-base-300 text-center">
              <p class="text-xs mb-3">Sign in to message {displayName}</p>
              <a href={signInHref(`/users/${user.$id}`)} class="btn btn-primary btn-sm btn-block">
                Sign in
              </a>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

type ListingsSectionProps = {
  title: string;
  emptyLabel: string;
  listings: Listing[];
};

function ListingsSection({ title, emptyLabel, listings }: ListingsSectionProps) {
  const unreadIds = useUnreadListingIds();
  return (
    <div class="flex flex-col gap-4">
      <div class="flex items-baseline justify-between gap-3">
        <h2 class="font-display text-2xl">{title}</h2>
        <span class="text-xs text-base-content/55">{listings.length}</span>
      </div>
      {listings.length === 0 ? (
        <div class="rounded-2xl border border-base-300 bg-base-200/60 p-6 text-base-content/65">
          {emptyLabel}
        </div>
      ) : (
        <ul class="grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {listings.map((listing, i) => (
            <li key={listing.$id}>
              <ListingCard listing={listing} index={i} unread={unreadIds.has(listing.$id)} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
