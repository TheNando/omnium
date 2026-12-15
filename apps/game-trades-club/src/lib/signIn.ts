const SIGN_IN_PATH = "/sign-in";

/**
 * Keeps sign-in redirects on this site: only same-origin paths are allowed, and never the
 * sign-in page itself. Anything else goes home.
 */
export function safeReturnTo(value: string | null | undefined): string {
  if (!value || !value.startsWith("/") || value.startsWith("//") || value.startsWith("/\\")) {
    return "/";
  }
  const path = value.split(/[?#]/, 1)[0];
  return path === SIGN_IN_PATH ? "/" : value;
}

/** Link to the sign-in page that comes back to `returnTo` (a path on this site) afterwards. */
export function signInHref(returnTo: string): string {
  const back = safeReturnTo(returnTo);
  return back === "/" ? SIGN_IN_PATH : `${SIGN_IN_PATH}?returnTo=${encodeURIComponent(back)}`;
}
