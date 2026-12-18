import { useEffect } from "preact/hooks";
import { useLocation } from "preact-iso";

/**
 * Scrolls to the element named by the URL hash after client-side navigation, e.g. the header's
 * "How it works" link to `/#how`. preact-iso pushes the URL but does not scroll to the hash, and
 * scrolls to the top when the route changes. Runs after the router's own scroll.
 */
export function useHashScroll() {
  const { url } = useLocation();
  useEffect(() => {
    const hash = url.split("#")[1];
    if (!hash) return;
    document.getElementById(decodeURIComponent(hash))?.scrollIntoView();
  }, [url]);
}
