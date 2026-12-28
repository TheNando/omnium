import type { GtcUser } from "@omnium/appwrite";
import type { Listing, Profile } from "@omnium/schemas";
import type { ComponentChildren } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import { MessageForm, MessageSent } from "../../components/MessageForm";
import { Button, CARD } from "../../components/ui";
import { firstName, formatMemberSince } from "../../lib/format";
import { signInHref } from "../../lib/signIn";
import { EditProfileForm } from "./EditProfileForm";

const WRAP = "relative mx-auto max-w-[1280px] px-4 sm:px-6 lg:px-8";
const WHO = "flex flex-wrap items-center gap-x-6 gap-y-5 py-6 sm:py-10";
const PICTURE = "size-[76px] shrink-0 rounded-full sm:size-28";

type Props = {
  profile: Profile;
  /** Undefined until they load. */
  listings: Listing[] | undefined;
  /** The viewer: null when signed out, undefined until known. */
  me: GtcUser | null | undefined;
  /** Sits on the bottom edge of the band. */
  children?: ComponentChildren;
};

/** Navy band with who the member is, and a way to message them or edit your own profile. */
export function ProfileHeader({ profile, listings, me, children }: Props) {
  const [editing, setEditing] = useState(false);
  const [message, setMessage] = useState<"closed" | "writing" | "sent">("closed");
  const [conversationId, setConversationId] = useState("");
  const actionsRef = useRef<HTMLDivElement>(null);
  const wasOpen = useRef(false);

  const isOwner = me?.id === profile.$id;
  const formOpen = (isOwner && editing) || message !== "closed";

  // Closing a form removes the focused button, so put focus back on the one that opened it.
  useEffect(() => {
    if (!formOpen && wasOpen.current) actionsRef.current?.querySelector("button")?.focus();
    wasOpen.current = formOpen;
  }, [formOpen]);

  const name = profile.name ?? "A neighbor";
  const first = firstName(profile.name);

  return (
    <section
      aria-label={isOwner ? "Your profile" : "Member"}
      class="relative overflow-hidden bg-ink text-paper"
    >
      <span
        class="dots pointer-events-none absolute -top-3.5 right-[3%] hidden h-[60px] w-[190px] sm:block"
        aria-hidden="true"
      />
      <div class={WRAP}>
        {isOwner && editing ? (
          <EditProfileForm name={profile.name} email={me.email} onClose={() => setEditing(false)} />
        ) : (
          <div class={WHO}>
            <span
              aria-hidden="true"
              class={`${PICTURE} font-display grid place-items-center overflow-hidden bg-sun text-[38px] leading-none font-extrabold text-ink sm:text-[56px]`}
            >
              {profile.avatarUrl ? (
                <img
                  src={profile.avatarUrl}
                  alt=""
                  referrerpolicy="no-referrer"
                  class="size-full object-cover"
                />
              ) : (
                name.slice(0, 1).toUpperCase()
              )}
            </span>
            <div class="min-w-0 flex-[1_1_200px]">
              <h1 class="font-display m-0 text-[32px] leading-[1.05] font-extrabold wrap-anywhere sm:text-5xl">
                {name}
              </h1>
              <p class="mt-2 mb-0 text-base leading-normal">
                Member since {formatMemberSince(profile.$createdAt)}
              </p>
              {listings ? <p class="m-0 text-base leading-normal">{countsText(listings)}</p> : null}
            </div>
            <div
              ref={actionsRef}
              class="flex w-full flex-wrap gap-3 empty:hidden sm:w-auto *:flex-auto"
            >
              {me === undefined || message !== "closed" ? null : me === null ? (
                <Button
                  href={signInHref(`/users/${profile.$id}`)}
                  variant="secondary"
                  shadow="flame"
                  size="lg"
                >
                  {first ? `Sign in to message ${first}` : "Sign in to send a message"}
                </Button>
              ) : isOwner ? (
                <>
                  <Button variant="outline" size="lg" onClick={() => setEditing(true)}>
                    Edit profile
                  </Button>
                  <Button href="/add-listing" variant="secondary" shadow="flame" size="lg">
                    Sell a game
                  </Button>
                </>
              ) : (
                <Button
                  variant="secondary"
                  shadow="flame"
                  size="lg"
                  onClick={() => setMessage("writing")}
                >
                  {first ? `Message ${first}` : "Send a message"}
                </Button>
              )}
            </div>
          </div>
        )}
        {message === "closed" ? null : (
          <div class={`${CARD} mb-9 max-w-[640px] text-ink`}>
            {message === "writing" ? (
              <MessageForm
                recipientId={profile.$id}
                recipientName={first ?? "this member"}
                onSuccess={(id) => {
                  setConversationId(id);
                  setMessage("sent");
                }}
                onCancel={() => setMessage("closed")}
              />
            ) : (
              <MessageSent conversationId={conversationId} />
            )}
          </div>
        )}
        {children}
      </div>
    </section>
  );
}

/** "14 games for sale · 1 traded". Pending games still count as for sale. */
function countsText(listings: Listing[]): string {
  const traded = listings.filter((listing) => listing.status === "complete").length;
  const forSale = listings.length - traded;
  const sale =
    forSale === 0 ? "Nothing for sale" : `${forSale} ${forSale === 1 ? "game" : "games"} for sale`;
  return traded > 0 ? `${sale} · ${traded} traded` : sale;
}

/** The band while the profile loads. */
export function ProfileHeaderSkeleton() {
  return (
    <div aria-hidden="true" class="bg-ink">
      <div class={`${WRAP} motion-safe:animate-pulse`}>
        <div class={WHO}>
          <div class={`${PICTURE} bg-paper/15`} />
          <div class="flex-1">
            <div class="h-9 max-w-72 rounded-lg bg-paper/15 sm:h-12" />
            <div class="mt-3 h-5 max-w-52 rounded-lg bg-paper/15" />
          </div>
        </div>
      </div>
    </div>
  );
}
