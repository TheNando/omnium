import { afterEach, expect, test } from "vite-plus/test";
import { act, cleanup, render } from "@testing-library/preact";

const DEFAULT = "Game Trades Club — Local board game trades, done right";
document.title = DEFAULT;
const { useDocumentTitle } = await import("./useDocumentTitle");

afterEach(cleanup);

function Page({ title }: { title: string }) {
  useDocumentTitle(title);
  return null;
}

test("titles the page while mounted and restores the default title after", async () => {
  const { rerender, unmount } = render(<Page title="Browse games" />);
  expect(document.title).toBe("Browse games — Game Trades Club");

  rerender(<Page title="Shops" />);
  expect(document.title).toBe("Shops — Game Trades Club");

  // Preact 11 runs effect cleanups on unmount inside act().
  await act(() => unmount());
  expect(document.title).toBe(DEFAULT);
});

test("unmounting does not undo a title the next page already set", async () => {
  const { unmount } = render(<Page title="Browse games" />);
  document.title = "Catan — Game Trades Club";
  await act(() => unmount());
  expect(document.title).toBe("Catan — Game Trades Club");
});
