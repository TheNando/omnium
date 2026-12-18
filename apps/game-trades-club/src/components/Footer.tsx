import { useLocation } from "preact-iso";
import { useMe } from "@omnium/query";
import { signInHref } from "../lib/signIn";

const LINK =
  "inline-block py-1 text-ink underline decoration-2 underline-offset-[3px] hover:text-flame-strong";

/** Renders the site footer: name, tagline, footer navigation and copyright. */
export function Footer() {
  const { data: user } = useMe();
  const { url } = useLocation();
  const year = new Date().getFullYear();

  return (
    <footer class="border-t-2 border-ink bg-surface text-ink">
      <div class="mx-auto flex max-w-[1280px] flex-wrap items-center justify-between gap-6 px-4 py-9 sm:px-6 lg:px-8">
        <div>
          <p class="font-display text-xl font-extrabold">Game Trades Club</p>
          <p class="mt-1 text-[15px] text-ink-muted">Board games, traded the local way.</p>
        </div>
        <nav aria-label="Footer">
          <ul class="flex flex-wrap gap-x-5 gap-y-1 text-[15px] font-semibold">
            <li>
              <a href="/browse" class={LINK}>
                Browse
              </a>
            </li>
            <li>
              <a href="/shops" class={LINK}>
                Pickup shops
              </a>
            </li>
            <li>
              <a href="/#how" class={LINK}>
                How it works
              </a>
            </li>
            <li>
              {user ? (
                <a href={`/users/${user.id}`} class={LINK}>
                  Profile
                </a>
              ) : (
                <a href={signInHref(url)} class={LINK}>
                  Sign in
                </a>
              )}
            </li>
          </ul>
        </nav>
        <p class="text-sm text-ink-muted">© {year} Game Trades Club</p>
      </div>
    </footer>
  );
}
