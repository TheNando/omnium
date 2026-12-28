import type { ComponentType } from "preact";
import { cx } from "../../components/ui";
import { BggSection } from "./BggSection";
import { OffersTab, WaitingCount } from "./OffersTab";

type PrivateTab = {
  /** Last part of the tab's URL: `/users/:id/<slug>`. */
  slug: string;
  label: string;
  Content: ComponentType;
  /** Shown after the label, for what needs the member's attention. */
  Badge?: ComponentType;
};

/** Tabs after Listings that only the member sees. Adding one here gives it a tab and a URL. */
export const PRIVATE_TABS: PrivateTab[] = [
  { slug: "offers", label: "Offers and deals", Content: OffersTab, Badge: WaitingCount },
  { slug: "bgg", label: "BoardGameGeek", Content: BggSection },
];

const TAB =
  "inline-flex min-h-[50px] items-center justify-center gap-2 rounded-[10px] px-1.5 text-center text-[15px] font-bold no-underline focus-visible:-outline-offset-5 sm:rounded-b-none sm:rounded-t-xl sm:px-5 sm:text-base";

type Props = {
  userId: string;
  /** Slug of the open private tab; undefined on Listings. */
  current: string | undefined;
};

/** The member's own tabs, on the bottom edge of the profile band. */
export function ProfileTabs({ userId, current }: Props) {
  const tabs: (Pick<PrivateTab, "label" | "Badge"> & { slug?: string })[] = [
    { label: "Listings" },
    ...PRIVATE_TABS,
  ];
  return (
    <nav aria-label="Your profile" class="grid grid-cols-2 gap-2 pb-4 sm:flex sm:pb-0">
      {tabs.map(({ slug, label, Badge }) => (
        <a
          key={label}
          href={slug ? `/users/${userId}/${slug}` : `/users/${userId}`}
          aria-current={slug === current ? "page" : undefined}
          class={cx(
            TAB,
            slug === current
              ? "bg-paper text-ink"
              : "bg-paper/10 text-surface hover:text-sun focus-visible:outline-sun",
          )}
        >
          {label}
          {Badge ? <Badge /> : null}
        </a>
      ))}
    </nav>
  );
}
