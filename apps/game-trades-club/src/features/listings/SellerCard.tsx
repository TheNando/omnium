import type { ListingDetail } from "@omnium/appwrite";
import { formatMemberSince } from "../../lib/format";

type Props = { listing: ListingDetail; sellerLabel: string };

/** Who is selling, linking to their profile. */
export function SellerCard({ listing, sellerLabel }: Props) {
  const avatarUrl = listing.seller?.avatarUrl;
  return (
    <a
      href={`/users/${listing.userId}`}
      class="lift flex items-center gap-3.5 rounded-2xl border-2 border-ink bg-surface px-6 py-[18px] text-ink no-underline shadow-hard"
    >
      <span
        aria-hidden="true"
        class="font-display grid size-[52px] shrink-0 place-items-center overflow-hidden rounded-full border-2 border-ink bg-sun text-2xl font-extrabold"
      >
        {avatarUrl ? (
          <img src={avatarUrl} alt="" referrerpolicy="no-referrer" class="size-full object-cover" />
        ) : (
          sellerLabel.slice(0, 1).toUpperCase()
        )}
      </span>
      <span class="min-w-0">
        <span class="font-display block text-xl font-bold break-words">{sellerLabel}</span>
        <span class="block text-sm text-ink-muted">
          Member since {formatMemberSince(listing.seller?.$createdAt ?? listing.$createdAt)}
        </span>
      </span>
    </a>
  );
}
