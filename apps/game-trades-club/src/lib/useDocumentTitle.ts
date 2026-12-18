import { useEffect } from "preact/hooks";

/** Site name appended to every page title. */
export const SITE_NAME = "Game Trades Club";

/** The title from index.html, for pages that do not set their own. */
const DEFAULT_TITLE = typeof document === "undefined" ? SITE_NAME : document.title;

/**
 * Sets `document.title` to "{title} — Game Trades Club" while the calling page is mounted, and
 * puts the index.html title back when it unmounts, unless the next page has already set its own.
 */
export function useDocumentTitle(title: string) {
  useEffect(() => {
    const ours = `${title} — ${SITE_NAME}`;
    document.title = ours;
    return () => {
      if (document.title === ours) document.title = DEFAULT_TITLE;
    };
  }, [title]);
}
