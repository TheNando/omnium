import { useEffect, useId, useRef, useState } from "preact/hooks";
import type { TargetedKeyboardEvent, TargetedMouseEvent } from "preact";
import { useLocation } from "preact-iso";
import { useMe, useSignOut, useUnreadCount } from "@omnium/query";
import { signInHref } from "../lib/signIn";
import { LogoMark } from "./LogoMark";
import { Button, cx } from "./ui";

type User = NonNullable<ReturnType<typeof useMe>["data"]>;

type NavItem = { href: string; label: string; isActive: (path: string) => boolean };

const NAV: NavItem[] = [
  { href: "/browse", label: "Browse", isActive: (path) => path === "/browse" },
  { href: "/shops", label: "Pickup shops", isActive: (path) => path === "/shops" },
  { href: "/#how", label: "How it works", isActive: () => false },
];

const MESSAGES: NavItem = {
  href: "/inbox",
  label: "Messages",
  isActive: (path) => path === "/inbox" || path.startsWith("/inbox/"),
};

const ACTIVE_UNDERLINE = "shadow-[inset_0_-3px_0_var(--color-flame)]";

/** Renders the site header: logo, main navigation and account controls. */
export function Header() {
  const { data: user, isPending } = useMe();
  const unreadCount = useUnreadCount();
  const { url, path } = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);
  const mobileMenuId = useId();
  const toggleRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  const items = user ? [...NAV.slice(0, 2), MESSAGES, NAV[2]!] : NAV;

  // Close the mobile menu whenever the route changes.
  useEffect(() => setMobileOpen(false), [url]);

  useEffect(() => {
    if (!mobileOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      // Focus would be lost when the panel hides, so hand it back to the toggle.
      if (panelRef.current?.contains(document.activeElement)) toggleRef.current?.focus();
      setMobileOpen(false);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [mobileOpen]);

  // A link to the current page does not change the route, so close on any link click too.
  const closeOnLink = (event: TargetedMouseEvent<HTMLElement>) => {
    if ((event.target as Element).closest("a")) setMobileOpen(false);
  };

  return (
    <header class="sticky top-0 z-30 border-b-2 border-ink bg-paper text-ink">
      <a
        href="#main"
        class="absolute top-2 left-2 z-50 -translate-y-[calc(100%+1rem)] rounded-[10px] bg-ink px-4 py-2 font-semibold text-surface focus:translate-y-0"
      >
        Skip to content
      </a>
      <div class="mx-auto flex max-w-[1280px] items-center gap-7 px-4 py-3 sm:px-6 lg:px-8 lg:py-3.5">
        <a
          href="/"
          aria-label="Game Trades Club home"
          class="flex shrink-0 items-center gap-2.5 rounded-[10px] text-ink no-underline"
        >
          <span class="grid size-10 place-items-center rounded-[10px] bg-ink text-white">
            <LogoMark class="size-[30px]" />
          </span>
          <span class="font-display text-[19px] font-extrabold sm:text-[21px]">
            Game Trades Club
          </span>
        </a>

        <nav aria-label="Main" class="hidden lg:block">
          <ul class="flex items-center gap-1 text-[15px] font-semibold">
            {items.map((item) => (
              <li key={item.href}>
                <NavLink
                  item={item}
                  path={path}
                  unreadCount={item === MESSAGES ? unreadCount : 0}
                />
              </li>
            ))}
          </ul>
        </nav>

        <div class="ml-auto hidden items-center gap-3 lg:flex">
          {user ? (
            <>
              <Button href="/add-listing">Sell a game</Button>
              <ProfileMenu user={user} unreadCount={unreadCount} />
            </>
          ) : (
            <>
              {isPending ? (
                // Holds the sign-in link's space while the session loads, without flashing text.
                <span aria-hidden="true" class="invisible px-3 py-2.5 text-[15px] font-semibold">
                  Sign in
                </span>
              ) : (
                <a href={signInHref(url)} class={TEXT_LINK}>
                  Sign in
                </a>
              )}
              <Button href="/add-listing">Sell a game</Button>
            </>
          )}
        </div>

        <button
          ref={toggleRef}
          type="button"
          class="ml-auto grid size-11 cursor-pointer place-items-center rounded-[10px] border-2 border-ink bg-surface text-ink lg:hidden"
          aria-label="Menu"
          aria-expanded={mobileOpen}
          aria-controls={mobileMenuId}
          onClick={() => setMobileOpen((open) => !open)}
        >
          <svg
            viewBox="0 0 24 24"
            class="size-6"
            fill="none"
            stroke="currentColor"
            stroke-width="2.5"
            stroke-linecap="round"
            aria-hidden="true"
          >
            {mobileOpen ? <path d="M18 6 6 18M6 6l12 12" /> : <path d="M4 7h16M4 12h16M4 17h16" />}
          </svg>
        </button>
      </div>

      <div
        ref={panelRef}
        id={mobileMenuId}
        hidden={!mobileOpen}
        class="border-t-2 border-ink bg-paper px-4 pt-2 pb-5 sm:px-6 lg:hidden"
        onClick={closeOnLink}
      >
        <nav aria-label="Main">
          <ul class="flex flex-col text-[17px] font-semibold">
            {items.map((item) => (
              <li key={item.href} class="border-b-2 border-line">
                <MobileLink
                  item={item}
                  path={path}
                  unreadCount={item === MESSAGES ? unreadCount : 0}
                />
              </li>
            ))}
          </ul>
        </nav>
        {user ? (
          <div class="mt-4 flex flex-col gap-3">
            <Button href="/add-listing" class="w-full">
              Sell a game
            </Button>
            <ul class="flex flex-col text-[15px] font-semibold">
              <li>
                <a href={`/users/${user.id}`} class={MOBILE_ACCOUNT_LINK}>
                  Profile
                </a>
              </li>
              {user.isAdmin ? (
                <>
                  <li>
                    <a href="/admin/shops" class={MOBILE_ACCOUNT_LINK}>
                      Admin: Shops
                    </a>
                  </li>
                  <li>
                    <a href="/admin/ranks" class={MOBILE_ACCOUNT_LINK}>
                      Admin: Game ranks
                    </a>
                  </li>
                </>
              ) : null}
              <li>
                <SignOutButton class={cx(MOBILE_ACCOUNT_LINK, "w-full text-left")} />
              </li>
            </ul>
          </div>
        ) : (
          <div class="mt-4 flex flex-col gap-3">
            <Button href="/add-listing" class="w-full">
              Sell a game
            </Button>
            {isPending ? null : (
              <Button href={signInHref(url)} variant="secondary" shadow="none" class="w-full">
                Sign in
              </Button>
            )}
          </div>
        )}
      </div>
    </header>
  );
}

const TEXT_LINK =
  "rounded-md px-3 py-2.5 text-[15px] font-semibold text-ink no-underline hover:text-flame-strong";

const MOBILE_ACCOUNT_LINK =
  "block cursor-pointer rounded-md py-3 text-ink no-underline hover:text-flame-strong";

type LinkProps = { item: NavItem; path: string; unreadCount: number };

function NavLink({ item, path, unreadCount }: LinkProps) {
  const active = item.isActive(path);
  return (
    <a
      href={item.href}
      aria-current={active ? "page" : undefined}
      class={cx(
        "inline-flex items-center gap-1.5 px-3 py-2.5 text-ink no-underline hover:text-flame-strong",
        active && ACTIVE_UNDERLINE,
      )}
    >
      {item.label}
      <UnreadBadge count={unreadCount} />
    </a>
  );
}

function MobileLink({ item, path, unreadCount }: LinkProps) {
  const active = item.isActive(path);
  return (
    <a
      href={item.href}
      aria-current={active ? "page" : undefined}
      class={cx(
        "flex items-center gap-2 border-l-4 py-3 pl-3 text-ink no-underline hover:text-flame-strong",
        active ? "border-flame" : "border-transparent",
      )}
    >
      {item.label}
      <UnreadBadge count={unreadCount} />
    </a>
  );
}

function UnreadBadge({ count }: { count: number }) {
  if (count <= 0) return null;
  return (
    <span class="rounded-full bg-ink px-[7px] py-px text-xs font-bold text-sun">
      {count}
      <span class="sr-only"> unread</span>
    </span>
  );
}

function SignOutButton({ class: className, role }: { class: string; role?: "menuitem" }) {
  const signOut = useSignOut();
  return (
    <button
      type="button"
      role={role}
      tabIndex={role ? -1 : undefined}
      class={className}
      onClick={() => signOut.mutate()}
    >
      Sign out
    </button>
  );
}

const MENU_ITEM =
  "flex w-full cursor-pointer items-center justify-between gap-2 rounded-lg px-3 py-2 text-left text-[15px] font-semibold text-ink no-underline hover:bg-paper focus-visible:bg-paper";

/** Avatar button with an account menu (menu button pattern: arrow keys, Escape, outside click). */
function ProfileMenu({ user, unreadCount }: { user: User; unreadCount: number }) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLUListElement>(null);
  const menuId = useId();
  const { url } = useLocation();
  const displayName = user.name ?? user.email;

  useEffect(() => setOpen(false), [url]);

  useEffect(() => {
    if (!open) return;
    menuItems(menuRef.current)[0]?.focus();
    const onPointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
        buttonRef.current?.focus();
      }
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  const onMenuKeyDown = (event: TargetedKeyboardEvent<HTMLUListElement>) => {
    const items = menuItems(menuRef.current);
    const index = items.indexOf(document.activeElement as HTMLElement);
    const next =
      event.key === "ArrowDown"
        ? items[(index + 1) % items.length]
        : event.key === "ArrowUp"
          ? items[(index - 1 + items.length) % items.length]
          : event.key === "Home"
            ? items[0]
            : event.key === "End"
              ? items[items.length - 1]
              : undefined;
    if (next) {
      event.preventDefault();
      next.focus();
    } else if (event.key === "Tab") {
      // Tab leaves the menu from its button, so focus is not dropped when the menu unmounts.
      buttonRef.current?.focus();
      setOpen(false);
    }
  };

  // Choosing an item closes the menu, even when its link points at the current page.
  const onMenuClick = (event: TargetedMouseEvent<HTMLUListElement>) => {
    if ((event.target as Element).closest('[role="menuitem"]')) setOpen(false);
  };

  return (
    <div ref={rootRef} class="relative">
      <button
        ref={buttonRef}
        type="button"
        aria-label="Your account"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={() => setOpen((value) => !value)}
        onKeyDown={(event) => {
          if (event.key === "ArrowDown") {
            event.preventDefault();
            setOpen(true);
          }
        }}
        class="grid size-11 cursor-pointer place-items-center overflow-hidden rounded-full border-2 border-ink bg-surface text-ink"
      >
        {user.avatarUrl ? (
          <img
            src={user.avatarUrl}
            alt=""
            referrerpolicy="no-referrer"
            class="size-full object-cover"
          />
        ) : (
          <span class="font-display text-lg font-extrabold" aria-hidden="true">
            {displayName.slice(0, 1).toUpperCase()}
          </span>
        )}
      </button>

      {open && (
        <div class="absolute top-full right-0 z-40 mt-2 w-60 rounded-[14px] border-2 border-ink bg-surface p-2 text-ink shadow-hard">
          <p class="truncate border-b-2 border-line px-3 pt-1 pb-2.5 text-sm text-ink-muted">
            Signed in as <span class="font-semibold text-ink">{displayName}</span>
          </p>
          <ul
            ref={menuRef}
            id={menuId}
            role="menu"
            aria-label="Account"
            class="mt-1.5 flex flex-col gap-0.5"
            onKeyDown={onMenuKeyDown}
            onClick={onMenuClick}
          >
            <li role="none">
              <a role="menuitem" tabIndex={-1} href="/inbox" class={MENU_ITEM}>
                Inbox
                <UnreadBadge count={unreadCount} />
              </a>
            </li>
            <li role="none">
              <a role="menuitem" tabIndex={-1} href={`/users/${user.id}`} class={MENU_ITEM}>
                Profile
              </a>
            </li>
            <li role="none">
              <a role="menuitem" tabIndex={-1} href="/add-listing" class={MENU_ITEM}>
                List a game
              </a>
            </li>
            {user.isAdmin ? (
              <li role="none" class="mt-1 border-t-2 border-line pt-1.5">
                <p
                  id={`${menuId}-admin`}
                  class="px-3 pb-1 text-xs font-bold tracking-[0.12em] text-ink-muted uppercase"
                >
                  Admin
                </p>
                <ul role="group" aria-labelledby={`${menuId}-admin`} class="flex flex-col gap-0.5">
                  <li role="none">
                    <a role="menuitem" tabIndex={-1} href="/admin/shops" class={MENU_ITEM}>
                      Shops
                    </a>
                  </li>
                  <li role="none">
                    <a role="menuitem" tabIndex={-1} href="/admin/ranks" class={MENU_ITEM}>
                      Game ranks
                    </a>
                  </li>
                </ul>
              </li>
            ) : null}
            <li role="none" class="mt-1 border-t-2 border-line pt-1.5">
              <SignOutButton role="menuitem" class={MENU_ITEM} />
            </li>
          </ul>
        </div>
      )}
    </div>
  );
}

function menuItems(menu: HTMLElement | null): HTMLElement[] {
  return menu ? Array.from(menu.querySelectorAll<HTMLElement>('[role="menuitem"]')) : [];
}
